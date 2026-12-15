export const CANNES_TZ = "Europe/Paris" as const;

export function cannesDate(iso: string | number | Date, options: Intl.DateTimeFormatOptions) {
  return new Date(iso).toLocaleString("fr-FR", { ...options, timeZone: CANNES_TZ });
}

export function cannesDay(value: string | number | Date) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString("sv-SE", { timeZone: CANNES_TZ })
    : "";
}
