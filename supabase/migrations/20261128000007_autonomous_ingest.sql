create table if not exists public.ingest_control (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  phase text not null default 'running' check (phase in ('running', 'awaiting_review', 'paused')),
  max_papers_per_cycle integer not null default 10 check (max_papers_per_cycle between 1 and 20),
  completed_in_cycle integer not null default 0,
  lease_until timestamptz,
  last_run_at timestamptz,
  last_error text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.ingest_control (id) values (true) on conflict (id) do nothing;

create table if not exists public.ingest_jobs (
  id text primary key references public.source_candidates(id),
  paper_id text references public.catalog_papers(id),
  title text not null default '',
  url text not null,
  status text not null default 'extracting' check (status in ('extracting', 'ready', 'quota', 'skipped', 'failed', 'rejected')),
  chunks jsonb not null default '[]'::jsonb,
  next_chunk integer not null default 0,
  question_count integer not null default 0,
  provider text not null default '',
  issue text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ingest_jobs_status_created on public.ingest_jobs (status, created_at);

alter table public.ingest_control enable row level security;
alter table public.ingest_jobs enable row level security;
revoke all on public.ingest_control, public.ingest_jobs from public, anon, authenticated;
grant select, insert, update, delete on public.ingest_control, public.ingest_jobs to service_role;

select cron.schedule(
  'concurseiro-autonomous-ingest',
  '*/15 * * * *',
  $cron$
    select net.http_post(
      url := 'https://vgykwicsfguwlxztmiqp.supabase.co/functions/v1/ingest?mode=cron',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'X-Discovery-Cron-Key', (select decrypted_secret from vault.decrypted_secrets where name = 'concurseiro_discovery_cron_key')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  $cron$
);
