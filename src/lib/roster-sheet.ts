/** "BDE 26-27" Google Sheet: one tab per class, columns B..H = Num., Nom, Prénom, Adhère ?, Âge, Genre, Date de naissance. */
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
  "L3",
] as const;

export interface RosterSheetRow {
  class: string;
  last: string;
  first: string;
  adherent: boolean;
  gender: string;
  age: string;
  birthdate: string;
}

const SUMMARY_OR_HEADER_RE =
  /^(total\b|non-?adh[eé]rents?\b|adhesion\b|adh[eé]sion\b|taux\b|nom\b|pr[eé]nom\b|num\.?$)/i;
const PURE_NUMBER_OR_PCT_RE = /^\d+([.,]\d+)?%?$/;

function isValidNameCell(v: string): boolean {
  return Boolean(v) && !PURE_NUMBER_OR_PCT_RE.test(v) && !SUMMARY_OR_HEADER_RE.test(v);
}

/** Normalizes DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, or YYYY-MM-DD to ISO YYYY-MM-DD; returns "" if missing/invalid. */
export function parseBirthdate(raw: string): string {
  const s = (raw ?? "").trim();
  if (!s) return "";
  let year: number;
  let month: number;
  let day: number;
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  const fr = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (fr) {
    day = Number(fr[1]);
    month = Number(fr[2]);
    year = Number(fr[3]);
  } else {
    return "";
  }
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return "";
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return "";
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Keeps numbered student rows, plus unnumbered rows that clearly contain a student's name (skipping headers & summaries). */
export function parseRosterTab(classTrack: string, values: string[][]): RosterSheetRow[] {
  const out: RosterSheetRow[] = [];
  for (const r of values) {
    const [num, last, first, adh, age, gender, birthdate] = r.map((c) => String(c ?? "").trim());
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
      birthdate: parseBirthdate(birthdate ?? ""),
    });
  }
  return out;
}

/** "Non-Stan" tab (formerly "Externes"): guests not schooled at Stanislas. Columns B..G = Num., Nom, Prénom, Âge, Genre, Date de naissance. */
export const EXTERNES_TAB = "Non-Stan";
/** A1 range prefix: hyphenated names must be single-quoted, then URL-encoded. */
export const EXTERNES_RANGE = encodeURIComponent(`'${EXTERNES_TAB}'`);
export const EXTERNAL_CLASS = "EXT";

/** Guests are never adherents and have no class; the last name (or row number) may be blank. */
export function parseExternesTab(values: string[][]): RosterSheetRow[] {
  const out: RosterSheetRow[] = [];
  for (const r of values) {
    const [num, last, first, age, gender, birthdate] = r.map((c) => String(c ?? "").trim());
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
      birthdate: parseBirthdate(birthdate ?? ""),
    });
  }
  return out;
}
