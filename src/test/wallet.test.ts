import { generateKeyPairSync, verify } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { buildGoogleSaveUrl, walletAvailability } from "@/lib/wallet.server";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
afterEach(() => vi.unstubAllEnvs());

it("ne propose Google Wallet qu’avec les deux paramètres et signe le même QR statique", () => {
  vi.stubEnv("GOOGLE_WALLET_SERVICE_ACCOUNT", "");
  vi.stubEnv("GOOGLE_WALLET_ISSUER_ID", "123456");
  expect(walletAvailability().google).toBe(false);
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  vi.stubEnv(
    "GOOGLE_WALLET_SERVICE_ACCOUNT",
    JSON.stringify({
      client_email: "test@example.invalid",
      private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
    }),
  );
  expect(walletAvailability().google).toBe(true);
  const ticket_id = "cf7be6ee-4ae3-479c-b682-810baf66794c";
  const token = "BDE3." + ticket_id + ".0123456789abcdef0123456789abcdef";
  const url = buildGoogleSaveUrl(
    {
      ticket_id,
      token,
      status: "paid",
      event_title: "Bal Masqué",
      event_starts_at: "2026-12-17T18:20:00Z",
      event_location: "Naya Club Cannes",
      tier_name: "Non-adhérent",
      price_cents: 2300,
      holder_name: null,
      class_track: "EXT",
    },
    "https://bdestancannes.com",
  );
  expect(url).toMatch(/^https:\/\/pay\.google\.com\/gp\/v\/save\//);
  const [header, payload, signature] = url.split("/").at(-1)!.split(".");
  expect(
    verify(
      "RSA-SHA256",
      Buffer.from(header + "." + payload),
      publicKey,
      Buffer.from(signature!, "base64url"),
    ),
  ).toBe(true);
  const pass = JSON.parse(Buffer.from(payload!, "base64url").toString("utf8"));
  expect(pass.payload.eventTicketObjects[0].barcode).toMatchObject({
    type: "QR_CODE",
    value: token,
  });
  vi.stubEnv("GOOGLE_WALLET_ISSUER_ID", "");
  expect(walletAvailability().google).toBe(false);
});
