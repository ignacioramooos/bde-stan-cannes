import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { appendExterneToSheet, readRosterSheet } from "./roster-sheet.server";

const AUTO_SYNC_TTL_MS = 30 * 1000; // 30 seconds between automatic Sheet pulls
const ADMIN_STALE_TTL_MS = 60 * 1000; // 1 minute for background admin refresh
const FORCE_MIN_INTERVAL_MS = 5 * 1000; // 5-second burst guard on forced syncs

let lastSheetSyncAt = 0;
let inFlightSync: Promise<SheetSyncOutcome> | null = null;

type SheetSyncOutcome =
  | {
      ok: true;
      read: number;
      total: number;
      adherents: number;
      profilesMatched: number;
      relinked: number;
      skipped?: boolean;
    }
  | { ok: false; error: string };

const supabaseUrl = () =>
  (process.env["VITE_SUPABASE_URL"] as string | undefined) ??
  (import.meta.env["VITE_SUPABASE_URL"] as string | undefined) ??
  "https://pxabjrkyzmtcwbbbvmvo.supabase.co";

const supabaseAnonKey = () =>
  (process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined) ??
  (import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined) ??
  (import.meta.env["VITE_SUPABASE_ANON_KEY"] as string | undefined) ??
  "sb_publishable_1QWe1HbCD4M3fiWnpEqQLw_t8B5nERq";

/**
 * Pulls the latest Google Sheet into private.student_roster using the shared server secret,
 * deduplicating concurrent calls and honoring a TTL (or short 5s burst guard when force=true).
 */
async function syncSheetWithServerSecret(
  opts: { force?: boolean; ttlMs?: number } = {},
): Promise<SheetSyncOutcome> {
  const minWait = opts.force ? FORCE_MIN_INTERVAL_MS : (opts.ttlMs ?? AUTO_SYNC_TTL_MS);
  if (Date.now() - lastSheetSyncAt < minWait) {
    return {
      ok: true,
      read: 0,
      total: 0,
      adherents: 0,
      profilesMatched: 0,
      relinked: 0,
      skipped: true,
    };
  }
  if (inFlightSync) return inFlightSync;

  inFlightSync = (async (): Promise<SheetSyncOutcome> => {
    const secret = process.env["TICKET_PAYMENT_SECRET"]?.trim();
    if (!secret) return { ok: false, error: "Secret serveur non configuré" };
    const fetched = await readRosterSheet();
    if ("error" in fetched) return { ok: false, error: fetched.error };

    const db = createClient(supabaseUrl(), supabaseAnonKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: result, error } = await db.rpc("server_sync_roster", {
      _rows: fetched.rows,
      _secret: secret,
    } as never);
    if (error) return { ok: false, error: error.message };
    lastSheetSyncAt = Date.now();
    const r = result as {
      total: number;
      adherents: number;
      profiles_matched: number;
      relinked?: number;
    };
    return {
      ok: true,
      read: fetched.rows.length,
      total: r.total,
      adherents: r.adherents,
      profilesMatched: r.profiles_matched,
      relinked: r.relinked ?? 0,
    };
  })().finally(() => {
    inFlightSync = null;
  });

  return inFlightSync;
}

/** Admin-only: reads every class tab + Non-Stan of the BDE Sheet and applies it to the roster + matching profiles. */
export const syncRosterFromSheet = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ accessToken: z.string().min(10), onlyIfStale: z.boolean().optional() }).parse(d),
  )
  .handler(async ({ data }) => {
    if (data.onlyIfStale && Date.now() - lastSheetSyncAt < ADMIN_STALE_TTL_MS) {
      return {
        ok: true as const,
        skipped: true as const,
        read: 0,
        total: 0,
        adherents: 0,
        profilesMatched: 0,
        relinked: 0,
      };
    }

    const db = createClient(supabaseUrl(), supabaseAnonKey(), {
      global: { headers: { Authorization: `Bearer ${data.accessToken}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: who } = await db.auth.getUser(data.accessToken);
    if (!who.user) return { ok: false as const, error: "Session expirée" };
    const { data: isAdmin } = await db.rpc("has_role", {
      _user_id: who.user.id,
      _role: "admin",
    } as never);
    if (isAdmin !== true) return { ok: false as const, error: "Réservé aux admins" };

    const fetched = await readRosterSheet();
    if ("error" in fetched) return { ok: false as const, error: fetched.error };

    const { data: result, error } = await db.rpc("admin_sync_roster", {
      _rows: fetched.rows,
    } as never);
    if (error) return { ok: false as const, error: error.message };
    lastSheetSyncAt = Date.now();
    const r = result as {
      total: number;
      adherents: number;
      profiles_matched: number;
      relinked?: number;
    };
    return {
      ok: true as const,
      skipped: false as const,
      read: fetched.rows.length,
      total: r.total,
      adherents: r.adherents,
      profilesMatched: r.profiles_matched,
      relinked: r.relinked ?? 0,
    };
  });

/**
 * Lightweight background refresh for any signed-in student (e.g., on /bal-masque or /evenements)
 * so recent adhesion or Non-Stan updates on Google Sheets take effect within 1 minute automatically.
 */
export const refreshRosterIfStale = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ accessToken: z.string().min(10) }).parse(d))
  .handler(async ({ data }) => {
    const db = createClient(supabaseUrl(), supabaseAnonKey(), {
      global: { headers: { Authorization: `Bearer ${data.accessToken}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: who } = await db.auth.getUser(data.accessToken);
    if (!who.user) return { ok: false as const, updated: false };
    const syncRes = await syncSheetWithServerSecret({ force: false, ttlMs: ADMIN_STALE_TTL_MS });
    if (!syncRes.ok) return { ok: false as const, updated: false };
    return {
      ok: true as const,
      updated: !syncRes.skipped && (syncRes.profilesMatched > 0 || syncRes.relinked > 0),
    };
  });

/**
 * Called automatically when a student isn't matched against the cached DB roster:
 * refreshes private.student_roster from the live Google Sheet (throttled) and re-runs
 * claim_student_roster_status for the caller. If still not on the Sheet, keeps them pending.
 */
export const reverifyStudentWithSheet = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        accessToken: z.string().min(10),
        firstName: z.string().optional(),
        lastName: z.string().optional(),
        classTrack: z.string().optional(),
        forceSync: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const db = createClient(supabaseUrl(), supabaseAnonKey(), {
      global: { headers: { Authorization: `Bearer ${data.accessToken}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: who } = await db.auth.getUser(data.accessToken);
    if (!who.user)
      return {
        ok: false as const,
        matched: false,
        approved: false,
        adhesionStatus: false,
        synced: false,
      };

    const syncRes = await syncSheetWithServerSecret({ force: Boolean(data.forceSync) });

    const { data: claim, error } = await db.rpc("claim_student_roster_status", {
      _first_name: data.firstName?.trim() || null,
      _last_name: data.lastName?.trim() || null,
      _class_track: data.classTrack?.trim() || null,
    } as never);
    if (error) {
      return {
        ok: false as const,
        matched: false,
        approved: false,
        adhesionStatus: false,
        synced: syncRes.ok,
      };
    }
    const c = (claim ?? {}) as {
      matched?: boolean;
      approved?: boolean;
      adhesion_status?: boolean;
      class_track?: string | null;
    };
    return {
      ok: true as const,
      matched: Boolean(c.matched),
      approved: Boolean(c.approved || c.matched),
      adhesionStatus: Boolean(c.adhesion_status),
      classTrack: c.class_track ?? null,
      synced: syncRes.ok,
    };
  });

/**
 * Admin-only: adds a Non-Stan guest directly into private.student_roster (and links any
 * matching pending account immediately), then mirrors the row to the "Non-Stan" Google Sheet tab.
 */
export const addExterneToRoster = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        accessToken: z.string().min(10),
        firstName: z.string().trim().min(1, "Prénom requis").max(80),
        lastName: z.string().trim().max(80).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const db = createClient(supabaseUrl(), supabaseAnonKey(), {
      global: { headers: { Authorization: `Bearer ${data.accessToken}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: who } = await db.auth.getUser(data.accessToken);
    if (!who.user) return { ok: false as const, error: "Session expirée" };
    const { data: isAdmin } = await db.rpc("has_role", {
      _user_id: who.user.id,
      _role: "admin",
    } as never);
    if (isAdmin !== true) return { ok: false as const, error: "Réservé aux admins" };

    const first = data.firstName.trim();
    const last = (data.lastName ?? "").trim();

    const { data: added, error } = await db.rpc("admin_add_externe", {
      _first_name: first,
      _last_name: last,
    } as never);
    if (error) return { ok: false as const, error: error.message };

    const mirror = await appendExterneToSheet(first, last);
    const r = (added ?? {}) as { relinked?: number };
    return {
      ok: true as const,
      firstName: first,
      lastName: last,
      relinked: r.relinked ?? 0,
      sheetSynced: mirror.ok,
      sheetError: mirror.ok ? undefined : mirror.error,
    };
  });
