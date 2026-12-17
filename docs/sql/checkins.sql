-- Live check-ins: who entered, when, by whom, with age (minor flag) for the door.
alter table public.tickets add column if not exists check_in_method text;

create or replace function private.ticket_person(_user uuid)
returns jsonb language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object(
    'name', btrim(coalesce(p.first_name,'')||' '||coalesce(p.last_name,'')),
    'class_track', p.class_track,
    'age', coalesce(p.age, r.age),
    'gender', r.gender,
    'adherent', p.adhesion_status)
  from public.profiles p
  left join lateral (select age, gender from private.student_roster r
     where r.profile_id = p.id
        or (r.norm_first_name = public.normalize_student_name(p.first_name)
            and r.norm_last_name = public.normalize_student_name(p.last_name))
     order by (r.profile_id = p.id) desc nulls last
     limit 1) r on true
  where p.id = _user
$$;

create or replace function private.check_in(_tid uuid, _method text)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare tk public.tickets; tier_name text; ev_title text; person jsonb; res text;
begin
  select * into tk from public.tickets where id = _tid;
  if not found then return jsonb_build_object('result','invalid'); end if;
  person := coalesce(private.ticket_person(tk.user_id), '{}'::jsonb);
  select name into tier_name from public.ticket_tiers where id = tk.tier_id;
  select title into ev_title from public.events where id = tk.event_id;
  if tk.status = 'used' then res := 'used';
  elsif tk.status <> 'paid' then res := 'unpaid';
  else
    update public.tickets set status='used', used_at=now(), used_by=auth.uid(), check_in_method=_method
      where id=_tid and status='paid' returning * into tk;
    res := case when found then 'valid' else 'used' end;
  end if;
  return person || jsonb_build_object('result',res,'ticket_id',tk.id,'status',tk.status,'used_at',tk.used_at,
    'tier',tier_name,'event',ev_title,'event_id',tk.event_id);
end $$;

create or replace function public.scan_ticket(_token text)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare parts text[]; ver text; tid uuid; w bigint; now_w bigint := floor(extract(epoch from now()) / 30); sig text;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  parts := string_to_array(btrim(coalesce(_token,'')), '.');
  if array_length(parts,1) = 3 and parts[1] = 'BDE3' then
    begin tid := parts[2]::uuid; exception when others then return jsonb_build_object('result','invalid'); end;
    sig := private.qr_sign_static(tid);
    if sig <> lower(parts[3]) then return jsonb_build_object('result','invalid'); end if;
    return private.check_in(tid, 'qr');
  end if;
  if array_length(parts,1) <> 4 or parts[1] not in ('BDE1','BDE2') then return jsonb_build_object('result','invalid'); end if;
  ver := parts[1];
  begin tid := parts[2]::uuid; w := parts[3]::bigint;
  exception when others then return jsonb_build_object('result','invalid'); end;
  sig := case when ver = 'BDE2' then private.qr_sign_v2(tid, w) else private.qr_sign(tid, w) end;
  if sig <> lower(parts[4]) then return jsonb_build_object('result','invalid'); end if;
  if w < now_w - 2 or w > now_w + 2 then return jsonb_build_object('result','expired','ticket_id',tid); end if;
  return private.check_in(tid, 'qr');
end $$;
revoke all on function public.scan_ticket(text) from public, anon;
grant execute on function public.scan_ticket(text) to authenticated;

create or replace function public.manual_check_in_ticket(_ticket uuid)
returns jsonb language plpgsql security definer set search_path = public, private as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  return private.check_in(_ticket, 'manual');
end $$;

create or replace function public.admin_event_checkins(_event uuid)
returns table(ticket_id uuid, user_id uuid, status text, name text, class_track text, age int, gender text,
  adherent boolean, tier text, price_cents int, paid_at timestamptz, used_at timestamptz, scanned_by text, method text)
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'FORBIDDEN'; end if;
  return query
  select t.id, t.user_id, t.status, pp->>'name', pp->>'class_track', (pp->>'age')::int, pp->>'gender',
    (pp->>'adherent')::boolean, tt.name, tt.price_cents, t.paid_at, t.used_at,
    nullif(btrim(coalesce(s.first_name,'')||' '||coalesce(s.last_name,'')),''), t.check_in_method
  from public.tickets t
  join public.ticket_tiers tt on tt.id = t.tier_id
  cross join lateral (select coalesce(private.ticket_person(t.user_id),'{}'::jsonb) pp) x
  left join public.profiles s on s.id = t.used_by
  where t.event_id = _event and t.status <> 'cancelled'
  order by t.used_at desc nulls last, pp->>'name';
end $$;
revoke all on function public.admin_event_checkins(uuid) from public, anon;
grant execute on function public.admin_event_checkins(uuid) to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='tickets') then
    alter publication supabase_realtime add table public.tickets;
  end if;
end $$;
