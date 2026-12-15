import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { BDE3_TOKEN_RE, renderQrPngBytes, uint8ToBase64 } from "@/lib/qr-png";
import {
  buildTicketAttachmentName,
  buildTicketEmailHtml,
  buildTicketEmailSubject,
  buildTicketEmailText,
  isSameCannesDay,
  type TicketEmailPayload,
} from "@/lib/ticket-email-template";

const SAMPLE_TOKEN = "BDE3.a689e498-5819-437d-aef6-041c4b292df5.d8b42d76c98de76dbf191fb01b33daa9";

const SAMPLE_PAYLOAD: TicketEmailPayload = {
  ticket_id: "a689e498-5819-437d-aef6-041c4b292df5",
  status: "paid",
  qr_token: SAMPLE_TOKEN,
  email: "ignacio@juanignacioramos.com",
  first_name: "Ignacio",
  last_name: "Ramos",
  class_track: "MPSI",
  event_id: "cf7be6ee-4ae3-479c-b682-810baf66794c",
  event_title: "After-Class #2 — Bal Masqué",
  event_starts_at: "2026-12-17T18:20:00+00:00",
  event_location: "Naya Club Cannes",
  tier_name: "Tarif Adhérent",
  price_cents: 1300,
  confirmation_sent_at: null,
  reminder_sent_at: null,
};

describe("Worker-safe QR PNG encoder", () => {
  it("validates BDE3 static QR tokens strictly", () => {
    expect(BDE3_TOKEN_RE.test(SAMPLE_TOKEN)).toBe(true);
    expect(BDE3_TOKEN_RE.test("BDE3.invalid.token")).toBe(false);
    expect(BDE3_TOKEN_RE.test("")).toBe(false);
  });

  it("generates a valid 24-bit RGB PNG with decompressible zlib IDAT and clean base64", async () => {
    const png = await renderQrPngBytes(SAMPLE_TOKEN, {
      scale: 8,
      marginModules: 3,
      errorCorrectionLevel: "H",
      darkRgb: [0, 0, 0],
      lightRgb: [255, 255, 255],
    });

    // PNG magic signature
    expect(Array.from(png.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
    const ihdrLen = dv.getUint32(8, false);
    expect(ihdrLen).toBe(13);
    const width = dv.getUint32(16, false);
    const height = dv.getUint32(20, false);
    expect(width).toBeGreaterThanOrEqual(320);
    expect(height).toBe(width);
    expect(png[24]).toBe(8); // 8-bit depth
    expect(png[25]).toBe(2); // Truecolor RGB

    // Extract IDAT payload and inflate to confirm valid RFC 1950 zlib stream
    const idatOffset = 8 + 12 + ihdrLen;
    const idatLen = dv.getUint32(idatOffset, false);
    const idatType = String.fromCharCode(
      png[idatOffset + 4]!,
      png[idatOffset + 5]!,
      png[idatOffset + 6]!,
      png[idatOffset + 7]!,
    );
    expect(idatType).toBe("IDAT");
    const idatData = png.subarray(idatOffset + 8, idatOffset + 8 + idatLen);
    const raw = inflateSync(idatData);
    expect(raw.byteLength).toBe(height * (1 + width * 3));

    // Top-left quiet zone pixel must be pure white (255, 255, 255)
    expect([raw[1], raw[2], raw[3]]).toEqual([255, 255, 255]);

    // Base64 round-trip matches Buffer base64
    expect(uint8ToBase64(png)).toBe(Buffer.from(png).toString("base64"));
  });
});

describe("Ticket HTML & plain-text email templates", () => {
  it("renders branded confirmation HTML with cache-busted QR URL, direct link, and escaped fields", () => {
    const html = buildTicketEmailHtml(SAMPLE_PAYLOAD, "confirmation", "https://bdestancannes.com");
    const text = buildTicketEmailText(SAMPLE_PAYLOAD, "confirmation", "https://bdestancannes.com");

    expect(buildTicketEmailSubject(SAMPLE_PAYLOAD, "confirmation")).toBe(
      "Billet confirmé · After-Class #2 — Bal Masqué",
    );
    expect(html).toContain("https://bdestancannes.com/bde-stan-logo-inverse.png");
    expect(html).toContain(
      `https://bdestancannes.com/api/qr?t=${encodeURIComponent(SAMPLE_TOKEN)}&v=2`,
    );
    expect(html).toContain(`https://bdestancannes.com/billet/${encodeURIComponent(SAMPLE_TOKEN)}`);
    expect(html).toContain("Ignacio Ramos");
    expect(html).toContain("MPSI");
    expect(html).toContain("Naya Club Cannes");
    expect(html).toContain("#A689E498");
    expect(html).toContain("✓ BILLET CONFIRMÉ");
    expect(html).toContain("19:20 – 23:30");
    expect(text).toContain("19:20 – 23:30");
    expect(text).toContain(`https://bdestancannes.com/billet/${encodeURIComponent(SAMPLE_TOKEN)}`);
  });

  it("renders J-0 reminder variant and escapes special HTML characters", () => {
    const html = buildTicketEmailHtml(
      { ...SAMPLE_PAYLOAD, first_name: "<Jean>" },
      "reminder",
      "http://localhost:3000", // falls back to https://bdestancannes.com for external email clients
    );
    expect(html).toContain("CE SOIR · ENTRÉE QR");
    expect(html).toContain("Bonjour &lt;Jean&gt;,");
    expect(html).toContain("https://bdestancannes.com/api/qr?t=");
    expect(buildTicketAttachmentName(SAMPLE_PAYLOAD.event_title, SAMPLE_PAYLOAD.ticket_id)).toBe(
      "billet-after-class-2-bal-masque-a689e498.png",
    );
  });

  it("renders custom invitation_message in both HTML and plain-text emails with HTML escaping", () => {
    const html = buildTicketEmailHtml(
      {
        ...SAMPLE_PAYLOAD,
        tier_name: "Invitation BDE",
        price_cents: 0,
        invitation_message: "Invité par le <BDE> !",
      },
      "confirmation",
      "https://bdestancannes.com",
    );
    const text = buildTicketEmailText(
      {
        ...SAMPLE_PAYLOAD,
        tier_name: "Invitation BDE",
        price_cents: 0,
        invitation_message: "Invité par le <BDE> !",
      },
      "confirmation",
      "https://bdestancannes.com",
    );
    expect(html).toContain("Message du BDE");
    expect(html).toContain("Invité par le &lt;BDE&gt; !");
    expect(html).toContain("Invitation BDE");
    expect(html).toContain("Gratuit");
    expect(text).toContain("Message du BDE : « Invité par le <BDE> ! »");
  });

  it("identifies same Cannes calendar day for J-0 reminder quota protection", () => {
    const ref = new Date("2026-12-17T16:30:00+01:00");
    expect(isSameCannesDay("2026-12-17T09:15:00+01:00", ref)).toBe(true);
    expect(isSameCannesDay("2026-12-16T22:45:00+01:00", ref)).toBe(false);
    expect(isSameCannesDay(null, ref)).toBe(false);
  });

  it("offers only the Google Wallet button in ticket emails", () => {
    const on = buildTicketEmailHtml(SAMPLE_PAYLOAD, "confirmation", "https://bdestancannes.com", {
      google: true,
    });
    expect(on).toContain(
      `https://bdestancannes.com/api/wallet/google/${encodeURIComponent(SAMPLE_TOKEN)}`,
    );
    expect(on).toContain("Ajouter à Google Wallet");
    expect(on).not.toContain("Apple Wallet");
    expect(on).not.toContain("/api/wallet/apple/");

    const off = buildTicketEmailHtml(SAMPLE_PAYLOAD, "confirmation", "https://bdestancannes.com");
    expect(off).not.toContain("/api/wallet/");
  });
});
