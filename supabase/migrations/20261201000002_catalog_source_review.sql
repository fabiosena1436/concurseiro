alter table public.source_candidates alter column year drop not null;
alter table public.source_candidates add column paper_id text references public.catalog_papers(id) on delete set null;

alter table public.source_candidates add column document_kind text generated always as (
  case
    when lower(title || ' ' || url) ~ '\m(comunicado|retifica[cç][aã]o|resultado|boletim|di[aá]rio[ -]oficial)\M' then 'notice'
    when lower(trim(title)) ~ '^edital\M' or lower(url) ~ '/edital[-_.]' then 'notice'
    when lower(title || ' ' || url) ~ '\m(gabarito|answer[-_]?key)\M' then 'answer_key'
    when lower(title) ~ '\m(prova|caderno|quest[oõ]es)\M' then 'exam'
    else 'unknown'
  end
) stored;

alter table public.ingest_jobs drop constraint ingest_jobs_status_check;
alter table public.ingest_jobs add constraint ingest_jobs_status_check
  check (status in ('extracting', 'ready', 'reviewed', 'quota', 'skipped', 'failed', 'rejected'));

create index source_candidates_pending_oldest on public.source_candidates (discovered_at, id) where status = 'pending' and paper_id is null;
create index source_candidates_paper on public.source_candidates (paper_id) where paper_id is not null;

create function public.next_catalog_ingest_source()
returns setof public.source_candidates language sql stable security definer set search_path = '' as $$
  select c.*
  from public.source_candidates c
  where c.status = 'pending' and c.paper_id is null
    and c.document_kind in ('exam', 'unknown')
    and c.url ~* '\.pdf([?]|$)'
    and not exists (select 1 from public.ingest_jobs j where j.id = c.id)
    and not exists (select 1 from public.catalog_papers p where p.data->>'sourceUrl' = c.url)
  order by c.discovered_at, c.id
  limit 1
$$;

create function public.register_catalog_ingest_job(p_source_id text, p_lease_until timestamptz, p_paper jsonb, p_identity text, p_filter_keys text[], p_chunks jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_source public.source_candidates%rowtype;
begin
  perform 1 from public.ingest_control where id = true and lease_until = p_lease_until and lease_until > now() for update;
  if not found then raise exception using errcode = 'PT409', message = 'O prazo deste processamento expirou.'; end if;

  select * into v_source from public.source_candidates where id = p_source_id for update;
  if not found or v_source.status <> 'pending' or v_source.paper_id is not null or v_source.url <> p_paper->>'sourceUrl'
    or exists (select 1 from public.catalog_papers where data->>'sourceUrl' = v_source.url) then
    raise exception using errcode = 'PT409', message = 'A fonte foi tratada enquanto o arquivo era processado.';
  end if;

  insert into public.catalog_papers(id, data, status, identity_key, filter_keys)
  values (p_paper->>'id', p_paper, 'draft', p_identity, p_filter_keys);
  insert into public.ingest_jobs(id, paper_id, title, url, chunks)
  values (p_source_id, p_paper->>'id', p_paper->>'title', v_source.url, p_chunks);
end;
$$;

create function public.link_catalog_source(p_id text, p_paper_id text, p_user_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
begin
  select data->>'sourceUrl' into v_url from public.catalog_papers where id = p_paper_id for key share;
  if not found then return false; end if;
  update public.source_candidates
  set paper_id = p_paper_id, status = 'accepted', reviewed_at = now(), reviewed_by = p_user_id
  where id = p_id and v_url = url and (paper_id is null or paper_id = p_paper_id);
  return found;
end;
$$;

create function public.advance_catalog_ingest_job(p_id text, p_lease_until timestamptz, p_block integer, p_count integer, p_provider text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_ready boolean;
begin
  perform 1 from public.ingest_control where id = true and lease_until = p_lease_until and lease_until > now() for update;
  if not found then raise exception using errcode = 'PT409', message = 'O prazo deste processamento expirou.'; end if;
  update public.ingest_jobs
  set next_chunk = p_block + 1, question_count = p_count, provider = p_provider, issue = '',
    status = case when p_block + 1 >= jsonb_array_length(chunks) then 'ready' else 'extracting' end,
    updated_at = now()
  where id = p_id and status = 'extracting' and next_chunk = p_block
  returning status = 'ready' into v_ready;
  if not found then raise exception using errcode = 'PT409', message = 'O lote já avançou ou mudou de situação.'; end if;
  if v_ready then
    update public.ingest_control
    set completed_in_cycle = completed_in_cycle + 1,
      phase = case when enabled and phase = 'running' and completed_in_cycle + 1 >= max_papers_per_cycle then 'awaiting_review' else phase end,
      last_error = '', updated_at = now()
    where id = true;
  end if;
  return v_ready;
end;
$$;

create function public.resume_catalog_ingest()
returns void language plpgsql security definer set search_path = '' as $$
declare
  control public.ingest_control%rowtype;
begin
  select * into control from public.ingest_control where id = true for update;
  if control.lease_until > now() then
    raise exception using errcode = 'PT409', message = 'Um bloco está em processamento. Aguarde a conclusão para retomar.';
  end if;
  if control.enabled and control.phase = 'running' then return; end if;

  if exists (
    select 1 from public.ingest_jobs j
    left join public.catalog_papers p on p.id = j.paper_id
    where j.status = 'ready' and (
      p.status is distinct from 'published'
      or not exists (select 1 from public.catalog_questions q where q.paper_id = p.id and q.status = 'published')
      or exists (select 1 from public.catalog_questions q where q.paper_id = p.id and q.status = 'draft')
    )
  ) then
    raise exception using errcode = 'PT409', message = 'Abra os lotes prontos. Publique a prova e as questões conferidas, arquive as demais ou descarte o lote.';
  end if;

  update public.source_candidates c
  set paper_id = j.paper_id, status = 'accepted', reviewed_at = coalesce(c.reviewed_at, now())
  from public.ingest_jobs j
  where j.id = c.id and j.status = 'ready' and (c.paper_id is null or c.paper_id = j.paper_id);
  update public.ingest_jobs set status = 'reviewed', updated_at = now() where status = 'ready';
  update public.ingest_jobs set status = 'extracting', issue = '', updated_at = now() where status = 'quota';
  update public.ingest_control
  set enabled = true, phase = 'running', completed_in_cycle = 0, last_error = '', lease_until = null, updated_at = now()
  where id = true;
end;
$$;

revoke all on function public.next_catalog_ingest_source(), public.link_catalog_source(text, text, text), public.resume_catalog_ingest() from public, anon, authenticated;
grant execute on function public.next_catalog_ingest_source(), public.link_catalog_source(text, text, text), public.resume_catalog_ingest() to service_role;
revoke all on function public.register_catalog_ingest_job(text, timestamptz, jsonb, text, text[], jsonb) from public, anon, authenticated;
grant execute on function public.register_catalog_ingest_job(text, timestamptz, jsonb, text, text[], jsonb) to service_role;
revoke all on function public.advance_catalog_ingest_job(text, timestamptz, integer, integer, text) from public, anon, authenticated;
grant execute on function public.advance_catalog_ingest_job(text, timestamptz, integer, integer, text) to service_role;
