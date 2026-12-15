import type {
  Filiere2ACode,
  OlympiadesLiveState,
  OlympiadesMatch,
  OlympiadesSportCode,
} from "@/lib/olympiades";

/** Smallest group shown publicly when a breakdown could identify someone. */
export const MIN_GROUP = 5;

export interface PublicStats {
  generated_at: string;
  members: {
    approved: number;
    pending: number;
    adherents: number;
    by_track: { track: string; count: number }[];
  };
  polls: {
    id: string;
    title: string;
    created_at: string;
    closed: boolean;
    public_results: boolean;
    responses: number;
    options: { label: string; votes: number }[] | null;
    by_track: { track: string; count: number }[];
  }[];
  events: {
    title: string;
    starts_at: string;
    capacity: number | null;
    reserved: number;
    paid: number;
    scanned: number;
    tiers: { name: string; price_cents: number; quota: number | null; sold: number }[];
  }[];
  shop: {
    orders: number;
    by_status: Record<string, number>;
    by_size: Record<string, number>;
    by_color: Record<string, number>;
  };
  wellbeing: { week: string; avg: number | null; count: number }[];
  resources: {
    total: number;
    by_track: Record<string, number>;
    by_subject: Record<string, number>;
  };
  forum: { total: number; anonymous: number; by_week: { week: string; count: number }[] };
}

/** Percentage rounded to one decimal; null when the base is zero. */
export function rate(part: number, total: number | null | undefined): number | null {
  if (!total || total <= 0) return null;
  return Math.round((part / total) * 1000) / 10;
}

/** Hide counts below the anonymity threshold. */
export function safeCount(n: number, min = MIN_GROUP): number | null {
  return n >= min ? n : null;
}

export function entriesSorted(rec: Record<string, number>): { key: string; value: number }[] {
  return Object.entries(rec)
    .map(([key, value]) => ({ key, value }))
    .sort((a, b) => b.value - a.value);
}

export interface TeamRecord {
  team: Filiere2ACode;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  scored: number;
  conceded: number;
}

export function playedMatches(state: OlympiadesLiveState): OlympiadesMatch[] {
  return state.matches.filter((m) => m.status === "completed");
}

/** Win / draw / loss record of each filière across every completed match. */
export function teamRecords(state: OlympiadesLiveState, teams: Filiere2ACode[]): TeamRecord[] {
  const map = new Map<Filiere2ACode, TeamRecord>(
    teams.map((t) => [
      t,
      { team: t, played: 0, won: 0, drawn: 0, lost: 0, scored: 0, conceded: 0 },
    ]),
  );
  for (const m of playedMatches(state)) {
    const a = map.get(m.teamA);
    const b = map.get(m.teamB);
    if (!a || !b) continue;
    a.played++;
    b.played++;
    a.scored += m.scoreA;
    a.conceded += m.scoreB;
    b.scored += m.scoreB;
    b.conceded += m.scoreA;
    if (m.scoreA > m.scoreB) {
      a.won++;
      b.lost++;
    } else if (m.scoreA < m.scoreB) {
      b.won++;
      a.lost++;
    } else {
      a.drawn++;
      b.drawn++;
    }
  }
  return [...map.values()].sort(
    (x, y) => y.won - x.won || y.scored - y.conceded - (x.scored - x.conceded),
  );
}

/** Largest score gap among completed matches, optionally for one sport. */
export function biggestWin(
  state: OlympiadesLiveState,
  sport?: OlympiadesSportCode,
): OlympiadesMatch | null {
  let best: OlympiadesMatch | null = null;
  for (const m of playedMatches(state)) {
    if (sport && m.sport !== sport) continue;
    if (!best || Math.abs(m.scoreA - m.scoreB) > Math.abs(best.scoreA - best.scoreB)) best = m;
  }
  return best && best.scoreA !== best.scoreB ? best : null;
}

export function matchProgress(state: OlympiadesLiveState, sport?: OlympiadesSportCode) {
  const list = sport ? state.matches.filter((m) => m.sport === sport) : state.matches;
  return {
    total: list.length,
    completed: list.filter((m) => m.status === "completed").length,
    live: list.filter((m) => m.status === "live").length,
  };
}

/** French-formatted percentage, "—" when unknown. */
export function pct(v: number | null): string {
  return v === null ? "—" : `${v.toLocaleString("fr-FR")} %`;
}
