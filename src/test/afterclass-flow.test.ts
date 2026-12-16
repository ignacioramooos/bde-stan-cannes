import { describe, expect, it } from "vitest";
import { pickTier, splitGoogleName, toClassOption } from "@/lib/afterclass-flow";
import { publicTier, type TierRow } from "@/lib/ticketing";

const tiers = [
  { id: "a", eligibility: "adherent", price_cents: 1300 },
  { id: "n", eligibility: "non_adherent", price_cents: 2300 },
] as TierRow[];

describe("after-class quick purchase", () => {
  it("distingue les invitations du bureau et les places gratuites ouvertes", () => {
    const pass = { price_cents: 0, name: "Invitation Bureau BDE" } as TierRow;
    expect(publicTier(pass)).toBe(false);
    expect(publicTier({ ...pass, name: "Entrée libre" })).toBe(true);
  });
  it("adherents pay 13 €", () => expect(pickTier(tiers, true)?.price_cents).toBe(1300));
  it("non-adherents pay 23 €", () => expect(pickTier(tiers, false)?.price_cents).toBe(2300));
  it("maps stored class spellings to the roster codes", () => {
    expect(toClassOption("ECG 1")).toBe("ECG1");
    expect(toClassOption("BTS 2")).toBe("STS2");
    expect(toClassOption("STS-1-MCO")).toBe("STS1");
    expect(toClassOption("Non-Stan")).toBe("EXT");
    expect(toClassOption("Pas à Stanislas")).toBe("EXT");
    expect(toClassOption("L3")).toBe("L3");
  });
  it("splits a Google full name when given/family names are missing", () => {
    expect(splitGoogleName({ full_name: "Juan Ignacio Ramos" })).toEqual({
      first: "Juan",
      last: "Ignacio Ramos",
    });
  });
});
