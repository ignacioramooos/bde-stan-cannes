import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";

let lastRun = 0;

/** Pulls the BDE Sheet into the roster without an admin click. Throttled to once a minute per worker. */
export const autoSyncRoster = createServerFn({ method: "POST" }).handler(async () => {
  if (Date.now() - lastRun < 60_000) return { ok: true as const, skipped: true };
  lastRun = Date.now();
  const secret = process.env["TICKET_PAYMENT_SECRET"];
  if (!secret) return { ok: false as const };
  const { readRosterSheet } = await import("./roster-sheet.server");
  const sheet = await readRosterSheet();
  if ("error" in sheet) return { ok: false as const };
  const url =
    (import.meta.env["VITE_SUPABASE_URL"] as string | undefined) ??
    "https://pxabjrkyzmtcwbbbvmvo.supabase.co";
  const key =
    (import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined) ??
    (import.meta.env["VITE_SUPABASE_ANON_KEY"] as string | undefined) ??
    "sb_publishable_1QWe1HbCD4M3fiWnpEqQLw_t8B5nERq";
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await db.rpc("system_sync_roster", {
    _rows: sheet.rows,
    _secret: secret,
  } as never);
  if (error) console.error("auto roster sync failed", error.message);
  return { ok: !error, skipped: false };
});
