import { describe, expect, it } from "vitest";
import { computeCountdown } from "@/lib/afterclass";
import {
  matchRowsToCandidates,
  parseAmountToCents,
  parseSpreadsheetBuffer,
  type MatchCandidate,
} from "@/lib/name-matching";
import { buildBde2QrToken, parseScannedTicketId, qrSignV2 } from "@/lib/qr-crypto";
import { tierAvailability, type EventRow, type TierRow } from "@/lib/ticketing";

const SAMPLE_CANDIDATES: MatchCandidate[] = [
  {
    id: "1",
    label: "Ethan FERNANDEZ · MPSI",
    firstName: "Ethan",
    lastName: "FERNANDEZ",
    classTrack: "MPSI",
    email: "ethan.f@stan.fr",
  },
  {
    id: "2",
    label: "Jean FERNANDEZ · PSI",
    firstName: "Jean",
    lastName: "FERNANDEZ",
    classTrack: "PSI",
    email: "jean.f@stan.fr",
  },
  {
    id: "3",
    label: "Louise CHARRY · PCSI",
    firstName: "Louise",
    lastName: "CHARRY",
    classTrack: "PCSI",
  },
  {
    id: "4",
    label: "Mahault CHARRY · PCSI",
    firstName: "Mahault",
    lastName: "CHARRY",
    classTrack: "PCSI",
  },
  {
    id: "5",
    label: "Clémence BETRON · ECG1",
    firstName: "Clémence",
    lastName: "BETRON",
    classTrack: "ECG1",
  },
  {
    id: "6",
    label: "Lily-Rose AGAËSSE · MPSI",
    firstName: "Lily-Rose",
    lastName: "AGAËSSE",
    classTrack: "MPSI",
  },
  { id: "7", label: "Emma DUPONT · BL1", firstName: "Emma", lastName: "DUPONT", classTrack: "BL1" },
  {
    id: "8",
    label: "Emma DUPONT · ECG2",
    firstName: "Emma",
    lastName: "DUPONT",
    classTrack: "ECG2",
  },
];

describe("BDE2 offline TOTP QR parity with PostgreSQL pgcrypto", () => {
  it("matches PostgreSQL extensions.hmac SHA-256 hex output byte-for-byte", () => {
    const key = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    expect(qrSignV2(key, 59876543)).toBe("69d5aaf111c707b43e0a7c343c824f26");
  });

  it("rotates BDE2 QR token every 30s and extracts ticket UUID safely", () => {
    const tid = "123e4567-e89b-12d3-a456-426614174000";
    const key = "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";
    const t1 = buildBde2QrToken(tid, key, 1765998005);
    const t2 = buildBde2QrToken(tid, key, 1765998029);
    const t3 = buildBde2QrToken(tid, key, 1765998031);

    expect(t1.token).toBe(t2.token);
    expect(t1.secondsRemaining).toBe(25);
    expect(t3.token).not.toBe(t1.token);
    expect(parseScannedTicketId(t1.token)).toBe(tid);
    expect(parseScannedTicketId("invalid-qr")).toBeNull();
  });
});

describe("Fuzzy CSV & homonym-safe student matching", () => {
  it("parses French semicolon CSVs, swapped names, 1-letter typos, and guards homonyms", async () => {
    const csv = [
      "Nom;Montant",
      "FERNANDEZ Ethan;10,00 €",
      "ethann fernandez;10€",
      "Fernandez;15,00 €",
      "Juju Fernandez;15",
      "Louise Chary;10",
      "clemence bétron;10",
      "Lily Agaesse;10",
    ].join("\n");

    const buf = new TextEncoder().encode(csv).buffer;
    const rows = await parseSpreadsheetBuffer(buf, "paiements.csv");
    expect(rows).toHaveLength(7);
    expect(rows[0]!.amountCents).toBe(1000);
    expect(rows[2]!.amountCents).toBe(1500);

    const matched = matchRowsToCandidates(rows, SAMPLE_CANDIDATES);

    // 1. "FERNANDEZ Ethan" -> exact swapped match to Ethan (id "1"), NOT Jean
    expect(matched[0]!.confidence).toBe("exact");
    expect(matched[0]!.matchedCandidateId).toBe("1");

    // 2. "ethann fernandez" (1 extra letter) -> fuzzy match to Ethan (id "1"), NOT Jean
    expect(matched[1]!.confidence).toBe("fuzzy");
    expect(matched[1]!.matchedCandidateId).toBe("1");

    // 3. "Fernandez" (surname alone) -> MUST be ambiguous (hits Ethan & Jean), NEVER auto-matched
    expect(matched[2]!.confidence).toBe("ambiguous");
    expect(matched[2]!.matchedCandidateId).toBeNull();
    expect(matched[2]!.candidates.map((c) => c.candidate.id).sort()).toEqual(["1", "2"]);

    // 4. "Juju Fernandez" (nickname + shared surname) -> MUST be ambiguous, NEVER silently dropped or guessed
    expect(matched[3]!.confidence).toBe("ambiguous");
    expect(matched[3]!.matchedCandidateId).toBeNull();

    // 5. "Louise Chary" (missing 1 'r' on shared surname CHARRY, but distinct first name Louise vs Mahault)
    expect(matched[4]!.confidence).toBe("fuzzy");
    expect(matched[4]!.matchedCandidateId).toBe("3");

    // 6. "clemence bétron" -> exact accent/case-insensitive match
    expect(matched[5]!.confidence).toBe("exact");
    expect(matched[5]!.matchedCandidateId).toBe("5");

    // 7. "Lily Agaesse" -> compound first-name match to Lily-Rose AGAËSSE
    expect(matched[6]!.confidence).toBe("fuzzy");
    expect(matched[6]!.matchedCandidateId).toBe("6");
  });

  it("blocks exact full-name homonyms unless class disambiguates them", async () => {
    const csvNoClass = "Prénom;Nom\nEmma;Dupont";
    const r1 = await parseSpreadsheetBuffer(new TextEncoder().encode(csvNoClass).buffer, "a.csv");
    const m1 = matchRowsToCandidates(r1, SAMPLE_CANDIDATES);
    expect(m1[0]!.confidence).toBe("ambiguous");
    expect(m1[0]!.matchedCandidateId).toBeNull();

    const csvWithClass = "Prénom;Nom;Classe\nEmma;Dupont;ECG 2";
    const r2 = await parseSpreadsheetBuffer(new TextEncoder().encode(csvWithClass).buffer, "b.csv");
    const m2 = matchRowsToCandidates(r2, SAMPLE_CANDIDATES);
    expect(m2[0]!.confidence).toBe("exact");
    expect(m2[0]!.matchedCandidateId).toBe("8");
  });

  it("parses Euro amounts accurately", () => {
    expect(parseAmountToCents("10,50 €")).toBe(1050);
    expect(parseAmountToCents(15)).toBe(1500);
    expect(parseAmountToCents("")).toBeNull();
  });
});

describe("After-Class Bal Masqué tier eligibility & countdown", () => {
  const ev: EventRow = {
    id: "ev1",
    title: "After-Class #2 — Bal Masqué",
    description: null,
    location: "Cannes",
    starts_at: "2026-12-17T19:00:00Z",
    capacity: 300,
    published: true,
  };
  const adhTier: TierRow = {
    id: "t-adh",
    event_id: "ev1",
    name: "Tarif Adhérent BDE",
    price_cents: 1000,
    quota: null,
    sales_end: null,
    position: 0,
    eligibility: "adherent",
  };
  const nonAdhTier: TierRow = {
    id: "t-non",
    event_id: "ev1",
    name: "Tarif Non-adhérent",
    price_cents: 1500,
    quota: null,
    sales_end: null,
    position: 1,
    eligibility: "non_adherent",
  };
  const now = new Date("2026-12-06T16:00:00Z");

  it("unlocks only the Adhérent tier for adherents and only Non-adhérent for non-adherents", () => {
    expect(tierAvailability(adhTier, ev, 10, 20, now, true)).toMatchObject({
      open: true,
      eligible: true,
      left: 280,
    });
    expect(tierAvailability(nonAdhTier, ev, 10, 20, now, true)).toMatchObject({
      open: false,
      eligible: false,
    });

    expect(tierAvailability(adhTier, ev, 10, 20, now, false)).toMatchObject({
      open: false,
      eligible: false,
    });
    expect(tierAvailability(nonAdhTier, ev, 10, 20, now, false)).toMatchObject({
      open: true,
      eligible: true,
      left: 280,
    });
  });

  it("computes countdown parts before and during the event", () => {
    const before = computeCountdown("2026-12-17T19:00:00Z", Date.parse("2026-12-16T17:30:15Z"));
    expect(before).toMatchObject({ isLive: false, days: 1, hours: 1, minutes: 29, seconds: 45 });

    const live = computeCountdown("2026-12-17T19:00:00Z", Date.parse("2026-12-17T19:05:00Z"));
    expect(live.isLive).toBe(true);
  });
});
