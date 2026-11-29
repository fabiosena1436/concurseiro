-- Catalog and bank attempts live beside study data on Supabase Free.
-- All access is mediated by the catalog Edge Function after Firebase JWT verification.
create table if not exists public.catalog_papers (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,100}$'),
  data jsonb not null,
  status text not null check (status in ('draft', 'published')),
  identity_key text not null unique,
  filter_keys text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists catalog_papers_filters on public.catalog_papers using gin (filter_keys);
create index if not exists catalog_papers_status_recent on public.catalog_papers (status, created_at desc, id desc);

create table if not exists public.catalog_questions (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,100}$'),
  paper_id text not null references public.catalog_papers(id) on delete restrict,
  data jsonb not null,
  status text not null check (status in ('draft', 'published', 'archived')),
  identity_key text not null,
  filter_keys text[] not null default '{}',
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists catalog_questions_published_identity on public.catalog_questions (identity_key) where status = 'published';
create index if not exists catalog_questions_filters on public.catalog_questions using gin (filter_keys);
create index if not exists catalog_questions_paper on public.catalog_questions (paper_id);
create index if not exists catalog_questions_status_recent on public.catalog_questions (status, created_at desc, id desc);

create table if not exists public.catalog_revisions (
  question_id text not null,
  version integer not null,
  data jsonb not null,
  saved_at timestamptz not null default now(),
  primary key (question_id, version)
);

create table if not exists public.catalog_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  data jsonb not null,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists catalog_attempts_user_recent on public.catalog_attempts (user_id, created_at desc, id desc);

create table if not exists public.catalog_import_jobs (
  id text primary key check (id ~ '^[a-f0-9]{64}$'),
  paper_id text not null references public.catalog_papers(id) on delete restrict,
  question_ids text[] not null,
  created_at timestamptz not null default now()
);
create table if not exists public.catalog_taxonomy (
  id boolean primary key default true check (id),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.catalog_taxonomy (id) values (true) on conflict (id) do nothing;
create table if not exists public.catalog_hint_usage (
  user_id text not null,
  day date not null,
  count integer not null default 0 check (count between 0 and 20),
  primary key (user_id, day)
);

-- Storage bucket is private. Only the service role creates signed upload/download URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalog-pdfs', 'catalog-pdfs', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;

alter table public.catalog_papers enable row level security;
alter table public.catalog_questions enable row level security;
alter table public.catalog_revisions enable row level security;
alter table public.catalog_attempts enable row level security;
alter table public.catalog_import_jobs enable row level security;
alter table public.catalog_taxonomy enable row level security;
alter table public.catalog_hint_usage enable row level security;
revoke all on public.catalog_papers, public.catalog_questions, public.catalog_revisions, public.catalog_attempts, public.catalog_import_jobs, public.catalog_taxonomy, public.catalog_hint_usage from public, anon, authenticated;
grant select, insert, update, delete on public.catalog_papers, public.catalog_questions, public.catalog_revisions, public.catalog_attempts, public.catalog_import_jobs, public.catalog_taxonomy, public.catalog_hint_usage to service_role;

create or replace function public.reserve_catalog_hint(p_user_id text, p_day date)
returns boolean language plpgsql security definer set search_path = '' as $$
declare reserved integer;
begin
  insert into public.catalog_hint_usage (user_id, day, count) values (p_user_id, p_day, 1)
  on conflict (user_id, day) do update set count = public.catalog_hint_usage.count + 1
  where public.catalog_hint_usage.count < 20 returning count into reserved;
  return reserved is not null;
end;
$$;
create or replace function public.release_catalog_hint(p_user_id text, p_day date)
returns void language sql security definer set search_path = '' as $$
  update public.catalog_hint_usage set count = greatest(0, count - 1) where user_id = p_user_id and day = p_day;
$$;
revoke all on function public.reserve_catalog_hint(text, date), public.release_catalog_hint(text, date) from public, anon, authenticated;
grant execute on function public.reserve_catalog_hint(text, date), public.release_catalog_hint(text, date) to service_role;

create or replace function public.save_catalog_attempt(p_user_id text, p_id uuid, p_answers jsonb, p_finish boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.catalog_attempts%rowtype;
  q jsonb;
  v_answers jsonb := '{}'::jsonb;
  v_correct integer := 0;
  v_score numeric(5,2);
  v_data jsonb;
begin
  if jsonb_typeof(p_answers) <> 'object' then raise exception 'Respostas inválidas.'; end if;
  select * into a from public.catalog_attempts where id = p_id and user_id = p_user_id for update;
  if not found then raise exception 'Treino não encontrado.'; end if;
  if a.status = 'completed' then
    if p_finish then return jsonb_build_object('score', (a.data->>'score')::numeric); end if;
    raise exception 'Treino já concluído.';
  end if;
  for q in select value from jsonb_array_elements(a.data->'snapshot') loop
    if p_answers ? (q->>'id') and jsonb_typeof(p_answers->(q->>'id')) = 'number'
       and (p_answers->>(q->>'id')) ~ '^[0-9]+$'
       and (p_answers->>(q->>'id'))::integer < jsonb_array_length(q->'options') then
      v_answers := v_answers || jsonb_build_object(q->>'id', (p_answers->>(q->>'id'))::integer);
      if (p_answers->>(q->>'id'))::integer = (q->>'correctAnswer')::integer then v_correct := v_correct + 1; end if;
    end if;
  end loop;
  v_data := jsonb_set(a.data, '{answers}', v_answers);
  if p_finish then
    v_score := round(v_correct::numeric / jsonb_array_length(a.data->'snapshot') * 100, 2);
    v_data := v_data || jsonb_build_object('score', v_score, 'timeTaken', greatest(0, floor(extract(epoch from now() - a.created_at))::integer), 'completedAt', now());
    update public.catalog_attempts set data = v_data, status = 'completed', completed_at = now() where id = p_id;
    return jsonb_build_object('score', v_score);
  end if;
  update public.catalog_attempts set data = v_data where id = p_id;
  return jsonb_build_object('saved', true);
end;
$$;
revoke all on function public.save_catalog_attempt(text, uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.save_catalog_attempt(text, uuid, jsonb, boolean) to service_role;
