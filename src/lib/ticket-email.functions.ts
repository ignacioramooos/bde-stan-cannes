import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { renderQrPngBytes, uint8ToBase64 } from "@/lib/qr-png";
import {
  buildTicketAttachmentName,
  buildTicketEmailHtml,
  buildTicketEmailSubject,
  buildTicketEmailText,
  DEFAULT_PUBLIC_ORIGIN,
  isSameCannesDay,
  resolvePublicOrigin,
  type TicketEmailKind,
  type TicketEmailPayload,
} from "@/lib/ticket-email-template";

const SENDER_EMAIL = "bde@bdestancannes.com";
const SENDER_NAME = "BDE Stanislas Cannes";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const supabaseUrl = () =>
  (process.env["VITE_SUPABASE_URL"] as string | undefined) ??
  "https://pxabjrkyzmtcwbbbvmvo.supabase.co";
const anonKey = () =>
  (process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined) ??
  "sb_publishable_1QWe1HbCD4M3fiWnpEqQLw_t8B5nERq";
const paymentSecret = () => {
  const s = process.env["TICKET_PAYMENT_SECRET"]?.trim();
  if (!s) throw new Error("TICKET_PAYMENT_SECRET manquant");
  return s;
};
const brevoKey = () => process.env["BREVO_API_KEY"]?.trim() || "";

function anonClient() {
  return createClient(supabaseUrl(), anonKey(), { auth: { persistSession: false } });
}

function userClient(accessToken: string) {
  return createClient(supabaseUrl(), anonKey(), {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false },
  });
}

// Prevents duplicate concurrent sends (e.g. client polling + webhook firing simultaneously in the same isolate).
const inFlightSends = new Map<string, Promise<SendTicketEmailResult>>();

export type SendTicketEmailResult = {
  sent: boolean;
  reason?: string;
  quotaExceeded?: boolean;
};

export type SendTicketEmailOptions = {
  force?: boolean | undefined;
  origin?: string | undefined;
  includeSameDayConfirmations?: boolean | undefined;
};

async function performSendTicketEmail(
  ticketId: string,
  kind: TicketEmailKind,
  opts: SendTicketEmailOptions,
): Promise<SendTicketEmailResult> {
  const apiKey = brevoKey();
  if (!apiKey) {
    console.warn("BREVO_API_KEY non configurée : e-mail non envoyé");
    return { sent: false, reason: "no_api_key" };
  }
  let secret: string;
  try {
    secret = paymentSecret();
  } catch {
    console.warn("TICKET_PAYMENT_SECRET manquant : e-mail non envoyé");
    return { sent: false, reason: "no_payment_secret" };
  }

  const sb = anonClient();
  const { data, error } = await sb.rpc("ticket_email_payload", {
    _ticket: ticketId,
    _secret: secret,
  });
  if (error || !data) return { sent: false, reason: "not_found" };
  const payload = data as TicketEmailPayload;
  const recipientEmail = payload.email?.trim() ?? "";
  if (!recipientEmail) return { sent: false, reason: "no_email" };
  if (payload.status !== "paid" && !(kind === "confirmation" && payload.status === "used")) {
    return { sent: false, reason: "not_paid" };
  }

  if (!opts.force) {
    if (kind === "confirmation" && payload.confirmation_sent_at) {
      return { sent: false, reason: "already_sent" };
    }
    if (kind === "reminder") {
      if (payload.reminder_sent_at) {
        return { sent: false, reason: "already_sent" };
      }
      // If the buyer just purchased today and already received their QR confirmation email today,
      // skip redundant same-day J-0 reminder so event-day purchases + reminders stay within 300/day quota.
      if (!opts.includeSameDayConfirmations && isSameCannesDay(payload.confirmation_sent_at)) {
        return { sent: false, reason: "confirmed_today" };
      }
    }
  }

  const pngBytes = await renderQrPngBytes(payload.qr_token, {
    scale: 9,
    marginModules: 3,
    errorCorrectionLevel: "H",
    darkRgb: [0, 0, 0],
    lightRgb: [255, 255, 255],
  });
  const base64Png = uint8ToBase64(pngBytes);
  const fullName =
    [payload.first_name, payload.last_name].filter(Boolean).join(" ").trim() || undefined;
  const publicOrigin = resolvePublicOrigin(opts.origin ?? DEFAULT_PUBLIC_ORIGIN);
  const subject = buildTicketEmailSubject(payload, kind);
  const htmlContent = buildTicketEmailHtml(
    payload,
    kind,
    publicOrigin,
    (await import("./wallet-config.server")).walletAvailability(),
  );
  const textContent = buildTicketEmailText(payload, kind, publicOrigin);
  const attachmentName = buildTicketAttachmentName(payload.event_title, payload.ticket_id);

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      sender: { email: SENDER_EMAIL, name: SENDER_NAME },
      replyTo: { email: SENDER_EMAIL, name: SENDER_NAME },
      to: [{ email: recipientEmail, ...(fullName ? { name: fullName } : {}) }],
      subject,
      htmlContent,
      textContent,
      tags: ["bde-ticket", kind],
      attachment: [{ name: attachmentName, content: base64Png }],
    }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    console.error(`Brevo send failed [${res.status}]: ${errBody}`);
    const quotaExceeded =
      res.status === 402 || res.status === 429 || /quota|credit|limit/i.test(errBody);
    return {
      sent: false,
      reason: quotaExceeded ? "brevo_quota_exceeded" : `brevo_${res.status}`,
      quotaExceeded,
    };
  }

  await sb.rpc("ticket_mark_email_sent", {
    _ticket: ticketId,
    _kind: kind,
    _secret: secret,
  });

  return { sent: true };
}

/**
 * Sends a confirmation or day-of reminder email with the static QR code via Brevo HTTP API.
 * Idempotent unless `force` is true, and deduplicated across concurrent in-flight requests.
 */
export async function sendTicketEmailById(
  ticketId: string,
  kind: TicketEmailKind,
  opts: SendTicketEmailOptions = {},
): Promise<SendTicketEmailResult> {
  const key = `${ticketId}:${kind}`;
  if (!opts.force) {
    const existing = inFlightSends.get(key);
    if (existing) return existing;
  }
  const promise = performSendTicketEmail(ticketId, kind, opts).finally(() => {
    if (inFlightSends.get(key) === promise) {
      inFlightSends.delete(key);
    }
  });
  if (!opts.force) {
    inFlightSends.set(key, promise);
  }
  return promise;
}

async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let idx = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await worker(items[current]!);
    }
  });
  await Promise.all(runners);
  return results;
}

async function assertAdmin(accessToken: string) {
  const sb = userClient(accessToken);
  const { data: u } = await sb.auth.getUser(accessToken);
  if (!u.user) throw new Error("Connexion requise");
  const { data: isAdmin } = await sb.rpc("has_role", { _user_id: u.user.id, _role: "admin" });
  if (isAdmin !== true) throw new Error("Accès refusé");
  return { sb, user: u.user };
}

/** Idempotently ensures the buyer's confirmation email was sent (used for free tickets or fallback reconciliation). */
export const ensureMyTicketConfirmationEmail = createServerFn({ method: "POST" })
  .validator((d: { accessToken: string; ticketId: string; origin?: string }) => {
    if (!d?.accessToken || !UUID_RE.test(d.ticketId ?? "")) throw new Error("Requête invalide");
    return d;
  })
  .handler(async ({ data }) => {
    const sb = userClient(data.accessToken);
    const { data: u } = await sb.auth.getUser(data.accessToken);
    if (!u.user) throw new Error("Connexion requise");
    const { data: tk } = await sb
      .from("tickets")
      .select("id,user_id,status")
      .eq("id", data.ticketId)
      .eq("user_id", u.user.id)
      .maybeSingle();
    if (!tk || (tk.status !== "paid" && tk.status !== "used")) {
      return { ok: false, sent: false, reason: "not_paid" };
    }
    const res = await sendTicketEmailById(tk.id, "confirmation", {
      force: false,
      origin: data.origin,
    });
    return { ok: true, sent: res.sent, reason: res.reason };
  });

/** Lets a signed-in user explicitly resend their own paid ticket by email. */
export const resendMyTicketEmail = createServerFn({ method: "POST" })
  .validator((d: { accessToken: string; ticketId: string; origin?: string }) => {
    if (!d?.accessToken || !UUID_RE.test(d.ticketId ?? "")) throw new Error("Requête invalide");
    return d;
  })
  .handler(async ({ data }) => {
    const sb = userClient(data.accessToken);
    const { data: u } = await sb.auth.getUser(data.accessToken);
    if (!u.user) throw new Error("Connexion requise");
    const { data: tk } = await sb
      .from("tickets")
      .select("id,user_id,status")
      .eq("id", data.ticketId)
      .eq("user_id", u.user.id)
      .maybeSingle();
    if (!tk || (tk.status !== "paid" && tk.status !== "used")) {
      throw new Error("Billet introuvable ou non payé");
    }
    const res = await sendTicketEmailById(tk.id, "confirmation", {
      force: true,
      origin: data.origin,
    });
    if (!res.sent) {
      throw new Error(
        res.quotaExceeded
          ? "Quota journalier d'e-mails atteint : ton QR reste disponible directement sur cette page."
          : "Envoi impossible (vérifie la configuration e-mail du serveur)",
      );
    }
    return { ok: true, email: u.user.email ?? "" };
  });

/** Admin: inspect live Brevo configuration and remaining daily send quota. */
export const adminGetEmailStatus = createServerFn({ method: "POST" })
  .validator((d: { accessToken: string }) => {
    if (!d?.accessToken) throw new Error("Requête invalide");
    return d;
  })
  .handler(async ({ data }) => {
    await assertAdmin(data.accessToken);
    const apiKey = brevoKey();
    const hasSecret = Boolean(process.env["TICKET_PAYMENT_SECRET"]?.trim());
    if (!apiKey || !hasSecret) {
      return {
        configured: false,
        hasBrevoKey: Boolean(apiKey),
        hasPaymentSecret: hasSecret,
        remainingCredits: null as number | null,
        planType: null as string | null,
        senderEmail: SENDER_EMAIL,
      };
    }
    try {
      const res = await fetch("https://api.brevo.com/v3/account", {
        headers: { "api-key": apiKey, Accept: "application/json" },
      });
      if (!res.ok) {
        return {
          configured: false,
          hasBrevoKey: true,
          hasPaymentSecret: true,
          remainingCredits: null as number | null,
          planType: `http_${res.status}`,
          senderEmail: SENDER_EMAIL,
        };
      }
      const acct = (await res.json()) as {
        plan?: { type?: string; credits?: number }[];
      };
      const primaryPlan = acct.plan?.[0];
      return {
        configured: true,
        hasBrevoKey: true,
        hasPaymentSecret: true,
        remainingCredits: typeof primaryPlan?.credits === "number" ? primaryPlan.credits : null,
        planType: primaryPlan?.type ?? "active",
        senderEmail: SENDER_EMAIL,
      };
    } catch {
      return {
        configured: true,
        hasBrevoKey: true,
        hasPaymentSecret: true,
        remainingCredits: null as number | null,
        planType: null as string | null,
        senderEmail: SENDER_EMAIL,
      };
    }
  });

/** Admin: resend a single ticket email (confirmation or reminder). */
export const adminSendTicketEmail = createServerFn({ method: "POST" })
  .validator(
    (d: { accessToken: string; ticketId: string; kind: TicketEmailKind; origin?: string }) => {
      if (!d?.accessToken || !UUID_RE.test(d.ticketId ?? "")) throw new Error("Requête invalide");
      if (d.kind !== "confirmation" && d.kind !== "reminder") throw new Error("Type invalide");
      return d;
    },
  )
  .handler(async ({ data }) => {
    await assertAdmin(data.accessToken);
    const res = await sendTicketEmailById(data.ticketId, data.kind, {
      force: true,
      origin: data.origin,
    });
    if (!res.sent) throw new Error(`Échec de l'envoi (${res.reason ?? "inconnu"})`);
    return { ok: true };
  });

/**
 * Admin: send a bounded batch (max 12 tickets per Worker call) of confirmation or J-0 reminder emails.
 * Keeps each invocation well below Cloudflare Workers' 50-subrequest limit and allows live progress UI for 300+ attendees.
 */
export const adminSendTicketBatch = createServerFn({ method: "POST" })
  .validator(
    (d: {
      accessToken: string;
      ticketIds: string[];
      kind: TicketEmailKind;
      origin?: string;
      force?: boolean;
      includeSameDayConfirmations?: boolean;
    }) => {
      if (!d?.accessToken || !Array.isArray(d.ticketIds) || d.ticketIds.length === 0) {
        throw new Error("Requête invalide");
      }
      if (d.kind !== "confirmation" && d.kind !== "reminder") {
        throw new Error("Type invalide");
      }
      const cleanIds = [...new Set(d.ticketIds.filter((id) => UUID_RE.test(id)))].slice(0, 12);
      if (cleanIds.length === 0) throw new Error("Aucun billet valide");
      return { ...d, ticketIds: cleanIds };
    },
  )
  .handler(async ({ data }) => {
    await assertAdmin(data.accessToken);
    const outcomes = await runWithConcurrency(data.ticketIds, 3, (ticketId) =>
      sendTicketEmailById(ticketId, data.kind, {
        force: Boolean(data.force),
        origin: data.origin,
        includeSameDayConfirmations: Boolean(data.includeSameDayConfirmations),
      }),
    );

    let sent = 0;
    let skipped = 0;
    let failed = 0;
    let quotaExceeded = false;
    for (const r of outcomes) {
      if (r.sent) sent++;
      else if (
        r.reason === "already_sent" ||
        r.reason === "confirmed_today" ||
        r.reason === "no_email"
      ) {
        skipped++;
      } else {
        failed++;
        if (r.quotaExceeded) quotaExceeded = true;
      }
    }
    return { sent, skipped, failed, quotaExceeded };
  });

/** Admin: send J-0 reminder emails for an event (capped per call for Worker safety; prefer adminSendTicketBatch for 300+). */
export const adminSendEventReminders = createServerFn({ method: "POST" })
  .validator(
    (d: {
      accessToken: string;
      eventId: string;
      origin?: string;
      forceAll?: boolean;
      includeSameDayConfirmations?: boolean;
    }) => {
      if (!d?.accessToken || !UUID_RE.test(d.eventId ?? "")) throw new Error("Requête invalide");
      return d;
    },
  )
  .handler(async ({ data }) => {
    const { sb } = await assertAdmin(data.accessToken);
    let q = sb.from("tickets").select("id").eq("event_id", data.eventId).eq("status", "paid");
    if (!data.forceAll) q = q.is("reminder_sent_at", null);
    const { data: rows, error } = await q.limit(12);
    if (error) throw new Error(error.message);

    const ids = ((rows ?? []) as { id: string }[]).map((r) => r.id);
    const outcomes = await runWithConcurrency(ids, 3, (id) =>
      sendTicketEmailById(id, "reminder", {
        force: Boolean(data.forceAll),
        origin: data.origin,
        includeSameDayConfirmations: Boolean(data.includeSameDayConfirmations),
      }),
    );

    let sent = 0;
    let skipped = 0;
    let failed = 0;
    let quotaExceeded = false;
    for (const r of outcomes) {
      if (r.sent) sent++;
      else if (
        r.reason === "already_sent" ||
        r.reason === "confirmed_today" ||
        r.reason === "no_email"
      ) {
        skipped++;
      } else {
        failed++;
        if (r.quotaExceeded) quotaExceeded = true;
      }
    }
    return { sent, skipped, failed, quotaExceeded };
  });
