# Design — After-Class 17 Décembre (« Bal Masqué ») & QR Ticketing System

**Date:** 2026-12-06  
**Scope:** Project (Homepage announcement & countdown, `/evenements` student booking flow, database-enforced Adhérent / Non-adhérent pricing, fuzzy CSV importers with homonym protection, offline-resilient 300-person QR tickets & door scanner).

---

## 1. Intent & Why

The BDE is hosting its end-of-semester **After-Class** on **Thursday, 17 December 2026**, with the theme **« Bal Masqué »**, expecting **~300 students**.

Today:
- There is no separate `/bal-masque` route — the existing `/evenements` page and `/billets` + `/admin/scanner` QR system will power the event.
- The homepage (`/`) and `/evenements` still lead with the completed 21 November *Olympiades 2e Année* tournament, burying evening events at the bottom.
- Pricing differs between **Adhérents BDE** and **Non-adhérents**, and BDE admins will reconcile an **adhérents CSV** and **payments CSVs** (from external payment collection to be wired later) where student names may have case/accent differences, 1-letter typos, or shared first names / shared surnames across distinct students (e.g., `Ethan FERNANDEZ` vs `Jean FERNANDEZ`, `Louise CHARRY` vs `Mahault CHARRY`).
- At the door with ~300 people, QR codes must work reliably for every student even on spotty mobile data, backgrounded mobile browsers, or dead batteries, with zero double-scan confusion.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Effortless student experience:** Any Stanislas student can see the *Bal Masqué* countdown on `/`, open `/evenements` without scrolling past finished Olympiades tables, immediately see their automatically detected tariff (**Adhérent** vs **Non-adhérent**), reserve in one click, and open their QR pass on `/billets`.
2. **Database-enforced tariff eligibility:** `ticket_tiers` enforces `all | adherent | non_adherent` inside `reserve_ticket()` in PostgreSQL using `profiles.adhesion_status`, never relying on UI hiding alone.
3. **Zero-error CSV matching (Adhérents & Payments):** Normalize case/accents/punctuation, tolerate 1-letter typos on `(first_name, last_name)` (including swapped `NOM Prénom` or single full-name columns), auto-select exact unique matches, highlight 1-letter fuzzy matches for confirmation, and **force explicit admin disambiguation whenever homonyms or multiple close candidates exist**.
4. **1-letter tolerance on student onboarding:** Allow unambiguous (`count = 1`) 1-letter fuzzy matching against `private.student_roster` (with optional class check) when students complete `/bienvenue`, so a minor spelling discrepancy doesn't trap a real student in `pending` state.
5. **300-person door-grade QR system:** Eliminate network-per-10s fragility on `/billets` using a per-ticket HMAC TOTP key + server clock offset, prevent accidental double-scans of the same phone on `/admin/scanner`, show live event check-in totals, and include manual name search check-in at the door.

### Non-Goals
- Building an online card checkout / Stripe / HelloAsso webhook integration now (payments will be received externally first and reconciled via CSV / admin panel; online payment hooks come later).
- Creating a separate `/bal-masque` route or adding new entries to `NAV_LINKS`.

### Anti-Goals
- **Promotional / bloated marketing page:** Must preserve the compact, high-utility Foro Agora academic workspace style (`AGENTS.md`).
- **Silent fuzzy guesses on homonyms:** Never auto-mark a ticket paid or flip `adhesion_status` when two students could match a CSV row.
- **Displaying stale/expired QR codes silently:** A student at the door must never see an expired static QR image pretending to be active.

---

## 3. Constraints (`AGENTS.md` & Codebase)

- Keep editable *Bal Masqué* / After-Class presentation metadata (default date, theme label, subtitle, practical steps) in a typed config module outside route components (`src/lib/afterclass.ts` / `src/lib/bde-content.ts`), while live event schedule, capacity, and prices come from Supabase `events` + `ticket_tiers`.
- Single persistent backend: external Supabase project (`pxabjrkyzmtcwbbbvmvo`). Account approval stays in `profiles.status`, admin rights in `user_roles` via `has_role()`, and reservation/scanning rules stay in PostgreSQL `SECURITY DEFINER` RPCs + RLS.
- Shared `SiteHeader` / `SiteFooter` and `BdeLogo` remain unchanged across routes.
- Never rewrite published git history.

---

## 4. Approaches Considered

### Approach A — Database-enforced tiers + fuzzy CSV matcher with homonym guard + TOTP local QR *(Selected)*
- Add `eligibility` (`'all' | 'adherent' | 'non_adherent'`) to `public.ticket_tiers` and enforce it inside `public.reserve_ticket()`.
- Build a shared deterministic name-matching engine (`src/lib/name-matching.ts`) used in `/admin` for both **Adhérents CSV sync** (via an admin-only RPC updating `private.student_roster` + `public.profiles`) and **Payments CSV import** (matching against event tickets/profiles with Exact / Fuzzy-1-letter / Ambiguous-Homonym / Unmatched buckets).
- Upgrade QR generation from 10s network polling (`BDE1`) to per-ticket derived TOTP (`BDE2.<ticket_id>.<win>.<sig>`) computed locally via Web Crypto + pure-JS SHA-256 HMAC fallback using server clock offset, while keeping `BDE1` backward compatibility in `scan_ticket()`.

### Approach B — UI-only tier filtering + exact email/name CSV import *(Rejected)*
- Faster initially, but allows non-adhérents to call `reserve_ticket` on adhérent tiers, fails on 1-letter discrepancies in CSVs, and leaves 300 phones polling Supabase every 10s at the venue entrance.

---

## 5. Detailed Design

### 5.1 Database & Supabase Migration (`supabase/migrations/20261206170000_afterclass_bal_masque_qr.sql` + `docs/sql/ticketing-shop.sql`)

1. **Tier Eligibility (`public.ticket_tiers`):**
   - Add column `eligibility text not null default 'all' check (eligibility in ('all', 'adherent', 'non_adherent'))`.
   - Update `public.reserve_ticket(_tier uuid)`:
     - Fetch caller's `adhesion_status` from `public.profiles where id = auth.uid()`.
     - If `t.eligibility = 'adherent' and not coalesce(p_adherent, false)` → `raise exception 'ADHERENT_ONLY'`.
     - If `t.eligibility = 'non_adherent' and coalesce(p_adherent, false)` → `raise exception 'USE_ADHERENT_TIER'`.

2. **Seed / Upsert the 17 December Event (*Builder call — editable in `/admin`*):**
   - Ensure a published event exists for **Jeudi 17 décembre 2026 à 19h20 (Cannes)** (`2026-12-17T18:20:00Z`) if no December 2026 event exists yet:
     - `title`: `"After-Class #2 — Bal Masqué"`
     - `description`: `"Soirée de fin du premier semestre · Thème : Bal Masqué. Réservation nominative et billet QR obligatoire à l'entrée."`
     - `location`: `"Cannes (lieu communiqué par le BDE)"` (editable in `/admin` → Billetterie)
     - `capacity`: `300`
     - Two initial tiers (editable in `/admin` → Billetterie):
       1. `Tarif Adhérent BDE` (`eligibility = 'adherent'`, `price_cents = 1000` [10,00 € default, editable], `position = 0`)
       2. `Tarif Non-adhérent` (`eligibility = 'non_adherent'`, `price_cents = 1500` [15,00 € default, editable], `position = 1`)

3. **Unambiguous 1-Letter Fuzzy Onboarding (`claim_student_roster_status` & `sync_profile_with_student_roster`):**
   - Enable `fuzzystrmatch` extension (`extensions.levenshtein`).
   - Exact match (`norm_first_name = nf and norm_last_name = nl`, or swapped) always takes priority.
   - If no exact match and `char_length(nf) >= 3 and char_length(nl) >= 3`, search `private.student_roster` where `(levenshtein(r.norm_first_name, nf) <= 1 and levenshtein(r.norm_last_name, nl) <= 1 and levenshtein(r.norm_first_name, nf) + levenshtein(r.norm_last_name, nl) <= 1)` (or swapped, or exact match on same `class_track` with `<= 1` edit on each name part).
   - **Strict uniqueness guard:** Only auto-match if `count(*) = 1`. If `0` or `>= 2` rows match, do **not** auto-match (leave for admin review).

4. **Admin Adhérents Roster Management RPCs (Admin-only via `public.has_role(auth.uid(), 'admin')`):**
   - `public.admin_list_roster()`: returns `id, class_track, first_name, last_name, norm_first_name, norm_last_name, adhesion_status` from `private.student_roster` so the admin CSV preview can match against all 347 official students + registered `profiles` and detect homonyms across the entire school, not only already-registered accounts.
   - `public.admin_apply_adherents(_roster_ids int[], _profile_ids uuid[], _mode text default 'add')`:
     - When `_mode = 'replace'`, resets `adhesion_status = false` before setting matched roster & profile rows to `true` (preserving BDE bureau members if configured); when `_mode = 'add'` (default), sets matched rows to `adhesion_status = true` and syncs any linked `public.profiles` rows immediately.

5. **Bulletproof QR Tokens (`BDE2` TOTP + Door Manual Check-in):**
   - `private.qr_ticket_key(_ticket uuid)`: returns `encode(extensions.hmac('BDE2-KEY:' || _ticket::text, (select secret from private.qr_secret where id = 1), 'sha256'), 'hex')`.
   - `private.qr_sign_v2(_ticket uuid, _win bigint)`: returns `substr(encode(extensions.hmac(_win::text, private.qr_ticket_key(_ticket), 'sha256'), 'hex'), 1, 32)`.
   - `public.ticket_qr_bundle(_ticket uuid)`: verifies `user_id = auth.uid() and status = 'paid'`, returns `jsonb_build_object('ticket_id', _ticket, 'key', private.qr_ticket_key(_ticket), 'server_epoch', extract(epoch from now())::bigint)`.
   - Update `public.scan_ticket(_token text)`:
     - Accept both `BDE2.<uuid>.<win>.<sig>` (verified with `private.qr_sign_v2`, window `now_w - 2 .. now_w + 2` = ±60s tolerance) and legacy `BDE1.<uuid>.<win>.<sig>`.
     - Return `ticket_id`, `result`, `name`, `class_track`, `tier`, `event`, `event_id`, `used_at`.
   - Add `public.manual_check_in_ticket(_ticket uuid)` (admin-only): atomically marks a `paid` ticket as `used` (`used_at = now(), used_by = auth.uid()`) for students whose phone died at the entrance, returning the same payload shape as `scan_ticket`.

---

### 5.2 Shared Fuzzy Name & Homonym Matching Engine (`src/lib/name-matching.ts`)

Used for both **Adhérents CSV** and **Payments CSV** imports in `/admin`:

1. **Flexible CSV/XLSX Column Detection:**
   - Supports `.csv`, `.xlsx`, `.xls` (UTF-8 / Latin-1 / semicolon `;` or comma `,` delimiters common in French Excel exports).
   - Auto-detects columns:
     - `email` (`email`, `e-mail`, `mail`, `courriel`)
     - Separate `first_name` (`prénom`, `prenom`, `first name`, `firstname`) + `last_name` (`nom`, `nom de famille`, `last name`, `lastname`)
     - Combined `full_name` (`nom complet`, `participant`, `élève`, `etudiant`, `acheteur`, `payeur`, or single `nom` column when no `prénom` column exists)
     - Optional `class_track` (`classe`, `filière`, `filiere`) and `amount` (`montant`, `prix`, `tarif`).

2. **Normalization & Distance Rules:**
   - `normToken(s)`: NFD decompose, strip diacritics, lowercase, strip non-`[a-z]`. Also keep hyphen/space token splits (`["lily", "rose"]`, `["ben", "chekroun"]`).
   - Bounded Damerau-Levenshtein distance (transpositions like `ie` ↔ `ei` count as 1 edit).
   - Candidate scoring against target pool (`profiles` with tickets for Payments CSV; `student_roster + profiles` for Adhérents CSV):
     - **Priority 1 — Exact Email Match:** Unique match on normalized email → `confidence: "exact"`.
     - **Priority 2 — Exact Normalized Name Match:** `(fn == r.fn && ln == r.ln)` or swapped `(fn == r.ln && ln == r.fn)`:
       - If 1 candidate → `confidence: "exact"`.
       - If >1 candidates → `confidence: "ambiguous"`.
     - **Priority 3 — Fuzzy 1-Letter / Compound First-Name Match:**
       - Both first name and last name must be present (`len >= 2`), with `dist(fn) <= 1` and `dist(ln) <= 1` (tested in normal and swapped order), OR compound first-name match (`"lily"` ↔ `"lilyrose"`) with `dist(ln) == 0`.
       - **Homonym & Sibling Guard:** Because students like `Ethan FERNANDEZ` and `Jean FERNANDEZ` share a surname, a match on surname alone (`dist(ln) == 0` while `dist(fn) > 1`) is **never** accepted as fuzzy; if only a single token or ambiguous match hits multiple candidates (or if ≥2 candidates fall within `dist(fn) <= 1 && dist(ln) <= 1`), the row is marked `confidence: "ambiguous"` with all close candidates listed.
       - If strictly 1 candidate matches and no runner-up is within `totalDist <= 2` → `confidence: "fuzzy"` (shown in review panel with diff badge, e.g. `CSV: "Clémence Bétron" / "Clemence Betrn" → Clémence BETRON · ECG1`).
     - **Priority 4 — Partial / Surname-only / Shared-name Collision:**
       - If a row matches 1+ people on surname only or first-name only, or ≥2 candidates tie → `confidence: "ambiguous"` (unchecked by default; admin selects the exact student from a dropdown showing `Prénom NOM · Classe · Email · Tarif`).
     - **Priority 5 — Unmatched:** `confidence: "unmatched"` (clearly listed so the admin knows this row did not match any reservation/student).

3. **Payment Amount Sanity Warning:**
   - If the Payments CSV has an amount column and a student reserved an Adhérent ticket (e.g. 10 €) or Non-adhérent ticket (e.g. 15 €) that differs from the CSV paid amount, flag a visible warning badge on that preview row before applying.

---

### 5.3 Homepage Announcement & Countdown (`src/routes/index.tsx` + `src/lib/afterclass.ts`)

- Promote **After-Class #2 — Bal Masqué** (`Jeudi 17 décembre`) to the top hero of `/`:
  - Kicker badge: `Jeudi 17 décembre · Soirée BDE`
  - Heading: `After-Class — Bal Masqué`
  - Live countdown widget (`Jours`, `Heures`, `Min`, `Sec` in `tabular-nums`, SSR-safe client hydration so there is no hydration mismatch; switches to `"Ce soir · Billetterie & QR actifs"` once `now >= starts_at`). Reads `starts_at` from the live published December event in Supabase if loaded, falling back to `2026-12-17T20:00:00+01:00`.
  - Primary CTA: **« Prendre ma place »** → `/evenements` (or **« Voir mon billet QR »** → `/billets` when the signed-in student already holds a ticket), plus `.ics` calendar download for 17 December.
- Keep the completed *Olympiades 2e Année* final standings accessible in a compact recap block lower on the page and update `AgendaSection` so `17 déc. · After-Class #2 — Bal Masqué` is `active: true` (`Billetterie ouverte`) and `21 nov. · Olympiades 2e Année` shows `Terminé · Résultats`.

---

### 5.4 Student Booking UX on `/evenements` (`src/routes/evenements.tsx`)

- **Order of sections:** Move **Soirées et sorties** (After-Class — *Bal Masqué*) **above** `<OlympiadesHub />` (which stays below under a clear « Résultats · Olympiades 2e Année » divider).
- **Zero-confusion Student Card for After-Class:**
  - Displays theme badge (`Thème : Bal Masqué`), date/time, venue, remaining spots, and a compact 3-step strip (`1. Réserve ta place · 2. Paiement validé par le BDE · 3. QR actif dans Mes billets`).
  - **Logged-out student:** Single clear CTA `Se connecter / Créer mon compte` (`/connexion?redirect=/evenements`), updating `/connexion` and `/bienvenue` to honor a safe internal `redirect` search param (falling back to `/evenements` or `/votes`) instead of always redirecting to `/votes`.
  - **Pending account (`access !== "approved"`):** Clear link to `/bienvenue` if not onboarded yet, or status message explaining validation.
  - **Approved student without ticket:**
    - Displays a clear status pill: `Tarif détecté automatiquement : Adhérent BDE` or `Tarif Non-adhérent`.
    - The student's eligible tier has the primary **« Réserver ma place »** button.
    - Non-eligible tiers are visibly muted with a plain explanation (`Réservé aux adhérents BDE` or `Tu bénéficies du tarif adhérent`) and disabled button.
  - **Student who already reserved / paid:**
    - Prominent status card right inside `/evenements`:
      - If `reserved`: *"Place réservée (paiement en attente). Dès réception de ton paiement, ton QR code s'activera automatiquement."* + `Voir ma réservation` (`/billets`).
      - If `paid`: *"Billet confirmé et payé !"* + primary button **« Ouvrir mon QR code »** (`/billets`).

---

### 5.5 Bulletproof Student QR Page (`/billets`) & Door Scanner (`/admin/scanner`)

1. **`/billets` (`src/routes/billets.tsx`):**
   - Calls `ticket_qr_bundle` once when opened (and refreshes bundle every 5 minutes when online), caching `{ key, clockOffsetMs }` in `localStorage` per `ticket_id`.
   - Computes the 30-second HMAC token (`BDE2.<ticket_id>.<win>.<sig>`) **locally** every second, re-rendering the QR image immediately whenever `win` rolls over OR when `visibilitychange` / `focus` fires (solving the iOS Safari background freeze!).
   - Visual live progress bar (`Nouveau code dans Xs`) + high-contrast white quiet zone around the QR (even if dark mode is ever toggled) + student's name, class, and tariff printed clearly underneath the QR so door staff can visually cross-check.
   - Falls back smoothly to `ticket_qr_token` (`BDE1`) if `ticket_qr_bundle` isn't deployed yet.

2. **`/admin/scanner` (`src/routes/admin_.scanner.tsx`):**
   - **Anti-double-scan lock:** Track `lastTicketId` + timestamp; ignore repeated reads of the *same* `ticket_id` for 8 seconds, while unlocking for a *different* `ticket_id` after just **700 ms** (~80+ students/minute throughput).
   - **Rich feedback:** High-contrast full-card color + Web Audio API tone (bright major chord for `valid`, low double buzz for `used`/`unpaid`/`invalid`) + haptic vibration + clear display of `Prénom NOM`, `Classe`, `Tarif (Adhérent / Non-adhérent)`, and scan timestamp.
   - **Live counter & Event selector:** Shows `Entrés : X / Y billets payés` in real time.
   - **Manual Door Check-in Fallback:** Search input (`Rechercher un élève par nom…`) listing paid/reserved tickets for the event so an admin can verify ID and tap **« Valider l'entrée »** (`manual_check_in_ticket`) if a student's screen is broken or battery is dead, or see immediately if they haven't paid yet.

3. **`/admin` → Billetterie (`src/components/bde/admin/TicketingAdmin.tsx`):**
   - Add **Eligibility selector** (`Tous`, `Adhérents BDE uniquement`, `Non-adhérents uniquement`) when creating/editing a `ticket_tier`, plus ability to edit event details (date/time, venue, capacity, title, description) and tier prices without deleting the event!
   - Add **« Importer la liste des adhérents (.csv / .xlsx) »** panel with preview (Exact / Fuzzy 1-letter / Ambiguous homonym dropdown / Unmatched) and `Ajouter aux adhérents` vs `Remplacer la liste` mode.
   - Upgrade **« Importer les paiements (.csv / .xlsx) »** panel to use the same 4-bucket review UI (Exact pre-checked, Fuzzy pre-checked or 1-click toggle with visible name comparison, Ambiguous homonyms requiring explicit dropdown choice, Unmatched listed clearly, plus amount-mismatch badge).

---

## 6. What's Left to the Builder

- Exact visual spacing, countdown typography, and subtle *Bal Masqué* accent badge styling within the existing Foro Agora design tokens (`src/styles.css`).
- Unit test suite covering `name-matching.ts` (case/accents, swapped first/last names, 1-letter typos, `Ethan` vs `Jean FERNANDEZ` and `Louise` vs `Mahault CHARRY` homonym guards, single-column full names) and `BDE2` HMAC token generation/verification parity with PostgreSQL.
- Applying the migration to the connected Supabase project (or verifying live RPC availability) and leaving the Vite dev server running at the end of implementation.
