begin;

do $$
declare
  alice_id uuid := gen_random_uuid();
  bob_id uuid := gen_random_uuid();
  another_id uuid := gen_random_uuid();
  returned jsonb;
  profile public.study_profiles%rowtype;
  stats public.study_stats%rowtype;
  questions jsonb := '[{"id":"q1","question":"Quanto é 2 + 2?","options":["3","4"],"correctAnswer":1,"explanation":"2 + 2 = 4","subject":"Matemática","topic":"Soma","difficulty":"basic","source":"generated_ai"}]'::jsonb;
  config jsonb := '{"concurso":"Exemplo","cargo":"Analista","subject":"Matemática","topic":"Soma","quantity":1}'::jsonb;
begin
  if has_table_privilege('anon', 'public.study_sessions', 'SELECT') or has_table_privilege('authenticated', 'public.study_sessions', 'SELECT') then raise exception 'Sessões expostas ao cliente'; end if;
  if has_function_privilege('anon', 'public.record_study_answer(text,uuid,text,integer)', 'EXECUTE') then raise exception 'RPC exposta ao cliente'; end if;
  if has_function_privilege('authenticated', 'public.finish_study_session(text,uuid,integer,integer[])', 'EXECUTE') then raise exception 'Finalização exposta ao cliente'; end if;

  if public.reserve_study_generation('quota-test') is not true then raise exception 'Primeira geração bloqueada'; end if;
  if public.reserve_study_generation('quota-test') is not true then raise exception 'Segunda geração bloqueada'; end if;
  if public.reserve_study_generation('quota-test') is not true then raise exception 'Terceira geração bloqueada'; end if;
  if public.reserve_study_generation('quota-test') is not false then raise exception 'Limite gratuito ignorado'; end if;
  perform public.release_study_generation('quota-test');
  if public.reserve_study_generation('quota-test') is not true then raise exception 'Estorno da geração falhou'; end if;

  insert into public.study_sessions (id, user_id, mode, config, questions) values (alice_id, 'alice', 'learning', config, questions);
  insert into public.study_sessions (id, user_id, mode, config, questions) values (bob_id, 'bob', 'exam', config, questions);
  returned := public.record_study_answer('alice', alice_id, 'q1', 1);
  if (returned->'answer'->>'isCorrect')::boolean is not true then raise exception 'Correção incorreta'; end if;
  returned := public.record_study_answer('alice', alice_id, 'q1', 0);
  if (returned->'answer'->>'selectedAnswer')::integer <> 1 then raise exception 'Resposta do aprendizado foi alterada'; end if;
  returned := public.finish_study_session('alice', alice_id);
  if (returned->>'score')::numeric <> 100 then raise exception 'Nota incorreta'; end if;
  returned := public.finish_study_session('alice', alice_id);
  select * into stats from public.study_stats where user_id = 'alice';
  if stats.total_answered <> 1 or stats.sessions_completed <> 1 then raise exception 'Finalização duplicou métricas'; end if;
  select * into profile from public.study_profiles where user_id = 'alice';
  if profile.total_attempts <> 1 or profile.mastery_level <> 'insufficient_data' then raise exception 'Domínio prematuro'; end if;

  begin
    perform public.record_study_answer('bob', alice_id, 'q1', 0);
    raise exception 'Isolamento falhou';
  exception when others then
    if sqlerrm = 'Isolamento falhou' then raise; end if;
  end;

  returned := to_jsonb(public.toggle_study_mark('bob', bob_id, 'q1'));
  if returned <> '["q1"]'::jsonb then raise exception 'Marcação incorreta'; end if;
  returned := public.record_study_answer('bob', bob_id, 'q1', 0);
  returned := public.record_study_answer('bob', bob_id, 'q1', 1);
  if (returned->'answer'->>'selectedAnswer')::integer <> 1 then raise exception 'Resposta da prova não foi atualizada'; end if;
  returned := public.finish_study_session('bob', bob_id);
  if (returned->>'score')::numeric <> 100 then raise exception 'Resposta atualizada não foi contabilizada'; end if;

  insert into public.study_sessions (id, user_id, mode, config, questions, deadline_at)
  values (another_id, 'bob', 'exam', config, questions, now() - interval '1 minute');
  begin
    perform public.record_study_answer('bob', another_id, 'q1', 1);
    raise exception 'Prazo ignorado';
  exception when others then
    if sqlerrm = 'Prazo ignorado' then raise; end if;
  end;
end;
$$;

rollback;
