import { createClient } from "@supabase/supabase-js";
import {
  buildBirthdayEmailHtml,
  buildBirthdayEmailSubject,
  buildBirthdayEmailText,
  cannesTodayParts,
} from "@/lib/birthday-email-template";
import { DEFAULT_PUBLIC_ORIGIN, resolvePublicOrigin } from "@/lib/ticket-email-template";

const SENDER_EMAIL = "bde@bdestancannes.com";
const SENDER_NAME = "BDE Stanislas Cannes";

export interface BirthdayRecipient {
  id: number;
  first_name: string;
  last_name: string;
  class_track: string;
  email: string | null;
}

export async function dispatchBirthdayEmail(
  row: BirthdayRecipient,
  opts: { customMessage?: string | undefined; origin?: string | undefined },
): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = process.env["BREVO_API_KEY"]?.trim() || "";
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

/**
 * Daily automatic send (no custom message): today's birthdays that have an
 * e-mail and were not already sent this year. Secret-gated in SQL, so a
 * manual send earlier in the day is never repeated.
 */
export async function sendScheduledBirthdayEmails(secret: string) {
  const url =
    (process.env["VITE_SUPABASE_URL"] as string | undefined) ??
    "https://pxabjrkyzmtcwbbbvmvo.supabase.co";
  const key =
    (process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined) ??
    "sb_publishable_1QWe1HbCD4M3fiWnpEqQLw_t8B5nERq";
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data, error } = await db.rpc("system_list_due_birthdays", { _secret: secret } as never);
  if (error) {
    console.error("birthday cron list failed", error.message);
    return { ok: false as const, sent: 0, failed: 0 };
  }
  const { year } = cannesTodayParts();
  let sent = 0;
  let failed = 0;
  for (const row of (data ?? []) as BirthdayRecipient[]) {
    const res = await dispatchBirthdayEmail(row, {});
    if (!res.sent) {
      failed += 1;
      continue;
    }
    sent += 1;
    const { error: markError } = await db.rpc("system_mark_birthday_email_sent", {
      _roster_id: row.id,
      _year: year,
      _secret: secret,
    } as never);
    if (markError) console.error("birthday cron mark failed", markError.message);
  }
  return { ok: true as const, sent, failed };
}
