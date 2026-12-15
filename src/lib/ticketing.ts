import { CANNES_TZ } from "./cannes";
export type PublicTicket = {
  ticket_id: string;
  status: "paid" | "used";
  used_at: string | null;
  token: string;
  event_title: string;
  event_starts_at: string;
  event_location: string | null;
  tier_name: string;
  price_cents: number;
  holder_name: string | null;
  class_track: string | null;
};

export type EventRow = {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  starts_at: string;
  capacity: number | null;
  published: boolean;
  test_only?: boolean;
};
export type TierEligibility = "all" | "adherent" | "non_adherent";
export type TierRow = {
  id: string;
  event_id: string;
  name: string;
  price_cents: number;
  quota: number | null;
  sales_end: string | null;
  position: number;
  eligibility?: TierEligibility;
};
/** The bureau creates complimentary invitations separately from self-service bookings. */
export function publicTier(tier: TierRow) {
  return !(tier.price_cents === 0 && /^invitation\s+bureau\s+bde$/i.test(tier.name.trim()));
}
export type TicketStatus = "reserved" | "paid" | "used" | "cancelled";
export type PaymentMethod = "online" | "cash" | "free";
export type TicketRow = {
  test_only?: boolean;
  id: string;
  event_id: string;
  tier_id: string;
  user_id: string | null;
  status: TicketStatus;
  created_at: string;
  paid_at: string | null;
  used_at: string | null;
  payment_ref?: string | null;
  payment_method?: PaymentMethod | null;
  collected_by?: string | null;
  guest_first_name?: string | null;
  guest_last_name?: string | null;
  guest_email?: string | null;
  guest_class_track?: string | null;
  guest_age?: number | null;
  guest_adherent?: boolean | null;
  confirmation_sent_at?: string | null;
  reminder_sent_at?: string | null;
};
export type HoodieProduct = {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  sizes: string[];
  colors: string[];
  nickname_max: number;
  active: boolean;
};
export type OrderStatus =
  "pending_payment" | "paid" | "production" | "ready" | "collected" | "cancelled";
export type HoodieOrderRow = {
  id: string;
  product_id: string;
  user_id: string;
  size: string;
  color: string | null;
  nickname: string | null;
  status: OrderStatus;
  created_at: string;
};

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  reserved: "Paiement en attente",
  paid: "Payé",
  used: "Utilisé",
  cancelled: "Annulé",
};

export const ORDER_STEPS: { status: OrderStatus; label: string }[] = [
  { status: "pending_payment", label: "Paiement en attente" },
  { status: "paid", label: "Payé" },
  { status: "production", label: "En production" },
  { status: "ready", label: "Prêt à retirer" },
  { status: "collected", label: "Retiré" },
];
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  ...Object.fromEntries(ORDER_STEPS.map((s) => [s.status, s.label])),
  cancelled: "Annulé",
} as Record<OrderStatus, string>;

export function nextOrderStatus(s: OrderStatus): OrderStatus | null {
  const i = ORDER_STEPS.findIndex((x) => x.status === s);
  return i >= 0 && i < ORDER_STEPS.length - 1 ? ORDER_STEPS[i + 1]!.status : null;
}

export function formatPrice(cents: number) {
  if (cents === 0) return "Gratuit";
  return (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
}

export const NICKNAME_RE = /^[A-Za-z0-9À-ÿ .'-]+$/;
export function validateNickname(value: string, max: number): string | null {
  const v = value.trim();
  if (!v) return null;
  if (v.length > max) return `${max} caractères maximum.`;
  if (!NICKNAME_RE.test(v))
    return "Lettres, chiffres, espaces, point, apostrophe et tiret uniquement.";
  return null;
}

export const TIER_ELIGIBILITY_LABEL: Record<TierEligibility, string> = {
  all: "Ouvert à tous",
  adherent: "Adhérents BDE uniquement",
  non_adherent: "Non-adhérents uniquement",
};

export type TierAvailability = {
  open: boolean;
  reason?: string;
  left: number | null;
  eligible: boolean;
};
export function tierAvailability(
  tier: TierRow,
  event: EventRow,
  tierTaken: number,
  eventTaken: number,
  now = new Date(),
  isAdherent?: boolean | null,
): TierAvailability {
  const elig = tier.eligibility ?? "all";
  const eligible =
    isAdherent == null
      ? true
      : elig === "all"
        ? true
        : elig === "adherent"
          ? isAdherent === true
          : isAdherent === false;

  if (new Date(event.starts_at) < now)
    return { open: false, reason: "Événement passé", left: 0, eligible };
  if (tier.sales_end && new Date(tier.sales_end) < now)
    return { open: false, reason: "Ventes closes", left: 0, eligible };
  const eventLeft = event.capacity == null ? null : event.capacity - eventTaken;
  const tierLeft = tier.quota == null ? null : tier.quota - tierTaken;
  const left =
    eventLeft == null ? tierLeft : tierLeft == null ? eventLeft : Math.min(eventLeft, tierLeft);
  if (left != null && left <= 0) return { open: false, reason: "Complet", left: 0, eligible };
  if (!eligible) {
    return {
      open: false,
      reason:
        elig === "adherent"
          ? "Réservé aux adhérents BDE"
          : "Tu bénéficies déjà du tarif Adhérent BDE",
      left,
      eligible: false,
    };
  }
  return { open: true, left, eligible: true };
}

const ERRORS: Record<string, string> = {
  NOT_APPROVED: "Ton compte doit être validé par le BDE.",
  ADHERENT_ONLY: "Ce tarif est réservé aux adhérents BDE.",
  USE_ADHERENT_TIER: "Tu es adhérent BDE : sélectionne le tarif Adhérent !",
  EVENT_FULL: "L'événement est complet.",
  TIER_FULL: "Ce tarif est épuisé.",
  TIER_CLOSED: "Les ventes de ce tarif sont closes.",
  EVENT_PAST: "L'événement est passé.",
  ALREADY_HAS_TICKET: "Tu as déjà un billet pour cet événement.",
};
export function ticketError(message: string) {
  const key = Object.keys(ERRORS).find((k) => message.includes(k));
  return key ? ERRORS[key]! : "Action impossible, réessaie.";
}

/** Lit un xlsx/csv et renvoie les emails trouvés dans une colonne « email »/« mail ». */
export async function readPaidEmails(file: File): Promise<Set<string>> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await file.arrayBuffer());
  const out = new Set<string>();
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name]!);
    for (const row of rows)
      for (const [k, v] of Object.entries(row))
        if (/mail/i.test(k) && typeof v === "string" && v.includes("@"))
          out.add(v.trim().toLowerCase());
  }
  return out;
}

export function formatEventDate(iso: string, endsAt?: string | null) {
  const base = new Date(iso).toLocaleString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: CANNES_TZ,
  });
  if (!endsAt) return base;
  const endDate = new Date(endsAt);
  if (Number.isNaN(endDate.getTime())) return base;
  const endTime = endDate.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: CANNES_TZ,
  });
  return `${base} – ${endTime}`;
}
