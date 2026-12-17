-- Automatic birthday e-mails: every day at 12:00 (noon) Cannes time the
-- database calls /api/public/birthday-cron, which sends today's birthdays
-- that were not already sent this year (manual sends stay possible).

create or replace function public.system_list_due_birthdays(_secret text)
returns table(id integer, first_name text, last_name text, class_track text, email text)
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare today date := (now() at time zone 'Europe/Paris')::date;
begin
  if _secret is distinct from (select ps.secret from private.payment_secret ps where ps.id = 1) then
    raise exception 'FORBIDDEN';
  end if;
  return query
    select r.id, r.first_name, r.last_name, r.class_track, p.email
      from private.student_roster r
      join public.profiles p on p.id = r.profile_id
     where r.birthdate is not null
       and extract(month from r.birthdate) = extract(month from today)
       and extract(day from r.birthdate) = extract(day from today)
       and coalesce(trim(p.email), '') <> ''
       and r.birthday_email_sent_year is distinct from extract(year from today)::int;
end $$;
revoke all on function public.system_list_due_birthdays(text) from public;
grant execute on function public.system_list_due_birthdays(text) to anon, authenticated;

create or replace function public.system_mark_birthday_email_sent(_roster_id integer, _year integer, _secret text)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if _secret is distinct from (select ps.secret from private.payment_secret ps where ps.id = 1) then
    raise exception 'FORBIDDEN';
  end if;
  update private.student_roster
     set birthday_email_sent_year = _year, birthday_email_sent_at = now()
   where id = _roster_id;
end $$;
revoke all on function public.system_mark_birthday_email_sent(integer, integer, text) from public;
grant execute on function public.system_mark_birthday_email_sent(integer, integer, text) to anon, authenticated;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- pg_cron runs in UTC: 10:00 and 11:00 UTC cover noon in summer and winter,
-- and the endpoint only sends when it is 12h in Cannes. :30 is a retry.
select cron.unschedule(jobid) from cron.job where jobname = 'bde-birthday-emails';
select cron.schedule(
  'bde-birthday-emails',
  '0,30 10,11 * * *',
  $cron$
  select net.http_post(
    url := 'https://project--b49dea92-cb82-4860-85e3-dea80e55687b.lovable.app/api/public/birthday-cron',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select ps.secret from private.payment_secret ps where ps.id = 1)
    ),
    body := '{}'::jsonb
  );
  $cron$
);
