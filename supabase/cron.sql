-- Schedule the reminder sender. Run once in Supabase SQL Editor.
-- Requires the pg_cron and pg_net extensions (enable in Dashboard → Database → Extensions).

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Project ref is already filled in (dhxqiifkmyxdnqbprucz). Before running, replace
-- <SERVICE-ROLE-KEY> below with your CURRENT service-role key — do NOT commit it.
-- Runs every minute; the function itself decides whose reminder matches "now".
select cron.schedule(
  'psc-send-reminders',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://dhxqiifkmyxdnqbprucz.functions.supabase.co/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <SERVICE-ROLE-KEY>'
    ),
    body := '{}'::jsonb
  );
  $$
);

-- To remove later:  select cron.unschedule('psc-send-reminders');
