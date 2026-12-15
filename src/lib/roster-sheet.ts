/** "BDE 26-27" Google Sheet: one tab per class, columns B..G = Num., Nom, Prénom, Adhère ?, Âge, Genre. */
export const ROSTER_SHEET_ID = "18WhBn5rUYZ45KEEalVy1U1a6xUmpzJGuXxjXujXwQHM";
export const ROSTER_CLASS_TABS = [
  "BL1",
  "BL2",
  "ECG1",
  "ECG2",
  "MP",
  "MPSI",
  "PCSI",
  "PSI",
  "STS1",
  "STS2",
] as const;

export interface RosterSheetRow {
  class: string;
  last: string;
  first: string;
  adherent: boolean;
  gender: string;
  age: string;
}

const SUMMARY_OR_HEADER_RE =
  /^(total\b|non-?adh[eé]rents?\b|adhesion\b|adh[eé]sion\b|taux\b|nom\b|pr[eé]nom\b|num\.?$)/i;
const PURE_NUMBER_OR_PCT_RE = /^\d+([.,]\d+)?%?$/;

function isValidNameCell(v: string): boolean {
  return Boolean(v) && !PURE_NUMBER_OR_PCT_RE.test(v) && !SUMMARY_OR_HEADER_RE.test(v);
}

/** Keeps numbered student rows, plus unnumbered rows that clearly contain a student's name (skipping headers & summaries). */
export function parseRosterTab(classTrack: string, values: string[][]): RosterSheetRow[] {
  const out: RosterSheetRow[] = [];
  for (const r of values) {
    const [num, last, first, adh, age, gender] = r.map((c) => String(c ?? "").trim());
    const numbered = Boolean(num && /^\d+$/.test(num));
    if (numbered) {
      if (!last || !first) continue;
    } else {
      if (num || !isValidNameCell(last ?? "") || !isValidNameCell(first ?? "")) continue;
    }
    out.push({
      class: classTrack,
      last: last!,
      first: first!,
      adherent: (adh ?? "").toLowerCase() === "oui",
      gender: gender === "F" ? "F" : "M",
      age: /^\d+$/.test(age ?? "") ? (age as string) : "",
    });
  }
  return out;
}

/** "Non-Stan" tab (formerly "Externes"): guests not schooled at Stanislas. Columns B..F = Num., Nom, Prénom, Âge, Genre. */
export const EXTERNES_TAB = "Non-Stan";
/** A1 range prefix: hyphenated names must be single-quoted, then URL-encoded. */
export const EXTERNES_RANGE = encodeURIComponent(`'${EXTERNES_TAB}'`);
export const EXTERNAL_CLASS = "EXT";

/** Guests are never adherents and have no class; the last name (or row number) may be blank. */
export function parseExternesTab(values: string[][]): RosterSheetRow[] {
  const out: RosterSheetRow[] = [];
  for (const r of values) {
    const [num, last, first, age, gender] = r.map((c) => String(c ?? "").trim());
    const numbered = Boolean(num && /^\d+$/.test(num));
    if (numbered) {
      if (!first) continue;
    } else {
      if (num || !isValidNameCell(first ?? "") || (last && SUMMARY_OR_HEADER_RE.test(last)))
        continue;
    }
    out.push({
      class: EXTERNAL_CLASS,
      last: last ?? "",
      first: first!,
      adherent: false,
      gender: gender === "F" || gender === "M" ? gender : "",
      age: /^\d+$/.test(age ?? "") ? (age as string) : "",
    });
  }
  return out;
}
