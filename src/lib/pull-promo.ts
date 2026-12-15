// Pull de promo form: shared, client-safe config and validation.
export const PULL_PROMO_FORM_ID = "pull-promo-2026";
export const PULL_PROMO_SHEET_ID = "1NlpmmKIepftJEp2iAfXFJQvAMGE99rGFQ60nJ94vnI4";
export const PULL_PROMO_SHEET_URL = `https://docs.google.com/spreadsheets/d/${PULL_PROMO_SHEET_ID}/edit`;
export const PULL_SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const;
export const PULL_CLASSES = [
  "MPSI",
  "PCSI",
  "MP",
  "PSI",
  "ECG1",
  "ECG2",
  "BL1",
  "BL2",
  "STS1",
  "STS2",
] as const;

export type PullPromoOrder = {
  classTrack: string;
  lastName: string;
  firstName: string;
  size: string;
  word: string;
};

/** Returns an error message for the back word, or null when valid. */
export function validatePullWord(word: string): string | null {
  if (!word.trim()) return "Écris le mot pour le dos du pull.";
  return null;
}

export function validatePullOrder(o: PullPromoOrder): Record<string, string> {
  const e: Record<string, string> = {};
  if (!o.classTrack) e["classTrack"] = "Choisis ta classe.";
  if (!o.lastName.trim()) e["lastName"] = "Écris ton nom.";
  if (!o.firstName.trim()) e["firstName"] = "Écris ton prénom.";
  if (!(PULL_SIZES as readonly string[]).includes(o.size)) e["size"] = "Choisis ta taille.";
  const w = validatePullWord(o.word);
  if (w) e["word"] = w;
  return e;
}
