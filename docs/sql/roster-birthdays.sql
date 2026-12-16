-- Adds birthdate storage and birthday email tracking to private.student_roster.
-- Ages continue to come strictly from the Sheet's Âge column; birthdates come strictly from Date de naissance.

alter table private.student_roster
  add column if not exists birthdate date,
  add column if not exists birthday_email_sent_year int,
  add column if not exists birthday_email_sent_at timestamptz;

create or replace function private.apply_roster_rows(_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare up int := 0; adh int; prof int;
begin
  insert into private.student_roster (
    class_track, last_name, first_name, norm_last_name, norm_first_name,
    adhesion_status, gender, age, birthdate
  )
  select r->>'class',
         coalesce(r->>'last', ''),
         r->>'first',
         public.normalize_student_name(coalesce(r->>'last', '')),
         public.normalize_student_name(r->>'first'),
         case when r->>'class' = 'EXT' then false else coalesce((r->>'adherent')::boolean, false) end,
         case when r->>'class' = 'EXT' then coalesce(r->>'gender', '') else coalesce(nullif(r->>'gender', ''), 'M') end,
         nullif(r->>'age', '')::int,
         case
           when coalesce(r->>'birthdate', '') ~ '^\d{4}-\d{2}-\d{2}$' then (r->>'birthdate')::date
           else null
         end
    from jsonb_array_elements(_rows) r
   where public.normalize_student_name(r->>'first') <> ''
     and (r->>'class' = 'EXT' or public.normalize_student_name(r->>'last') <> '')
  on conflict (norm_first_name, norm_last_name) do update
    set class_track = excluded.class_track,
        last_name = excluded.last_name,
        first_name = excluded.first_name,
        adhesion_status = excluded.adhesion_status,
        gender = excluded.gender,
        age = excluded.age,
        birthdate = excluded.birthdate;
  get diagnostics up = row_count;

  update private.student_roster r set adhesion_status = true
   where r.class_track <> 'EXT'
     and (private.is_protected_adherent(r.norm_first_name, r.norm_last_name)
       or exists (
         select 1 from public.user_roles ur
         where ur.user_id = r.profile_id and ur.role = 'admin'
       ));

  update public.profiles p
     set adhesion_status = r.adhesion_status or public.has_role(p.id, 'admin'),
         class_track = r.class_track,
         age = coalesce(r.age, p.age),
         status = case when p.status = 'pending' then 'approved' else p.status end
    from private.student_roster r
   where r.profile_id = p.id
      or (r.profile_id is null and r.norm_last_name <> '' and (
        (public.normalize_student_name(p.first_name) = r.norm_first_name and public.normalize_student_name(p.last_name) = r.norm_last_name)
        or (public.normalize_student_name(p.first_name) = r.norm_last_name and public.normalize_student_name(p.last_name) = r.norm_first_name)
      ));
  get diagnostics prof = row_count;
  select count(*) into adh from private.student_roster where adhesion_status;
  return jsonb_build_object(
    'rows', up,
    'adherents', adh,
    'total', (select count(*) from private.student_roster),
    'profiles_matched', prof
  );
end $$;
revoke all on function private.apply_roster_rows(jsonb) from public, anon, authenticated;

create or replace function public.admin_list_birthdays()
returns table(
  id integer,
  first_name text,
  last_name text,
  class_track text,
  age integer,
  birthdate text,
  email text,
  birthday_email_sent_year integer,
  birthday_email_sent_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, private
as $$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'FORBIDDEN';
  end if;

  return query
    select
      r.id,
      r.first_name,
      r.last_name,
      r.class_track,
      r.age,
      to_char(r.birthdate, 'YYYY-MM-DD') as birthdate,
      p.email,
      r.birthday_email_sent_year,
      r.birthday_email_sent_at
    from private.student_roster r
    left join public.profiles p on p.id = r.profile_id
    order by r.birthdate is null, extract(month from r.birthdate), extract(day from r.birthdate), r.last_name, r.first_name;
end $$;
revoke all on function public.admin_list_birthdays() from public, anon;
grant execute on function public.admin_list_birthdays() to authenticated;

create or replace function public.admin_mark_birthday_email_sent(_roster_id integer, _year integer)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'FORBIDDEN';
  end if;

  update private.student_roster
     set birthday_email_sent_year = _year,
         birthday_email_sent_at = now()
   where id = _roster_id;
end $$;
revoke all on function public.admin_mark_birthday_email_sent(integer, integer) from public, anon;
grant execute on function public.admin_mark_birthday_email_sent(integer, integer) to authenticated;
