-- Run the admin-controlled source search once per day at 08:00 São Paulo (11:00 UTC).
-- The header secret is stored in Vault separately and never committed to Git.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'concurseiro-daily-discovery',
  '0 11 * * *',
  $cron$
    select net.http_post(
      url := 'https://vgykwicsfguwlxztmiqp.supabase.co/functions/v1/discovery?mode=cron',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'X-Discovery-Cron-Key', (select decrypted_secret from vault.decrypted_secrets where name = 'concurseiro_discovery_cron_key')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    );
  $cron$
);
