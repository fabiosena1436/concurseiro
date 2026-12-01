begin;

do $$
declare
  v_source constant text := repeat('a', 64);
  v_notice constant text := repeat('b', 64);
  v_manual constant text := repeat('c', 64);
  v_lease constant timestamptz := now() + interval '2 minutes';
  v_url constant text := 'https://example.gov.br/provas/prova.pdf';
begin
  insert into public.source_candidates (id, url, title, year, banca, discovered_at)
  select md5(n::text) || md5(n::text), 'https://example.gov.br/antigas/' || n || '.pdf', 'Caderno antigo', 2023, 'Exemplo', now() - interval '1 day'
  from generate_series(1, 110) n;
  insert into public.ingest_jobs(id, url, status)
  select id, url, 'skipped' from public.source_candidates where url like 'https://example.gov.br/antigas/%';
  insert into public.source_candidates (id, url, title, banca, discovered_at)
  values (v_notice, 'https://example.gov.br/boletim-oficial/bol.pdf', 'Boletim oficial', 'A identificar', now() - interval '1 hour'),
         (v_source, v_url, 'Caderno de prova', 'A identificar', now()),
         (v_manual, 'https://example.gov.br/manual.pdf', 'Documento fornecido', 'Exemplo', now());
  if (select document_kind from public.source_candidates where id = v_notice) <> 'notice' then raise exception 'Classificação do boletim falhou'; end if;
  if (select id from public.next_catalog_ingest_source()) is distinct from v_source then raise exception 'Fontes processadas ou boletim bloquearam a fila'; end if;
  if has_function_privilege('anon', 'public.resume_catalog_ingest()', 'EXECUTE') then raise exception 'Função de operação disponível ao público'; end if;

  update public.ingest_control set lease_until = v_lease, completed_in_cycle = 0 where id = true;
  perform public.register_catalog_ingest_job(v_source, v_lease, jsonb_build_object('id', 'ingest-fixture', 'sourceUrl', v_url, 'title', 'Caderno'), 'ingest-fixture', array[]::text[], '["Questão 1"]');
  if not exists (select 1 from public.ingest_jobs where id = v_source and paper_id = 'ingest-fixture') then raise exception 'Lote não foi associado ao rascunho'; end if;
  if public.link_catalog_source(v_manual, 'ingest-fixture', 'admins') then raise exception 'Fonte de outro documento foi associada'; end if;

  update public.ingest_control set enabled = false, phase = 'paused' where id = true;
  if not public.advance_catalog_ingest_job(v_source, v_lease, 0, 1, 'fake') then raise exception 'Último bloco não deixou lote pronto'; end if;
  if (select phase from public.ingest_control where id = true) <> 'paused' then raise exception 'Conclusão de bloco desfez a pausa'; end if;
  if (select completed_in_cycle from public.ingest_control where id = true) <> 1 then raise exception 'Rodada não contabilizou a prova'; end if;
  begin
    perform public.advance_catalog_ingest_job(v_source, v_lease, 0, 1, 'fake');
    raise exception 'Bloco repetido contabilizado';
  exception when sqlstate 'PT409' then null;
  end;

  update public.ingest_control set lease_until = null, phase = 'awaiting_review' where id = true;
  begin
    perform public.resume_catalog_ingest();
    raise exception 'Lote que não foi revisado liberou outra rodada';
  exception when sqlstate 'PT409' then null;
  end;
  update public.catalog_papers set status = 'published' where id = 'ingest-fixture';
  insert into public.catalog_questions(id, paper_id, data, status, identity_key)
  values ('ingest-question-fixture', 'ingest-fixture', '{}'::jsonb, 'published', 'ingest-question-fixture');
  perform public.resume_catalog_ingest();
  if (select status from public.ingest_jobs where id = v_source) <> 'reviewed' then raise exception 'Conclusão não foi registrada'; end if;
  if not exists (select 1 from public.source_candidates where id = v_source and status = 'accepted' and paper_id = 'ingest-fixture') then raise exception 'Fonte revisada não foi vinculada'; end if;
  if (select phase from public.ingest_control where id = true) <> 'running' then raise exception 'Rodada seguinte não foi liberada'; end if;
end;
$$;

rollback;
