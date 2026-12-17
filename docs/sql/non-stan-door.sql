-- Door rule: an event can refuse Non-Stan guests (class_track 'EXT').
-- Their QR then scans red and the ticket is NOT marked used (it stays paid, for refunds).
-- The result stays 'invalid' so older scanner builds still show red; `blocked` tells the UI why.
alter table public.events add column if not exists refuse_non_stan boolean not null default false;

create or replace function private.check_in(_tid uuid, _method text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'private'
as $function$
declare tk public.tickets; tier_name text; ev_title text; ev_refuse boolean; person jsonb; res text;
begin
  select * into tk from public.tickets where id = _tid;
  if not found then return jsonb_build_object('result','invalid'); end if;
  person := coalesce(private.ticket_person_for_ticket(tk), '{}'::jsonb);
  select name into tier_name from public.ticket_tiers where id = tk.tier_id;
  select title, refuse_non_stan into ev_title, ev_refuse from public.events where id = tk.event_id;
  if coalesce(ev_refuse, false) and person->>'class_track' = 'EXT' then
    return person || jsonb_build_object('result','invalid','blocked','non_stan','ticket_id',tk.id,
      'status',tk.status,'used_at',tk.used_at,'tier',tier_name,'event',ev_title,'event_id',tk.event_id);
  end if;
  if tk.status = 'used' then res := 'used';
  elsif tk.status <> 'paid' then res := 'unpaid';
  else
    update public.tickets set status='used', used_at=now(), used_by=auth.uid(), check_in_method=_method
      where id=_tid and status='paid' returning * into tk;
    res := case when found then 'valid' else 'used' end;
  end if;
  return person || jsonb_build_object('result',res,'ticket_id',tk.id,'status',tk.status,'used_at',tk.used_at,
    'tier',tier_name,'event',ev_title,'event_id',tk.event_id);
end $function$;
