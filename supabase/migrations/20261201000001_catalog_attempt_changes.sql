-- Apply changes to the requested questions without replacing answers from another session.
create or replace function public.save_catalog_attempt_changes(
  p_user_id text,
  p_id uuid,
  p_answers jsonb,
  p_expected jsonb,
  p_finish boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  attempt public.catalog_attempts%rowtype;
  current_answers jsonb;
  question_id text;
  selection jsonb;
  expected_selection jsonb;
  current_selection jsonb;
  options_count integer;
  result jsonb;
begin
  if jsonb_typeof(p_answers) is distinct from 'object' or jsonb_typeof(p_expected) is distinct from 'object' then
    raise sqlstate 'PT400' using message = 'Respostas inválidas.';
  end if;
  if exists (select 1 from jsonb_object_keys(p_expected) as keys(id) where not (p_answers ? keys.id)) then
    raise sqlstate 'PT400' using message = 'Respostas inválidas.';
  end if;

  select * into attempt from public.catalog_attempts where id = p_id and user_id = p_user_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'Treino não encontrado.';
  end if;
  if attempt.status = 'completed' then
    if p_finish then
      return jsonb_build_object('score', (attempt.data->>'score')::numeric);
    end if;
    raise sqlstate 'PT409' using message = 'Este treino já foi concluído.';
  end if;

  current_answers := case when jsonb_typeof(attempt.data->'answers') = 'object'
    then attempt.data->'answers' else '{}'::jsonb end;
  for question_id, selection in select key, value from jsonb_each(p_answers) loop
    select jsonb_array_length(question->'options') into options_count
      from jsonb_array_elements(attempt.data->'snapshot') as item(question)
      where question->>'id' = question_id;
    if options_count is null
       or jsonb_typeof(selection) is distinct from 'number'
       or selection::text !~ '^[0-9]+$'
    then
      raise sqlstate 'PT400' using message = 'Selecione uma alternativa válida para esta questão.';
    end if;
    if selection::numeric >= options_count then
      raise sqlstate 'PT400' using message = 'Selecione uma alternativa válida para esta questão.';
    end if;

    expected_selection := p_expected->question_id;
    if expected_selection is null or jsonb_typeof(expected_selection) not in ('number', 'null') then
      raise sqlstate 'PT400' using message = 'Atualize o treino antes de alterar a resposta.';
    end if;
    current_selection := coalesce(current_answers->question_id, 'null'::jsonb);
    if current_selection is distinct from expected_selection and current_selection is distinct from selection then
      raise sqlstate 'PT409' using message = 'A resposta mudou em outra aba. Atualize o treino e confira a seleção antes de tentar novamente.';
    end if;
  end loop;

  -- Reuse the existing validation and scoring contract under the same row lock.
  result := public.save_catalog_attempt(p_user_id, p_id, current_answers || p_answers, p_finish);
  if p_finish then
    return result;
  end if;
  select data->'answers' into current_answers from public.catalog_attempts where id = p_id;
  return result || jsonb_build_object('answers', current_answers);
end;
$$;

revoke all on function public.save_catalog_attempt_changes(text, uuid, jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.save_catalog_attempt_changes(text, uuid, jsonb, jsonb, boolean) to service_role;
