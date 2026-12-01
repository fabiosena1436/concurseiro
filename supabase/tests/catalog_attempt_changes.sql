begin;

do $$
declare
  attempt_id uuid := gen_random_uuid();
  saved jsonb;
begin
  if has_function_privilege('anon', 'public.save_catalog_attempt_changes(text,uuid,jsonb,jsonb,boolean)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.save_catalog_attempt_changes(text,uuid,jsonb,jsonb,boolean)', 'EXECUTE')
  then raise exception 'Somente o serviço deve gravar respostas.'; end if;

  insert into public.catalog_attempts (id, user_id, data)
  values (attempt_id, 'attempt-test-user', '{
    "snapshot":[
      {"id":"q1","options":["a","b"],"correctAnswer":1},
      {"id":"q2","options":["a","b"],"correctAnswer":0},
      {"id":"q3","options":["a","b"],"correctAnswer":1}
    ],
    "answers": {}
  }');

  begin
    perform public.save_catalog_attempt_changes('other-user', attempt_id, '{"q1":0}', '{"q1":null}', false);
    raise exception 'Uma conta alterou o treino de outra.';
  exception when sqlstate 'PT404' then null;
  end;

  begin
    perform public.save_catalog_attempt_changes('attempt-test-user', attempt_id, '{"q1":1000000000000}', '{"q1":null}', false);
    raise exception 'Alternativa inválida foi aceita.';
  exception when sqlstate 'PT400' then null;
  end;

  perform public.save_catalog_attempt_changes('attempt-test-user', attempt_id, '{"q1":0}', '{"q1":null}', false);
  saved := public.save_catalog_attempt_changes('attempt-test-user', attempt_id, '{"q2":0}', '{"q2":null}', false);
  if saved->'answers' is distinct from '{"q1":0,"q2":0}'::jsonb then
    raise exception 'A resposta da primeira aba foi perdida.';
  end if;

  perform public.save_catalog_attempt_changes('attempt-test-user', attempt_id, '{"q1":1}', '{"q1":0}', false);
  saved := public.save_catalog_attempt_changes('attempt-test-user', attempt_id, '{"q1":1}', '{"q1":0}', false);
  if saved->'answers' is distinct from '{"q1":1,"q2":0}'::jsonb then
    raise exception 'A repetição da gravação alterou outras respostas.';
  end if;
  begin
    perform public.save_catalog_attempt_changes('attempt-test-user', attempt_id, '{"q1":0}', '{"q1":null}', false);
    raise exception 'Uma resposta desatualizada sobrescreveu a seleção atual.';
  exception when sqlstate 'PT409' then null;
  end;

  saved := public.save_catalog_attempt_changes('attempt-test-user', attempt_id, '{"q3":1}', '{"q3":null}', true);
  if (saved->>'score')::numeric is distinct from 100 then
    raise exception 'A entrega não contabilizou as seleções pendentes e gravadas.';
  end if;
  saved := public.save_catalog_attempt_changes('attempt-test-user', attempt_id, '{"q3":0}', '{"q3":1}', true);
  if (saved->>'score')::numeric is distinct from 100 then
    raise exception 'Repetir a entrega mudou a nota.';
  end if;
end;
$$;

rollback;
