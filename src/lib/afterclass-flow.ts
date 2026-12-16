import type { TierRow } from "./ticketing";

/** Class choices on the quick sign-up. Values are the roster codes from the BDE 26-27 Sheet. */
export const CLASS_OPTIONS: { value: string; label: string }[] = [
  { value: "MPSI", label: "MPSI" },
  { value: "PCSI", label: "PCSI" },
  { value: "MP", label: "MP" },
  { value: "PSI", label: "PSI" },
  { value: "ECG1", label: "ECG 1" },
  { value: "ECG2", label: "ECG 2" },
  { value: "BL1", label: "BL 1" },
  { value: "BL2", label: "BL 2" },
  { value: "STS1", label: "BTS 1" },
  { value: "STS2", label: "BTS 2" },
  { value: "L3", label: "L3" },
  { value: "EXT", label: "Pas à Stanislas" },
];

/** Display name of a class code; guests ("EXT") show as Non-Stan. */
export function classLabel(raw: string | null | undefined): string {
  if (!raw) return "";
  const code = toClassOption(raw);
  return code === "EXT" ? "Non-Stan" : (CLASS_OPTIONS.find((o) => o.value === code)?.label ?? raw);
}

/** Maps any stored class spelling ("ECG 1", "BTS 2"…) to a dropdown value, or "". */
export function toClassOption(raw: string | null | undefined): string {
  const v = (raw ?? "").toUpperCase().replace(/\s+/g, "").replace(/^BTS/, "STS");
  if (["NON-STAN", "NONSTAN", "PASÀSTANISLAS"].includes(v)) return "EXT";
  const code = v.replace(/^STS-?([12])-?MCO$/, "STS$1");
  return CLASS_OPTIONS.some((o) => o.value === code) ? code : "";
}

/** The tier a student pays: adherent price for adherents, otherwise the non-adherent one. */
export function pickTier(tiers: TierRow[], isAdherent: boolean): TierRow | undefined {
  const wanted = isAdherent ? "adherent" : "non_adherent";
  return tiers.find((t) => t.eligibility === wanted) ?? tiers.find((t) => t.eligibility === "all");
}

/** Splits a Google display name when given/family names are missing. */
export function splitGoogleName(meta: Record<string, unknown> | undefined): {
  first: string;
  last: string;
} {
  const given = typeof meta?.["given_name"] === "string" ? (meta["given_name"] as string) : "";
  const family = typeof meta?.["family_name"] === "string" ? (meta["family_name"] as string) : "";
  if (given || family) return { first: given, last: family };
  const full = typeof meta?.["full_name"] === "string" ? (meta["full_name"] as string).trim() : "";
  const i = full.indexOf(" ");
  return i > 0 ? { first: full.slice(0, i), last: full.slice(i + 1) } : { first: full, last: "" };
}
