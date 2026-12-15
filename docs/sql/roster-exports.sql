-- Supplement the original admin_list_roster() without changing its return type.
begin;
create or replace function public.admin_roster_demographics()
returns table(id int, age int, gender text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.has_role(auth.uid(), 'admin') is not true then
    raise exception 'FORBIDDEN';
  end if;
  return query select r.id, r.age, r.gender from private.student_roster r order by r.id;
end $$;
revoke all on function public.admin_roster_demographics() from public, anon;
grant execute on function public.admin_roster_demographics() to authenticated;

create or replace function public.admin_roster_links()
returns table(roster_id int, profile_id uuid, first_name text, last_name text, class_track text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.has_role(auth.uid(), 'admin') is not true then
    raise exception 'FORBIDDEN';
  end if;
  return query
    select r.id, r.profile_id, r.first_name, r.last_name, r.class_track
    from private.student_roster r
    where r.profile_id is not null
    order by r.id;
end $$;
revoke all on function public.admin_roster_links() from public, anon;
grant execute on function public.admin_roster_links() to authenticated;
commit;
