import { cannesDay } from "./cannes";
export interface CountdownParts {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isLive: boolean;
}

export const AFTERCLASS_BAL_MASQUE_EVENT_ID = "cf7be6ee-4ae3-479c-b682-810baf66794c";

export const AFTERCLASS_BAL_MASQUE_META = {
  slug: "afterclass-bal-masque-2026",
  kicker: "Jeudi 17 décembre · Soirée BDE",
  themeBadge: "Thème : Bal Masqué",
  title: "After-Class #2 — Bal Masqué",
  shortTitle: "After-Class · Bal Masqué",
  subtitle:
    "Soirée de fin du premier semestre avant les vacances de Noël. Masque ou tenue de soirée recommandée — réservation nominative et billet QR personnel à l'entrée.",
  defaultStartsAt: "2026-12-17T19:20:00+01:00",
  defaultEndsAt: "2026-12-17T23:30:00+01:00",
  defaultLocation: "Naya Club Cannes",
  defaultCapacity: 300,
  steps: [
    {
      step: "1",
      title: "Réserve ta place",
      detail: "Ton tarif (Adhérent BDE ou Non-adhérent) est détecté automatiquement.",
    },
    {
      step: "2",
      title: "Validation du paiement",
      detail:
        "Dès réception du règlement par le BDE, ton billet passe automatiquement en statut Payé.",
    },
    {
      step: "3",
      title: "QR personnel à l'entrée",
      detail:
        "Ouvre « Mes billets » sur ton téléphone : le QR code fonctionne même sans réseau dans la file.",
    },
  ],
} as const;

export function computeCountdown(targetIso: string, nowMs = Date.now()): CountdownParts {
  const targetMs = new Date(targetIso).getTime();
  const diff = Math.max(0, targetMs - nowMs);
  if (!Number.isFinite(targetMs) || diff <= 0) {
    return { totalMs: 0, days: 0, hours: 0, minutes: 0, seconds: 0, isLive: true };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { totalMs: diff, days, hours, minutes, seconds, isLive: false };
}

export function afterclassEndsAt(event: {
  id?: string | null;
  title?: string | null;
  starts_at?: string | null;
}): string | undefined {
  const { defaultEndsAt } = AFTERCLASS_BAL_MASQUE_META;
  const start = Date.parse(event.starts_at ?? "");
  if (
    !Number.isFinite(start) ||
    cannesDay(start) !== "2026-12-17" ||
    start >= Date.parse(defaultEndsAt)
  )
    return undefined;
  return event.id === AFTERCLASS_BAL_MASQUE_EVENT_ID || /bal\s*masqu/i.test(event.title ?? "")
    ? defaultEndsAt
    : undefined;
}

export async function downloadAfterclassIcs(opts?: {
  title?: string;
  startsAt?: string;
  endsAt?: string;
  location?: string;
  description?: string;
}) {
  const { downloadCalendar } = await import("./calendar");
  const meta = AFTERCLASS_BAL_MASQUE_META;
  const start = opts?.startsAt ?? meta.defaultStartsAt;
  const id = AFTERCLASS_BAL_MASQUE_EVENT_ID;
  downloadCalendar([
    {
      id,
      title: opts?.title ?? meta.title,
      start,
      end: opts?.endsAt ?? afterclassEndsAt({ id, starts_at: start }),
      location: opts?.location ?? meta.defaultLocation,
      description: opts?.description ?? meta.subtitle,
    },
  ]);
}
