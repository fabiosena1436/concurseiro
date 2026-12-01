create function public.save_catalog_paper_editorial(
  p_id text, p_before jsonb, p_paper jsonb, p_identity_key text, p_filter_keys text[]
) returns void language plpgsql security definer set search_path = '' as $$
declare
  previous public.catalog_papers%rowtype;
  metadata jsonb;
  metadata_keys text[];
  next_status text := p_paper->>'status';
begin
  select * into previous from public.catalog_papers where id = p_id for update;
  if previous.data is distinct from p_before then
    raise sqlstate 'PT409' using message = 'A prova mudou. Reabra os dados e tente novamente.';
  end if;

  if next_status = 'draft' and exists (
    select 1 from public.catalog_questions where paper_id = p_id and status = 'published'
  ) then
    raise sqlstate 'PT409' using message = 'Arquive as questões publicadas antes de ocultar a prova.';
  end if;

  if previous.id is null then
    insert into public.catalog_papers (id, data, status, identity_key, filter_keys)
    values (p_id, p_paper, next_status, p_identity_key, p_filter_keys);
    return;
  end if;

  update public.catalog_papers set data = p_paper, status = next_status, identity_key = p_identity_key,
    filter_keys = p_filter_keys, updated_at = now() where id = p_id;

  metadata := jsonb_build_object(
    'banca', p_paper->'banca', 'year', p_paper->'year', 'concurso', p_paper->'concurso',
    'tipo', p_paper->'tipo', 'orgao', p_paper->'orgao', 'cargo', p_paper->'cargo', 'escolaridade', p_paper->'escolaridade'
  );
  metadata_keys := array(select key from unnest(p_filter_keys) as key where key ~ '^(banca|year|tipo|orgao|cargo|escolaridade)=');

  update public.catalog_questions q set data = q.data || metadata,
    filter_keys = array(select key from unnest(q.filter_keys) as key where key !~ '^(banca|year|tipo|orgao|cargo|escolaridade)=') || metadata_keys
    where q.paper_id = p_id and q.data is distinct from (q.data || metadata);
end;
$$;

create function public.save_catalog_question_editorial(
  p_id text, p_paper_id text, p_expected_version integer, p_expected_paper jsonb,
  p_question jsonb, p_identity_key text, p_filter_keys text[], p_reason text
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  previous public.catalog_questions%rowtype;
  paper public.catalog_papers%rowtype;
  previous_paper_id text;
  next_version integer;
  next_status text := p_question->>'status';
begin
  select paper_id into previous_paper_id from public.catalog_questions where id = p_id;
  -- Todas as operações editoriais travam primeiro as provas, depois as questões.
  perform id from public.catalog_papers where id in (p_paper_id, previous_paper_id) order by id for update;
  select * into paper from public.catalog_papers where id = p_paper_id;
  if not found then raise sqlstate 'PT404' using message = 'Prova de origem não encontrada.'; end if;
  if (p_expected_paper is not null and paper.data is distinct from p_expected_paper)
     or (next_status = 'published' and paper.status <> 'published') then
    raise sqlstate 'PT409' using message = 'A prova de origem mudou. Reabra a questão antes de continuar.';
  end if;

  select * into previous from public.catalog_questions where id = p_id for update;
  if coalesce(previous.version, 0) is distinct from p_expected_version or previous.paper_id is distinct from previous_paper_id then
    raise sqlstate 'PT409' using message = 'A questão foi alterada. Reabra a revisão antes de salvar.';
  end if;

  next_version := p_expected_version + 1;
  if previous.id is null then
    insert into public.catalog_questions (id, paper_id, data, status, identity_key, filter_keys, version)
    values (p_id, p_paper_id, p_question, next_status, p_identity_key, p_filter_keys, next_version);
  else
    insert into public.catalog_revisions (question_id, version, data)
    values (p_id, previous.version, previous.data || jsonb_build_object('savedAt', now(), 'reason', p_reason))
    on conflict (question_id, version) do nothing;

    update public.catalog_questions set paper_id = p_paper_id, data = p_question, status = next_status,
      identity_key = p_identity_key, filter_keys = p_filter_keys, version = next_version, updated_at = now()
      where id = p_id;
  end if;
  return next_version;
end;
$$;

create function public.publish_catalog_review(p_paper_id text, p_expected_paper jsonb, p_questions jsonb, p_actor text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  paper public.catalog_papers%rowtype;
  previous public.catalog_questions%rowtype;
  item jsonb;
  published_count integer := 0;
  reviewed_at timestamptz := now();
begin
  if jsonb_typeof(p_questions) is distinct from 'array' then
    raise sqlstate 'PT400' using message = 'Seleção de questões inválida.';
  end if;
  if jsonb_array_length(p_questions) not between 1 and 500 then
    raise sqlstate 'PT400' using message = 'Selecione de 1 a 500 questões.';
  end if;
  select * into paper from public.catalog_papers where id = p_paper_id for update;
  if not found then raise sqlstate 'PT404' using message = 'Prova não encontrada.'; end if;
  if paper.data is distinct from p_expected_paper then
    raise sqlstate 'PT409' using message = 'A prova foi alterada. Reabra a revisão antes de publicar.';
  end if;
  if paper.status = 'draft' and paper.data->'rightsConfirmed' is distinct from 'true'::jsonb then
    raise sqlstate 'PT409' using message = 'Confirme o direito de disponibilizar o PDF.';
  end if;

  for item in select value from jsonb_array_elements(p_questions) order by value->>'id' loop
    select * into previous from public.catalog_questions where id = item->>'id' and paper_id = p_paper_id for update;
    if not found or previous.status <> 'draft' or previous.version is distinct from (item->>'version')::integer then
      raise sqlstate 'PT409' using message = 'Uma questão selecionada mudou. Reabra a revisão e selecione as questões novamente.';
    end if;

    insert into public.catalog_revisions (question_id, version, data)
    values (previous.id, previous.version, previous.data || jsonb_build_object('savedAt', reviewed_at, 'reason', 'Publicação após revisão'))
    on conflict (question_id, version) do nothing;

    update public.catalog_questions set status = 'published', version = previous.version + 1,
      identity_key = item->>'identityKey', updated_at = reviewed_at,
      filter_keys = array(select jsonb_array_elements_text(item->'filterKeys')),
      data = previous.data || (item->'metadata') || jsonb_build_object(
        'status', 'published', 'paperId', p_paper_id, 'version', previous.version + 1, 'warnings', item->'warnings',
        'reviewedBy', p_actor, 'reviewedAt', reviewed_at, 'updatedAt', reviewed_at
      ) where id = previous.id;
    published_count := published_count + 1;
  end loop;

  if paper.status = 'draft' then
    update public.catalog_papers set status = 'published', updated_at = reviewed_at,
      data = paper.data || jsonb_build_object('status', 'published', 'updatedAt', reviewed_at)
      where id = p_paper_id;
  end if;
  return published_count;
end;
$$;

create function public.remove_catalog_paper(p_id text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  paper public.catalog_papers%rowtype;
begin
  select * into paper from public.catalog_papers where id = p_id for update;
  if not found then raise sqlstate 'PT404' using message = 'Prova não encontrada.'; end if;
  if exists (select 1 from public.catalog_questions where paper_id = p_id and status <> 'archived') then
    raise sqlstate 'PT409' using message = 'Arquive todas as questões vinculadas antes de excluir a prova.';
  end if;

  perform id from public.ingest_jobs where paper_id = p_id for update;
  if exists (select 1 from public.ingest_jobs where paper_id = p_id and status in ('extracting', 'quota')) then
    raise sqlstate 'PT409' using message = 'Descarte o lote de ingestão que ainda está em processamento antes de excluir a prova.';
  end if;

  update public.ingest_jobs set paper_id = null, status = 'rejected',
    issue = 'Prova excluída pelo administrador.', updated_at = now() where paper_id = p_id;
  delete from public.catalog_questions where paper_id = p_id;
  delete from public.catalog_import_jobs where paper_id = p_id;
  delete from public.catalog_papers where id = p_id;
  return jsonb_build_object('pdfPath', paper.data->'pdfPath', 'answerKeyPath', paper.data->'answerKeyPath');
end;
$$;

revoke all on function public.save_catalog_paper_editorial(text, jsonb, jsonb, text, text[]),
  public.save_catalog_question_editorial(text, text, integer, jsonb, jsonb, text, text[], text),
  public.publish_catalog_review(text, jsonb, jsonb, text), public.remove_catalog_paper(text) from public, anon, authenticated;
grant execute on function public.save_catalog_paper_editorial(text, jsonb, jsonb, text, text[]),
  public.save_catalog_question_editorial(text, text, integer, jsonb, jsonb, text, text[], text),
  public.publish_catalog_review(text, jsonb, jsonb, text), public.remove_catalog_paper(text) to service_role;
