import { describe, expect, it } from "vitest";
import {
  nextOrderStatus,
  tierAvailability,
  validateNickname,
  type EventRow,
  type TierRow,
} from "@/lib/ticketing";

const ev: EventRow = {
  id: "e",
  title: "After",
  description: null,
  location: null,
  starts_at: "2026-10-15T16:00:00Z",
  capacity: 100,
  published: true,
};
const tier: TierRow = {
  id: "t",
  event_id: "e",
  name: "Early Bird",
  price_cents: 500,
  quota: 20,
  sales_end: "2026-10-12T00:00:00Z",
  position: 0,
};
const now = new Date("2026-10-10T00:00:00Z");

describe("billetterie", () => {
  it("ferme le lot quand son quota est atteint", () => {
    expect(tierAvailability(tier, ev, 20, 20, now)).toMatchObject({
      open: false,
      reason: "Complet",
    });
  });
  it("ferme tout quand l'aforo de l'événement est atteint", () => {
    expect(tierAvailability({ ...tier, quota: null }, ev, 5, 100, now).open).toBe(false);
  });
  it("ferme le lot après la date limite", () => {
    expect(tierAvailability(tier, ev, 0, 0, new Date("2026-10-13T00:00:00Z")).reason).toBe(
      "Ventes closes",
    );
  });
  it("affiche les places restantes du plus petit plafond", () => {
    expect(tierAvailability(tier, ev, 15, 98, now).left).toBe(2);
  });
});

describe("sweat", () => {
  it("suit l'ordre Payé -> En production -> Prêt à retirer", () => {
    expect(nextOrderStatus("paid")).toBe("production");
    expect(nextOrderStatus("production")).toBe("ready");
    expect(nextOrderStatus("collected")).toBeNull();
  });
  it("limite le surnom", () => {
    expect(validateNickname("Juani", 12)).toBeNull();
    expect(validateNickname("UnSurnomBeaucoupTropLong", 12)).not.toBeNull();
    expect(validateNickname("<script>", 12)).not.toBeNull();
  });
});
