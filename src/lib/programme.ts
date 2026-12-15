import { cannesDate, cannesDay } from "./cannes";
export { cannesDate, cannesDay };
import {
  AFTERCLASS_BAL_MASQUE_EVENT_ID as balId,
  AFTERCLASS_BAL_MASQUE_META as bal,
  afterclassEndsAt,
} from "./afterclass";
import type { EventRow } from "./ticketing";

export type AgendaItem = {
  id: string;
  title: string;
  start: string;
  end?: string | undefined;
  location?: string | null | undefined;
  description?: string | null | undefined;
  tentative?: boolean;
  planId?: string;
};

export const campaign: AgendaItem = {
  id: balId,
  title: bal.title,
  start: bal.defaultStartsAt,
  end: bal.defaultEndsAt,
  location: bal.defaultLocation,
  description: bal.subtitle,
};

// Calendrier prévisionnel 26–27. A date without a time is a local, all-day hold.
// Publishing the corresponding event in Supabase supersedes the preview.
const plans = [
  [
    "j100",
    "2027-01-03",
    "Goûter J-100",
    "Un goûter de rentrée pour les 2A avant les concours.",
    /j[ –-]?100|goûter/,
  ],
  [
    "etoiles",
    "2027-01-13",
    "Soirée Des Étoiles",
    "Répétitions et spectacle les 13, 20 et 27 janvier. Le BDE précisera le programme de chaque mercredi.",
    /étoiles|etoiles|\bsde\b/,
  ],
  [
    "etoiles-20",
    "2027-01-20",
    "Soirée Des Étoiles",
    "Deuxième mercredi des répétitions et du spectacle.",
    /étoiles|etoiles|\bsde\b/,
  ],
  [
    "etoiles-27",
    "2027-01-27",
    "Soirée Des Étoiles",
    "Dernier mercredi des répétitions et du spectacle.",
    /étoiles|etoiles|\bsde\b/,
  ],
  [
    "galette",
    "2027-01-14",
    "Galette des Rois",
    "La promo se retrouve autour de la galette.",
    /galette/,
  ],
  [
    "carnaval",
    "2027-02-09",
    "Carnaval & Crêpes",
    "Mardi gras à Stan. Prépare ton déguisement.",
    /carnaval|crêpes/,
  ],
  [
    "valentin",
    "2027-02-15",
    "Saint-Valentin × CPC Stan",
    "Une journée avec le CPC Stan.",
    /valentin/,
  ],
  [
    "ac3",
    "2027-02-18",
    "After-Class #3",
    "La troisième soirée du mandat. Lieu et tarifs à venir.",
    /after[ -]?class.*3/,
  ],
  [
    "olympiades",
    "2027-03-20",
    "Olympiades 1A",
    "Tournoi interclasses des premières années.",
    /olympiades/,
  ],
  [
    "ac4",
    "2027-04-15",
    "After-Class #4 — Spécial 1A",
    "Soirée spéciale premières années.",
    /after[ -]?class.*4/,
  ],
  [
    "bal",
    "2027-06-03",
    "Bal de promo & Certificats",
    "Bal de fin d’année et remise des certificats.",
    /bal de promo|gala/,
  ],
] as const;

export function fromEvent(row: EventRow): AgendaItem {
  return {
    id: row.id,
    title: row.title,
    start: row.starts_at,
    end: afterclassEndsAt(row),
    location: row.location,
    description: row.description,
  };
}

export function isCurrent(item: AgendaItem, now: number) {
  if (item.tentative) return item.start >= cannesDay(now);
  return now < (item.end ? Date.parse(item.end) : Date.parse(item.start) + 6 * 3600_000);
}

export function programme(rows: EventRow[] | undefined, now: number) {
  // SSR and network failure may use the dated campaign. A successful empty response wins.
  const live =
    rows === undefined
      ? [{ ...campaign } as AgendaItem]
      : rows
          .filter((r) => r.published && !r.test_only && Number.isFinite(Date.parse(r.starts_at)))
          .map(fromEvent);
  // Pair nearest dates first so publishing one Wednesday keeps the other two intact.
  const pairs = plans.flatMap(([id, start, , , match]) =>
    live
      .filter((e) => match.test(e.title.toLowerCase()))
      .map((event) => ({
        id,
        event,
        distance: Math.abs(Date.parse(start) - Date.parse(cannesDay(event.start))),
      }))
      .filter((pair) => pair.distance < 28 * 86400_000),
  );
  const replaced = new Set<string>();
  for (const { id, event } of pairs.sort((a, b) => a.distance - b.distance)) {
    if (event.planId || replaced.has(id)) continue;
    event.planId = id;
    replaced.add(id);
  }
  const planned: AgendaItem[] = plans
    .filter(([id]) => !replaced.has(id))
    .map(([id, start, title, description]) => ({ id, start, title, description, tentative: true }));
  return [...live, ...planned]
    .filter((item) => isCurrent(item, now))
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

export function matchesDate(item: AgendaItem, id: string | undefined) {
  return !!id && (item.id === id || item.planId === id);
}

export function eventPath(item: AgendaItem) {
  return item.id === balId ? "/bal-masque" : "/evenements?date=" + encodeURIComponent(item.id);
}

export function eventTime(item: AgendaItem) {
  if (item.tentative) return "Horaire à confirmer";
  const time = (iso: string) =>
    cannesDate(iso, { hour: "2-digit", minute: "2-digit" }).replace(":", "h");
  return time(item.start) + (item.end ? " – " + time(item.end) : "");
}
