-- Private study data. Firebase Auth is verified by the Edge Function before it uses service_role.
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  mode text not null check (mode in ('learning', 'exam')),
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  config jsonb not null,
  questions jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) > 0),
  responses jsonb not null default '{}'::jsonb check (jsonb_typeof(responses) = 'object'),
  marked_for_review text[] not null default '{}',
  score numeric(5,2),
  created_at timestamptz not null default now(),
  deadline_at timestamptz,
  completed_at timestamptz,
  time_taken integer
);
create index if not exists study_sessions_user_recent on public.study_sessions (user_id, created_at desc);

create table if not exists public.study_profiles (
  user_id text not null,
  profile_key text not null,
  concurso text not null,
  concurso_key text not null,
  cargo text not null default '',
  subject text not null,
  subject_key text not null,
  topic text not null,
  total_attempts integer not null default 0,
  correct_answers integer not null default 0,
  incorrect_answers integer not null default 0,
  accuracy numeric(5,2) not null default 0,
  recent_accuracy numeric(5,2) not null default 0,
  recent jsonb not null default '[]'::jsonb,
  mastery_level text not null default 'insufficient_data',
  session_count integer not null default 0,
  recurring_errors integer not null default 0,
  last_studied_at timestamptz,
  next_review_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, profile_key)
);
create index if not exists study_profiles_subject on public.study_profiles (user_id, concurso_key, subject_key);

create table if not exists public.study_stats (
  user_id text primary key,
  total_answered integer not null default 0,
  total_correct integer not null default 0,
  sessions_completed integer not null default 0,
  total_time_seconds integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.study_usage (
  user_id text primary key,
  generation_count integer not null default 0 check (generation_count >= 0),
  unlocked boolean not null default false
);

create table if not exists public.study_settings (
  id boolean primary key default true check (id),
  minimum_answers integer not null default 5 check (minimum_answers between 2 and 20),
  thresholds integer[] not null default array[50,70,85,95]
    check (array_length(thresholds, 1) = 4 and thresholds[1] > 0 and thresholds[2] > thresholds[1] and thresholds[3] > thresholds[2] and thresholds[4] > thresholds[3] and thresholds[4] <= 100)
);
insert into public.study_settings (id) values (true) on conflict (id) do nothing;

alter table public.study_sessions enable row level security;
alter table public.study_profiles enable row level security;
alter table public.study_stats enable row level security;
alter table public.study_usage enable row level security;
alter table public.study_settings enable row level security;
revoke all on public.study_sessions, public.study_profiles, public.study_stats, public.study_usage, public.study_settings from public, anon, authenticated;
grant select, insert, update, delete on public.study_sessions, public.study_profiles, public.study_stats, public.study_usage, public.study_settings to service_role;

create or replace function public.reserve_study_generation(p_user_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  if not exists (select 1 from public.study_usage where user_id = p_user_id and unlocked) then
    insert into public.study_usage (user_id, generation_count) values (p_user_id, 1)
    on conflict (user_id) do update set generation_count = public.study_usage.generation_count + 1
    where public.study_usage.generation_count < 3
    returning generation_count into v_count;
    return v_count is not null;
  end if;
  return true;
end;
$$;

create or replace function public.release_study_generation(p_user_id text)
returns void language sql security definer set search_path = '' as $$
  update public.study_usage set generation_count = greatest(0, generation_count - 1)
  where user_id = p_user_id and not unlocked;
$$;

create or replace function public.record_study_answer(p_user_id text, p_session_id uuid, p_question_id text, p_selected integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.study_sessions%rowtype;
  q jsonb;
  a jsonb;
  v_previous_at timestamptz;
begin
  select * into s from public.study_sessions where id = p_session_id and user_id = p_user_id for update;
  if not found then raise exception 'Sessão não encontrada.'; end if;
  if s.status <> 'in_progress' then raise exception 'Sessão já concluída.'; end if;
  if s.mode = 'exam' and s.deadline_at is not null and now() > s.deadline_at then raise exception 'O tempo da prova terminou. Finalize a sessão.'; end if;
  select x.question into q from jsonb_array_elements(s.questions) as x(question) where x.question->>'id' = p_question_id limit 1;
  if q is null or p_selected is null or p_selected < 0 or p_selected >= jsonb_array_length(q->'options') then raise exception 'Resposta inválida.'; end if;
  if s.mode = 'learning' and s.responses ? p_question_id then
    return jsonb_build_object('mode', s.mode, 'question', q, 'answer', s.responses->p_question_id);
  end if;
  select max((e.value->>'answeredAt')::timestamptz) into v_previous_at from jsonb_each(s.responses) as e(key, value);
  a := jsonb_build_object(
    'selectedAnswer', p_selected,
    'isCorrect', p_selected = (q->>'correctAnswer')::integer,
    'answeredAt', now(),
    'responseTime', greatest(0, floor(extract(epoch from (now() - coalesce(v_previous_at, s.created_at))))::integer),
    'topic', q->>'topic',
    'difficulty', q->>'difficulty'
  );
  update public.study_sessions set responses = jsonb_set(s.responses, array[p_question_id], a, true) where id = s.id;
  return jsonb_build_object('mode', s.mode, 'question', q, 'answer', a);
end;
$$;

create or replace function public.toggle_study_mark(p_user_id text, p_session_id uuid, p_question_id text)
returns text[] language plpgsql security definer set search_path = '' as $$
declare s public.study_sessions%rowtype; v_marked text[];
begin
  select * into s from public.study_sessions where id = p_session_id and user_id = p_user_id for update;
  if not found or s.mode <> 'exam' then raise exception 'Prova não encontrada.'; end if;
  if s.status <> 'in_progress' then raise exception 'Prova já concluída.'; end if;
  if s.deadline_at is not null and now() > s.deadline_at then raise exception 'O tempo da prova terminou. Finalize a sessão.'; end if;
  if not exists (select 1 from jsonb_array_elements(s.questions) as x(question) where x.question->>'id' = p_question_id) then raise exception 'Questão inválida.'; end if;
  if p_question_id = any(s.marked_for_review) then
    select array_agg(x.item) into v_marked from unnest(s.marked_for_review) as x(item) where x.item <> p_question_id;
    v_marked := coalesce(v_marked, '{}'::text[]);
  else
    v_marked := array_append(s.marked_for_review, p_question_id);
  end if;
  update public.study_sessions set marked_for_review = v_marked where id = s.id;
  return v_marked;
end;
$$;

create or replace function public.finish_study_session(p_user_id text, p_session_id uuid, p_minimum integer default 5, p_thresholds integer[] default array[50,70,85,95])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.study_sessions%rowtype;
  item record;
  old_profile public.study_profiles%rowtype;
  v_key text;
  v_recent jsonb;
  v_recent_total integer;
  v_recent_correct integer;
  v_total integer;
  v_correct integer;
  v_sessions integer;
  v_level text;
  v_days integer;
  v_answered integer;
  v_correct_total integer;
  v_score numeric(5,2);
  v_completed timestamptz := now();
  v_time integer;
begin
  select * into s from public.study_sessions where id = p_session_id and user_id = p_user_id for update;
  if not found then raise exception 'Sessão não encontrada.'; end if;
  if s.status = 'completed' then return to_jsonb(s); end if;
  if p_minimum < 2 or p_minimum > 20 or array_length(p_thresholds, 1) <> 4 or p_thresholds[1] <= 0 or p_thresholds[2] <= p_thresholds[1] or p_thresholds[3] <= p_thresholds[2] or p_thresholds[4] <= p_thresholds[3] or p_thresholds[4] > 100 then raise exception 'Faixas de domínio inválidas.'; end if;
  v_answered := (select count(*) from jsonb_each(s.responses));
  v_correct_total := (select count(*) from jsonb_each(s.responses) as e(key, value) where (e.value->>'isCorrect')::boolean is true);
  v_score := round(v_correct_total::numeric / jsonb_array_length(s.questions) * 100, 2);
  v_time := greatest(0, floor(extract(epoch from (v_completed - s.created_at)))::integer);
  update public.study_sessions set status = 'completed', score = v_score, completed_at = v_completed, time_taken = v_time where id = s.id;

  for item in
    select coalesce(q->>'topic', 'Geral') as topic,
      count(*)::integer as total,
      count(*) filter (where (s.responses -> (q->>'id') ->> 'isCorrect')::boolean is true)::integer as correct,
      jsonb_agg(to_jsonb((s.responses -> (q->>'id') ->> 'isCorrect')::boolean)) as recent
    from jsonb_array_elements(s.questions) as x(q)
    where s.responses ? (q->>'id')
    group by coalesce(q->>'topic', 'Geral')
  loop
    v_key := md5(lower(trim(s.config->>'concurso')) || '|' || lower(trim(s.config->>'cargo')) || '|' || lower(trim(s.config->>'subject')) || '|' || lower(trim(item.topic)));
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id || '|' || v_key, 0));
    select * into old_profile from public.study_profiles where user_id = p_user_id and profile_key = v_key for update;
    if found then
      v_total := old_profile.total_attempts + item.total;
      v_correct := old_profile.correct_answers + item.correct;
      v_sessions := old_profile.session_count + 1;
      select coalesce(jsonb_agg(value order by ord), '[]'::jsonb) into v_recent from (
        select value, ord from jsonb_array_elements(old_profile.recent || item.recent) with ordinality as t(value, ord)
        order by ord desc limit 20
      ) as last_twenty;
    else
      v_total := item.total;
      v_correct := item.correct;
      v_sessions := 1;
      v_recent := item.recent;
    end if;
    v_recent_total := jsonb_array_length(v_recent);
    v_recent_correct := (select count(*) from jsonb_array_elements(v_recent) as x(value) where x.value = 'true'::jsonb);
    if v_recent_total < p_minimum then v_level := 'insufficient_data';
    elsif v_recent_correct::numeric / v_recent_total * 100 < p_thresholds[1] then v_level := 'priority';
    elsif v_recent_correct::numeric / v_recent_total * 100 < p_thresholds[2] then v_level := 'review';
    elsif v_recent_correct::numeric / v_recent_total * 100 < p_thresholds[3] then v_level := 'developing';
    elsif v_recent_correct::numeric / v_recent_total * 100 < p_thresholds[4] or v_sessions < 2 then v_level := 'good';
    else v_level := 'consolidated'; end if;
    v_days := case v_level when 'priority' then 1 when 'review' then 3 when 'developing' then 7 else 14 end;
    insert into public.study_profiles (user_id, profile_key, concurso, concurso_key, cargo, subject, subject_key, topic, total_attempts, correct_answers, incorrect_answers, accuracy, recent_accuracy, recent, mastery_level, session_count, recurring_errors, last_studied_at, next_review_at, updated_at)
    values (p_user_id, v_key, s.config->>'concurso', lower(trim(s.config->>'concurso')), s.config->>'cargo', s.config->>'subject', lower(trim(s.config->>'subject')), item.topic, v_total, v_correct, v_total-v_correct, round(v_correct::numeric/v_total*100,2), round(v_recent_correct::numeric/v_recent_total*100,2), v_recent, v_level, v_sessions, v_recent_total-v_recent_correct, v_completed, v_completed + make_interval(days => v_days), v_completed)
    on conflict (user_id, profile_key) do update set
      concurso = excluded.concurso, concurso_key = excluded.concurso_key, cargo = excluded.cargo, subject = excluded.subject, subject_key = excluded.subject_key, topic = excluded.topic,
      total_attempts = excluded.total_attempts, correct_answers = excluded.correct_answers, incorrect_answers = excluded.incorrect_answers, accuracy = excluded.accuracy, recent_accuracy = excluded.recent_accuracy, recent = excluded.recent, mastery_level = excluded.mastery_level, session_count = excluded.session_count, recurring_errors = excluded.recurring_errors, last_studied_at = excluded.last_studied_at, next_review_at = excluded.next_review_at, updated_at = excluded.updated_at;
  end loop;

  insert into public.study_stats (user_id, total_answered, total_correct, sessions_completed, total_time_seconds, updated_at)
  values (p_user_id, v_answered, v_correct_total, 1, v_time, v_completed)
  on conflict (user_id) do update set total_answered = public.study_stats.total_answered + excluded.total_answered,
    total_correct = public.study_stats.total_correct + excluded.total_correct,
    sessions_completed = public.study_stats.sessions_completed + 1,
    total_time_seconds = public.study_stats.total_time_seconds + excluded.total_time_seconds,
    updated_at = excluded.updated_at;
  return (select to_jsonb(t) from public.study_sessions as t where t.id = s.id);
end;
$$;

revoke all on function public.reserve_study_generation(text), public.release_study_generation(text), public.record_study_answer(text, uuid, text, integer), public.toggle_study_mark(text, uuid, text), public.finish_study_session(text, uuid, integer, integer[]) from public, anon, authenticated;
grant execute on function public.reserve_study_generation(text), public.release_study_generation(text), public.record_study_answer(text, uuid, text, integer), public.toggle_study_mark(text, uuid, text), public.finish_study_session(text, uuid, integer, integer[]) to service_role;
