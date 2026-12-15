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
commit;
