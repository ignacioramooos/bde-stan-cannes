import forge from "node-forge";
import { supabase } from "./supabase";

export type WalletTicket = {
  ticket_id: string;
  status: "paid" | "used";
  token: string;
  event_title: string;
  event_starts_at: string;
  event_location: string | null;
  tier_name: string;
  price_cents: number;
  holder_name: string | null;
  class_track: string | null;
};

const env = (k: string) => process.env[k]?.trim() || "";

export { walletAvailability } from "./wallet-config.server";

export async function loadWalletTicket(token: string): Promise<WalletTicket | null> {
  const { data, error } = await supabase.rpc("public_ticket_by_token", { _token: token });
  if (error) {
    console.error("wallet ticket lookup failed", error);
    return null;
  }
  const t = (Array.isArray(data) ? data[0] : data) as WalletTicket | null;
  if (!t || (t.status !== "paid" && t.status !== "used")) return null;
  return t;
}

/* ---------------- Google Wallet ---------------- */

const b64url = (s: string) =>
  forge.util.encode64(s).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

export function buildGoogleSaveUrl(t: WalletTicket, origin: string): string {
  const sa = JSON.parse(env("GOOGLE_WALLET_SERVICE_ACCOUNT")) as {
    client_email: string;
    private_key: string;
  };
  const issuer = env("GOOGLE_WALLET_ISSUER_ID");
  const slug = t.event_title
    .normalize("NFD")
    .replace(/[^\w]+/g, "_")
    .slice(0, 60);
  const classId = `${issuer}.bde_${slug}`;
  const payload = {
    iss: sa.client_email,
    aud: "google",
    typ: "savetowallet",
    origins: [origin],
    payload: {
      eventTicketClasses: [
        {
          id: classId,
          issuerName: "BDE Stanislas Cannes",
          eventName: { defaultValue: { language: "fr", value: t.event_title } },
          venue: t.event_location
            ? {
                name: { defaultValue: { language: "fr", value: t.event_location } },
                address: { defaultValue: { language: "fr", value: t.event_location } },
              }
            : undefined,
          dateTime: { start: t.event_starts_at },
          reviewStatus: "UNDER_REVIEW",
          hexBackgroundColor: "#1c2533",
        },
      ],
      eventTicketObjects: [
        {
          id: `${issuer}.${t.ticket_id.replace(/-/g, "")}`,
          classId,
          state: "ACTIVE",
          ticketHolderName: t.holder_name || undefined,
          ticketType: { defaultValue: { language: "fr", value: t.tier_name } },
          barcode: {
            type: "QR_CODE",
            value: t.token,
            alternateText: t.ticket_id.slice(0, 8).toUpperCase(),
          },
        },
      ],
    },
  };
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64url(forge.util.encodeUtf8(JSON.stringify(payload)));
  const md = forge.md.sha256.create();
  md.update(`${head}.${body}`);
  const sig = b64url(
    (forge.pki.privateKeyFromPem(sa.private_key) as forge.pki.rsa.PrivateKey).sign(md),
  );
  return `https://pay.google.com/gp/v/save/${head}.${body}.${sig}`;
}
