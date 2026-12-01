begin;

do $$
declare
  draft_paper jsonb := '{"status":"draft","rightsConfirmed":true,"pdfPath":"papers/editorial/exam-test.pdf"}';
  next_paper jsonb;
  draft_question jsonb := '{"status":"draft","version":1,"text":"Questão de teste"}';
  selection jsonb := '[
    {"id":"editorial-a","version":1,"identityKey":"key-a","warnings":[],"metadata":{},"filterKeys":["subject=matemática"]},
    {"id":"editorial-z","version":1,"identityKey":"key-z","warnings":[],"metadata":{},"filterKeys":["subject=matemática"]}
  ]';
  source_id text := repeat('b', 64);
  import_id text := repeat('a', 64);
  attempt_id uuid := gen_random_uuid();
  archived jsonb;
begin
  if has_function_privilege('anon', 'public.publish_catalog_review(text,jsonb,jsonb,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.remove_catalog_paper(text)', 'EXECUTE') then
    raise exception 'As operações editoriais não podem ser executadas pelo usuário do catálogo';
  end if;

  perform public.save_catalog_paper_editorial('editorial', null, draft_paper, 'fixture-editorial', '{}');
  perform public.save_catalog_question_editorial('editorial-a', 'editorial', 0, draft_paper, draft_question, 'draft-a', '{}', 'Teste');
  perform public.save_catalog_question_editorial('editorial-z', 'editorial', 0, draft_paper, draft_question, 'draft-z', '{}', 'Teste');

  begin
    perform public.publish_catalog_review('editorial', draft_paper, jsonb_set(selection, '{1,version}', '2'), 'reviewer');
    raise exception 'Uma questão foi publicada com versão desatualizada';
  exception when sqlstate 'PT409' then null;
  end;
  if exists (select 1 from public.catalog_questions where paper_id = 'editorial' and status <> 'draft')
    or exists (select 1 from public.catalog_revisions where question_id in ('editorial-a', 'editorial-z'))
    or (select status from public.catalog_papers where id = 'editorial') <> 'draft' then
    raise exception 'A falha em uma questão não reverteu o lote';
  end if;

  begin
    perform public.publish_catalog_review('editorial', draft_paper, jsonb_set(selection, '{1,identityKey}', '"key-a"'), 'reviewer');
    raise exception 'Questões em duplicidade foram publicadas';
  exception when unique_violation then null;
  end;
  if exists (select 1 from public.catalog_questions where paper_id = 'editorial' and status <> 'draft') then
    raise exception 'O conflito de duplicidade publicou parte do lote';
  end if;

  if public.publish_catalog_review('editorial', draft_paper, selection, 'reviewer') <> 2 then
    raise exception 'Quantidade de publicações incorreta';
  end if;
  if (select status from public.catalog_papers where id = 'editorial') <> 'published'
    or (select count(*) from public.catalog_questions where paper_id = 'editorial' and status = 'published' and version = 2 and data->>'reviewedBy' = 'reviewer') <> 2
    or (select count(*) from public.catalog_revisions where question_id in ('editorial-a', 'editorial-z') and version = 1) <> 2 then
    raise exception 'Questões, revisões e prova não foram publicadas em conjunto';
  end if;

  select data into next_paper from public.catalog_papers where id = 'editorial';
  begin
    perform public.save_catalog_paper_editorial('editorial', next_paper, next_paper || '{"status":"draft"}', 'fixture-editorial', '{}');
    raise exception 'A prova foi ocultada enquanto tinha questões publicadas';
  exception when sqlstate 'PT409' then null;
  end;
  perform public.save_catalog_paper_editorial('editorial', next_paper, next_paper || '{"banca":"FGV","year":2026}', 'fixture-editorial', array['banca=fgv', 'year=2026', 'search=prova']);
  if (select count(*) from public.catalog_questions where paper_id = 'editorial'
      and data->>'banca' = 'FGV' and filter_keys @> array['subject=matemática','banca=fgv','year=2026']) <> 2 then
    raise exception 'Metadados e filtros derivados da prova não foram sincronizados';
  end if;

  insert into public.source_candidates (id, url, title, year, banca)
  values (source_id, 'https://example.invalid/editorial.pdf', 'Prova de teste editorial', 2026, 'FGV');
  insert into public.ingest_jobs (id, paper_id, url) values (source_id, 'editorial', 'https://example.invalid/editorial.pdf');
  insert into public.catalog_import_jobs (id, paper_id, question_ids) values (import_id, 'editorial', array['editorial-a','editorial-z']);
  insert into public.catalog_attempts (id, user_id, status, data)
  values (attempt_id, 'editorial-student', 'completed', '{"snapshot":[{"id":"editorial-a","text":"Questão de teste"}]}');

  select data into next_paper from public.catalog_papers where id = 'editorial';
  select data || '{"status":"archived","version":3}' into archived from public.catalog_questions where id = 'editorial-a';
  perform public.save_catalog_question_editorial('editorial-a', 'editorial', 2, next_paper, archived, 'key-a', '{}', 'Arquivamento');
  select data || '{"status":"archived","version":3}' into archived from public.catalog_questions where id = 'editorial-z';
  perform public.save_catalog_question_editorial('editorial-z', 'editorial', 2, next_paper, archived, 'key-z', '{}', 'Arquivamento');

  begin
    perform public.remove_catalog_paper('editorial');
    raise exception 'Uma prova com ingestão ativa foi excluída';
  exception when sqlstate 'PT409' then null;
  end;
  if not exists (select 1 from public.catalog_import_jobs where id = import_id)
    or (select count(*) from public.catalog_questions where paper_id = 'editorial') <> 2 then
    raise exception 'A exclusão interrompida removeu parte dos registros';
  end if;

  update public.ingest_jobs set status = 'rejected' where id = source_id;
  if public.remove_catalog_paper('editorial')->>'pdfPath' <> 'papers/editorial/exam-test.pdf' then
    raise exception 'O caminho do PDF excluído não foi retornado para limpeza';
  end if;
  if exists (select 1 from public.catalog_papers where id = 'editorial')
    or exists (select 1 from public.catalog_import_jobs where id = import_id)
    or exists (select 1 from public.catalog_questions where paper_id = 'editorial')
    or not exists (select 1 from public.ingest_jobs where id = source_id and paper_id is null and status = 'rejected')
    or (select data#>>'{snapshot,0,id}' from public.catalog_attempts where id = attempt_id) is distinct from 'editorial-a' then
    raise exception 'A exclusão não preservou o histórico e liberou os vínculos esperados';
  end if;
end;
$$;

rollback;
