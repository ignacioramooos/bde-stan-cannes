import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { sendTicketEmailById } from "./ticket-email.functions";

export const isSandbox = () => process.env["HELLOASSO_SANDBOX"] === "true";
export const apiBase = () =>
  isSandbox() ? "https://api.helloasso-sandbox.com" : "https://api.helloasso.com";
export const orgSlug = () => process.env["HELLOASSO_ORG"] || "bde-stanislas-cannes";
const supabaseUrl = () =>
  (process.env["VITE_SUPABASE_URL"] as string | undefined) ??
  "https://pxabjrkyzmtcwbbbvmvo.supabase.co";
const anonKey = () =>
  (process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined) ??
  "sb_publishable_1QWe1HbCD4M3fiWnpEqQLw_t8B5nERq";

let cachedToken: { value: string; exp: number } | null = null;
let pendingToken: Promise<string> | null = null;

export async function haToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.exp) return cachedToken.value;
  if (pendingToken) return pendingToken;
  pendingToken = fetchHaToken().finally(() => {
    pendingToken = null;
  });
  return pendingToken;
}

async function fetchHaToken(): Promise<string> {
  const id =
    (isSandbox() ? process.env["HELLOASSO_SANDBOX_CLIENT_ID"] : undefined) ||
    process.env["HELLOASSO_CLIENT_ID"];
  const secret =
    (isSandbox() ? process.env["HELLOASSO_SANDBOX_CLIENT_SECRET"] : undefined) ||
    process.env["HELLOASSO_CLIENT_SECRET"];
  if (!id || !secret) throw new Error("Paiement non configuré");
  const doFetch = () =>
    fetch(`${apiBase()}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: id,
        client_secret: secret,
        grant_type: "client_credentials",
      }),
    });
  let res = await doFetch();
  for (let i = 0; res.status === 429 && i < 3; i++) {
    await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    res = await doFetch();
  }
  if (res.status === 429)
    throw new Error("Trop de demandes en même temps, réessaie dans une minute.");
  if (!res.ok) throw new Error(`HelloAsso auth ${res.status}`);
  const j = (await res.json()) as { access_token: string; expires_in?: number };
  const ttl = Math.max(60, (j.expires_in ?? 1800) - 120) * 1000;
  cachedToken = { value: j.access_token, exp: Date.now() + ttl };
  return j.access_token;
}

function userClient(accessToken: string) {
  return createClient(supabaseUrl(), anonKey(), {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false },
  });
}

type TicketCtx = {
  id: string;
  status: string;
  user_id: string;
  payment_ref: string | null;
  events: { title: string };
  ticket_tiers: { name: string; price_cents: number };
};

/** Loads the caller's own ticket (RLS) with the price taken from the DB, never from the client. */
async function loadTicket(accessToken: string, ticketId: string) {
  const sb = userClient(accessToken);
  const { data: u } = await sb.auth.getUser(accessToken);
  if (!u.user) throw new Error("Connexion requise");
  const { data, error } = await sb
    .from("tickets")
    .select("id,status,user_id,payment_ref,events(title),ticket_tiers(name,price_cents)")
    .eq("id", ticketId)
    .eq("user_id", u.user.id)
    .maybeSingle();
  if (error || !data) throw new Error("Billet introuvable");
  return { sb, user: u.user, ticket: data as unknown as TicketCtx };
}

const paymentSecret = () => {
  const s = process.env["TICKET_PAYMENT_SECRET"];
  if (!s) throw new Error("Paiement non configuré");
  return s;
};

/**
 * Normalizes a person's name for HelloAsso's strict payer validation:
 * converts typographic apostrophes/dashes (e.g. iOS smart quote "D’Avout") to ASCII,
 * strips unsupported symbols, and returns undefined if too short.
 */
export function sanitizeHelloAssoName(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/[\u2018\u2019\u201A\u201B\u02BC`´]/g, "'")
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2212]/g, "-")
    .replace(/[^A-Za-zÀ-ÖØ-öø-ÿ' -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length >= 2 ? cleaned.slice(0, 100) : undefined;
}

/** Creates a HelloAsso checkout for a reserved ticket and returns the payment page URL. */
export const startTicketCheckout = createServerFn({ method: "POST" })
  .validator((d: { accessToken: string; ticketId: string; origin: string; backPath?: string }) => {
    if (!d?.accessToken || !/^[0-9a-f-]{36}$/i.test(d.ticketId ?? ""))
      throw new Error("Requête invalide");
    if (!/^(https:\/\/[^/]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(d.origin ?? ""))
      throw new Error("Origine invalide");
    return d;
  })
  .handler(async ({ data }) => {
    const { sb, user, ticket } = await loadTicket(data.accessToken, data.ticketId);
    if (ticket.status !== "reserved") throw new Error("Ce billet n'est plus à payer");
    const amount = ticket.ticket_tiers.price_cents;
    if (amount <= 0) throw new Error("Billet gratuit");
    const safeBack =
      typeof data.backPath === "string" && /^\/[a-z0-9/_-]*$/i.test(data.backPath)
        ? data.backPath
        : "/billets";
    const { data: prof } = await sb
      .from("profiles")
      .select("first_name,last_name")
      .eq("id", user.id)
      .maybeSingle();
    const token = await haToken();
    const endpoint = `${apiBase()}/v5/organizations/${orgSlug()}/checkout-intents`;
    const basePayload = {
      totalAmount: amount,
      initialAmount: amount,
      itemName: `${ticket.events.title} - ${ticket.ticket_tiers.name}`.slice(0, 250),
      backUrl: `${data.origin}${safeBack}`,
      errorUrl: `${data.origin}${safeBack}?paiement=erreur`,
      returnUrl: `${data.origin}/billets?paiement=ok&ticket=${ticket.id}`,
      containsDonation: false,
      metadata: { ticketId: ticket.id },
    };
    const firstName = sanitizeHelloAssoName(prof?.first_name);
    const lastName = sanitizeHelloAssoName(prof?.last_name);
    const payer: Record<string, string> = {};
    if (user.email) payer["email"] = user.email;
    if (firstName) payer["firstName"] = firstName;
    if (lastName) payer["lastName"] = lastName;

    let res = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...basePayload, payer }),
    });
    if (res.status === 400 && (firstName || lastName)) {
      const errText = await res.text();
      console.warn(`HelloAsso checkout 400 with payer names, retrying with email only: ${errText}`);
      res = await fetch(endpoint, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          ...basePayload,
          payer: user.email ? { email: user.email } : undefined,
        }),
      });
    }
    if (!res.ok) {
      console.error(`HelloAsso checkout failed [${res.status}]: ${await res.text()}`);
      throw new Error(
        res.status === 409 || res.status === 403
          ? "Paiement en ligne indisponible pour le moment. Réessaie plus tard."
          : "Impossible d'ouvrir le paiement",
      );
    }
    const intent = (await res.json()) as { id: number; redirectUrl: string };
    await sb.rpc("ticket_attach_payment", {
      _ticket: ticket.id,
      _ref: String(intent.id),
      _secret: paymentSecret(),
    });
    return { redirectUrl: intent.redirectUrl };
  });

type Intent = { order?: { id: number; payments?: { state?: string }[] } };

/** Checks with HelloAsso whether the ticket's checkout was paid and, if so, marks it paid and sends the confirmation email. */
export const confirmTicketPayment = createServerFn({ method: "POST" })
  .validator((d: { accessToken: string; ticketId: string; origin?: string }) => {
    if (!d?.accessToken || !/^[0-9a-f-]{36}$/i.test(d.ticketId ?? ""))
      throw new Error("Requête invalide");
    return d;
  })
  .handler(async ({ data }) => {
    const { sb, ticket } = await loadTicket(data.accessToken, data.ticketId);
    if (ticket.status === "paid" || ticket.status === "used") {
      try {
        await sendTicketEmailById(ticket.id, "confirmation", { origin: data.origin });
      } catch (e) {
        console.error("Confirmation email error:", e);
      }
      return { status: "paid" as const };
    }
    if (!ticket.payment_ref) return { status: "pending" as const };
    const token = await haToken();
    const res = await fetch(
      `${apiBase()}/v5/organizations/${orgSlug()}/checkout-intents/${ticket.payment_ref}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (!res.ok) return { status: "pending" as const };
    const intent = (await res.json()) as Intent;
    const paid = !!intent.order?.payments?.some(
      (p) => p.state === "Authorized" || p.state === "Registered",
    );
    if (!paid) return { status: "pending" as const };
    const { error } = await sb.rpc("ticket_mark_paid", {
      _ticket: ticket.id,
      _ref: String(intent.order!.id),
      _secret: paymentSecret(),
    });
    if (error) {
      console.error(`ticket_mark_paid ${ticket.id}: ${error.message}`);
      return { status: "refund" as const };
    }
    try {
      await sendTicketEmailById(ticket.id, "confirmation", { origin: data.origin });
    } catch (e) {
      console.error("Confirmation email error:", e);
    }
    return { status: "paid" as const };
  });
