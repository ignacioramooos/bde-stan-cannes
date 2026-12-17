<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep editable BDE content in typed collections outside the route component so future persistent services can replace sample data without redesigning the page.
- Model the BDE interface on Foro Agora's compact academic workspace rather than a promotional landing page, so information stays immediately useful.
- Render supplied logo variants through a shared BdeLogo component backed by asset pointers so branding stays consistent across pages.
- Use the connected external Supabase project as the single persistent backend; account approval lives in profiles.status, admin rights live in user_roles and are checked via has_role(), and voting/posting enforcement remains in RLS rather than the UI.
- Every page renders the shared SiteHeader/SiteFooter (via ModuleShell or directly on the home page); add new nav entries only in NAV_LINKS so menus stay identical everywhere.
- Public statistics come only from the `public_stats()` security-definer SQL function (docs/sql/stats.sql), which returns aggregates and suppresses groups under 5; never query personal rows for the public /stats page.
- Pull de promo orders save to form_submissions first, then mirror to the Google Sheet via appendPullToSheet (src/lib/pull-promo.functions.ts); the DB stays the source of truth so a Sheets outage never loses an order.
- Olympiades 2A are over: final results live in src/lib/olympiades-results.ts (copied from the BDE score sheet), and the old Olympiades form links show a closed message.
- The student roster (class, adhesion, age, gender) syncs from the "BDE 26-27" Google Sheet via syncRosterFromSheet → admin_sync_roster (docs/sql/roster-sync.sql); the Sheet is the source of truth and Bureau members are forced adherent in SQL.
- Check-ins go through private.check_in (docs/sql/checkins.sql) so QR and manual entry record the same fields; admin lists read them via admin_event_checkins() and update with realtime on tickets.
- Paid tickets: reserve_ticket holds the seat 30 min as `reserved`, then HelloAsso checkout (src/lib/helloasso.functions.ts); status becomes `paid` only after the server verifies the checkout with HelloAsso and calls ticket_mark_paid (shared TICKET_PAYMENT_SECRET, docs/sql/helloasso-payments.sql). Prices come from ticket_tiers, never the client.
- Account↔roster matching is fuzzy and lives in SQL (docs/sql/roster-match.sql: best_roster_match, claim_student_roster_status(first,last,class)); each roster row links to one profile via student_roster.profile_id. Why: names differ between Sheet and accounts, and approval must be automatic and server-enforced.
- /bal-masque (pinned to After-Class #2 — Bal Masqué) and /afterclass are the shareable one-link purchase routes (inline sign-up/sign-in → pay on the same page, exempted in OnboardingGate); keep them free of extra turns or redirects. Why: most buyers arrive signed out from a shared link or flyer QR code.

- Sign-up always approves (docs/sql/auto-approve.sql); unmatched names call autoSyncRoster (src/lib/roster-auto.functions.ts → system_sync_roster, secret-gated) to pull the Sheet and link. Why: private circle, buyers must purchase instantly without admin clicks.
- Non-Stan guests come from the Sheet's "Non-Stan" tab (parseExternesTab, docs/sql/roster-externes.sql): class_track 'EXT' (shown via classLabel as "Non-Stan"), always non-adherent, last name may be blank and matches on exact first name. Why: invited outsiders must buy instantly at the non-adherent price without a class.
- Google Wallet passes only (src/lib/wallet.server.ts, /api/wallet/google/$token) carry the same public QR token as /billet/$token and the button stays hidden until the issuer and service-account credentials exist; no Apple Wallet support. Why: the door scanner must accept Wallet, email and site QRs identically.
- The guests tab is "Non-Stan" (EXTERNES_TAB); hyphenated tab names must be quoted and URL-encoded in A1 ranges. Why: an unquoted or renamed tab makes Google reject the whole roster batch.
- Scheduled work runs from pg_cron + pg_net in the Supabase project calling a secret-checked route under /api/public/ (birthday e-mails: docs/sql/birthday-auto.sql → /api/public/birthday-cron, x-cron-secret = TICKET_PAYMENT_SECRET). Why: the Worker has no scheduler, and the route decides the Cannes-time hour so DST never shifts the send.
- Refusing Non-Stan at the door is per event (events.refuse_non_stan, docs/sql/non-stan-door.sql): private.check_in returns result 'invalid' + blocked 'non_stan' and never marks the ticket used. Why: older scanner builds still show red, and the ticket stays paid for the refund.
