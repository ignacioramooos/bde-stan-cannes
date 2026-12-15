-- File de validation des fiches, après docs/supabase-auth-setup.sql.
-- Vérifier en préproduction avant application au projet Supabase du BDE.
begin;

alter table public.resources enable row level security;
grant insert on public.resources to authenticated;
drop policy if exists "approved share resource" on public.resources;
drop policy if exists "BDE publishes resources" on public.resources;
create policy "BDE publishes resources" on public.resources for insert to authenticated
  with check (public.has_role(auth.uid(), 'admin'));
-- Une autre règle permissive ne doit pas court-circuiter la validation.
drop policy if exists "resource publication requires admin" on public.resources;
create policy "resource publication requires admin" on public.resources as restrictive
  for insert to anon, authenticated
  with check (public.has_role(auth.uid(), 'admin'));

alter table public.form_submissions enable row level security;
-- Conserve les formulaires publics existants. Seules les propositions de
-- fiches nécessitent un compte approuvé et l'identifiant de la session.
drop policy if exists "student proposes resource" on public.form_submissions;
create policy "student proposes resource" on public.form_submissions as restrictive
  for insert to anon, authenticated
  with check (
    form_id <> 'proposition-ressource'
    or (auth.uid() is not null and user_id is not null
        and user_id = auth.uid() and public.is_approved(auth.uid()))
  );

grant delete on public.form_submissions to authenticated;
drop policy if exists "BDE removes resource proposals" on public.form_submissions;
create policy "BDE removes resource proposals" on public.form_submissions for delete to authenticated
  using (form_id = 'proposition-ressource' and public.has_role(auth.uid(), 'admin'));

commit;
