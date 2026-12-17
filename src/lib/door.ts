import { classLabel } from "./afterclass-flow";
export type ScanResult = {
  result: "valid" | "used" | "unpaid" | "invalid" | "expired" | "error";
  ticket_id?: string;
  name?: string;
  class_track?: string;
  tier?: string;
  event?: string;
  event_id?: string;
  used_at?: string;
  age?: number | null;
  gender?: string | null;
  /** Set by private.check_in when the event refuses this person (docs/sql/non-stan-door.sql). */
  blocked?: string | null;
};

/** Non-Stan guest refused at the door: the scan comes back "invalid" with blocked = "non_stan". */
export const isNonStanRefused = (r: Pick<ScanResult, "blocked">) => r.blocked === "non_stan";

export type CheckinRow = {
  ticket_id: string;
  status: string;
  name: string | null;
  class_track: string | null;
  age: number | null;
  gender: string | null;
  adherent: boolean | null;
  tier: string | null;
  price_cents: number | null;
  paid_at: string | null;
  used_at: string | null;
  scanned_by: string | null;
  method: string | null;
};

export const doorFilters = [
  ["used", "Entrés"],
  ["paid", "Payés à venir"],
  ["reserved", "Réservés"],
  ["all", "Tous"],
] as const;
export type DoorFilter = (typeof doorFilters)[number][0];

type Entry = {
  status: string;
  name: string | null;
  class_track: string | null;
  used_at: string | null;
};

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}
export function filterEntries<T extends Entry>(entries: T[], filter: DoorFilter, search: string) {
  const terms = search.split(/\s+/).map(normalize);
  return entries.filter((entry) => {
    if (filter !== "all" && entry.status !== filter) return false;
    const haystack = normalize(
      (entry.name ?? "") + " " + classLabel(entry.class_track) + " " + (entry.class_track ?? ""),
    );
    return terms.every((t) => haystack.includes(t));
  });
}

export function doorSummary(entries: Entry[], now: number) {
  const arrived = entries.filter((e) => e.status === "used");
  const expected = entries.filter((e) => e.status === "paid").length;
  const recent = arrived.filter((e) => {
    const delta = now - Date.parse(e.used_at ?? "");
    return delta >= 0 && delta < 15 * 60 * 1000;
  }).length;
  return { arrived: arrived.length, expected, recent, total: arrived.length + expected };
}
