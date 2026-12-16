import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  buildBirthdayEmailHtml,
  buildBirthdayEmailSubject,
  buildBirthdayEmailText,
  cannesTodayParts,
  isBirthdayToday,
} from "@/lib/birthday-email-template";
import { DEFAULT_PUBLIC_ORIGIN, resolvePublicOrigin } from "@/lib/ticket-email-template";

const SENDER_EMAIL = "bde@bdestancannes.com";
const SENDER_NAME = "BDE Stanislas Cannes";

const supabaseUrl = () =>
  (process.env["VITE_SUPABASE_URL"] as string | undefined) ??
  "https://pxabjrkyzmtcwbbbvmvo.supabase.co";
const anonKey = () =>
  (process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined) ??
  "sb_publishable_1QWe1HbCD4M3fiWnpEqQLw_t8B5nERq";
const brevoKey = () => process.env["BREVO_API_KEY"]?.trim() || "";

function userClient(accessToken: string) {
  return createClient(supabaseUrl(), anonKey(), {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false },
  });
}

export interface BirthdayRosterRow {
  id: number;
  first_name: string;
  last_name: string;
  class_track: string;
  age: number | null;
  birthdate: string | null;
  email: string | null;
  birthday_email_sent_year: number | null;
  birthday_email_sent_at: string | null;
}

async function requireAdmin(accessToken: string) {
  const db = userClient(accessToken);
  const { data: who } = await db.auth.getUser(accessToken);
  if (!who.user) return { ok: false as const, error: "Session expirée" };
  const { data: isAdmin } = await db.rpc("has_role", {
    _user_id: who.user.id,
    _role: "admin",
  } as never);
  if (isAdmin !== true) return { ok: false as const, error: "Réservé aux admins" };
  return { ok: true as const, db };
}

async function dispatchBirthdayEmail(
  row: BirthdayRosterRow,
  opts: { customMessage?: string | undefined; origin?: string | undefined },
): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = brevoKey();
  if (!apiKey) return { sent: false, reason: "BREVO_API_KEY non configurée" };
  const recipientEmail = row.email?.trim() ?? "";
  if (!recipientEmail) return { sent: false, reason: "Aucun e-mail renseigné" };

  const publicOrigin = resolvePublicOrigin(opts.origin ?? DEFAULT_PUBLIC_ORIGIN);
  const payload = {
    first_name: row.first_name,
    last_name: row.last_name,
    class_track: row.class_track,
    custom_message: opts.customMessage,
  };
  const fullName = [row.first_name, row.last_name].filter(Boolean).join(" ").trim() || undefined;

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      sender: { email: SENDER_EMAIL, name: SENDER_NAME },
      to: [{ email: recipientEmail, ...(fullName ? { name: fullName } : {}) }],
      replyTo: { email: SENDER_EMAIL, name: SENDER_NAME },
      subject: buildBirthdayEmailSubject(payload),
      htmlContent: buildBirthdayEmailHtml(payload, publicOrigin),
      textContent: buildBirthdayEmailText(payload, publicOrigin),
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error(`Brevo birthday email failed [${res.status}]: ${errText}`);
    return { sent: false, reason: `Brevo ${res.status}` };
  }
  return { sent: true };
}

export const listBirthdaysAdmin = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ accessToken: z.string().min(10) }).parse(d))
  .handler(async ({ data }) => {
    const auth = await requireAdmin(data.accessToken);
    if (!auth.ok) return { ok: false as const, error: auth.error, rows: [] as BirthdayRosterRow[] };

    const { data: rows, error } = await auth.db.rpc("admin_list_birthdays");
    if (error) return { ok: false as const, error: error.message, rows: [] as BirthdayRosterRow[] };
    return { ok: true as const, rows: (rows ?? []) as BirthdayRosterRow[] };
  });

export const sendBirthdayEmail = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        accessToken: z.string().min(10),
        rosterId: z.number().int().positive(),
        customMessage: z.string().max(600).optional(),
        origin: z.string().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const auth = await requireAdmin(data.accessToken);
    if (!auth.ok) return { ok: false as const, error: auth.error };

    const { data: rows, error } = await auth.db.rpc("admin_list_birthdays");
    if (error) return { ok: false as const, error: error.message };
    const row = ((rows ?? []) as BirthdayRosterRow[]).find((r) => r.id === data.rosterId);
    if (!row) return { ok: false as const, error: "Élève introuvable" };

    const result = await dispatchBirthdayEmail(row, {
      customMessage: data.customMessage,
      origin: data.origin,
    });
    if (!result.sent) return { ok: false as const, error: result.reason ?? "Envoi échoué" };

    const { year } = cannesTodayParts();
    await auth.db.rpc("admin_mark_birthday_email_sent", {
      _roster_id: row.id,
      _year: year,
    } as never);
    return { ok: true as const, year };
  });

export const sendTodaysBirthdayEmails = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        accessToken: z.string().min(10),
        customMessage: z.string().max(600).optional(),
        origin: z.string().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const auth = await requireAdmin(data.accessToken);
    if (!auth.ok) return { ok: false as const, error: auth.error };

    const { data: rows, error } = await auth.db.rpc("admin_list_birthdays");
    if (error) return { ok: false as const, error: error.message };

    const { year } = cannesTodayParts();
    const targets = ((rows ?? []) as BirthdayRosterRow[]).filter(
      (r) =>
        isBirthdayToday(r.birthdate) &&
        Boolean(r.email?.trim()) &&
        r.birthday_email_sent_year !== year,
    );

    let sent = 0;
    const errors: string[] = [];
    for (const row of targets) {
      const res = await dispatchBirthdayEmail(row, {
        customMessage: data.customMessage,
        origin: data.origin,
      });
      if (res.sent) {
        sent += 1;
        await auth.db.rpc("admin_mark_birthday_email_sent", {
          _roster_id: row.id,
          _year: year,
        } as never);
      } else {
        errors.push(`${row.first_name} ${row.last_name}: ${res.reason ?? "erreur"}`);
      }
    }

    return { ok: true as const, sent, totalTargets: targets.length, errors };
  });
