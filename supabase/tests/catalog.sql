begin;

do $$
declare
  alice uuid := gen_random_uuid();
  result jsonb;
  saved public.catalog_attempts%rowtype;
  snapshot jsonb := '[{"id":"q1","options":["3","4"],"correctAnswer":1,"explanation":"2+2=4"},{"id":"q2","options":["A","B"],"correctAnswer":0,"explanation":"A"}]'::jsonb;
begin
  if has_table_privilege('anon', 'public.catalog_questions', 'SELECT') or has_table_privilege('authenticated', 'public.catalog_attempts', 'SELECT') then raise exception 'Catálogo exposto ao cliente'; end if;
  if has_function_privilege('anon', 'public.save_catalog_attempt(text,uuid,jsonb,boolean)', 'EXECUTE') then raise exception 'RPC exposta ao cliente'; end if;

  insert into public.catalog_papers (id, data, status, identity_key) values ('p1', '{"title":"Prova de teste"}', 'published', 'p1');
  insert into public.catalog_questions (id, paper_id, data, status, identity_key) values ('q1', 'p1', '{"text":"Quanto é 2+2?"}', 'published', 'q1');
  insert into public.catalog_attempts (id, user_id, data) values (alice, 'alice', jsonb_build_object('snapshot', snapshot, 'answers', '{}'::jsonb, 'createdAt', now()));
  result := public.save_catalog_attempt('alice', alice, '{"q1":1,"q2":9,"q3":0}'::jsonb, false);
  if result->>'saved' <> 'true' then raise exception 'Resposta não salva'; end if;
  select * into saved from public.catalog_attempts where id = alice;
  if saved.data->'answers' <> '{"q1":1}'::jsonb then raise exception 'Respostas inválidas não foram filtradas'; end if;
  result := public.save_catalog_attempt('alice', alice, '{"q1":1,"q2":0}'::jsonb, true);
  if (result->>'score')::numeric <> 100 then raise exception 'Nota incorreta'; end if;
  result := public.save_catalog_attempt('alice', alice, '{"q1":0}'::jsonb, true);
  if (result->>'score')::numeric <> 100 then raise exception 'Entrega duplicada alterou a nota'; end if;
  begin
    perform public.save_catalog_attempt('bob', alice, '{}'::jsonb, true);
    raise exception 'Isolamento falhou';
  exception when others then
    if sqlerrm = 'Isolamento falhou' then raise; end if;
  end;

  if public.reserve_catalog_hint('alice', current_date) is not true then raise exception 'Dica bloqueada'; end if;
  update public.catalog_hint_usage set count = 20 where user_id = 'alice';
  if public.reserve_catalog_hint('alice', current_date) is not false then raise exception 'Limite de dicas ignorado'; end if;
  perform public.release_catalog_hint('alice', current_date);
  if (select count from public.catalog_hint_usage where user_id = 'alice') <> 19 then raise exception 'Estorno falhou'; end if;
end;
$$;

rollback;
