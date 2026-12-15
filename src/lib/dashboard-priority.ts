export type BentoBlockId =
  "olympiades" | "afterclass" | "poll" | "next_event" | "wellbeing" | "reperes";

export interface BentoBlockConfig {
  id: BentoBlockId;
  label: string;
  priority: number;
  column: "main" | "sidebar";
  description?: string;
}

export const DEFAULT_BENTO_BLOCK_CONFIGS: Record<BentoBlockId, BentoBlockConfig> = {
  olympiades: {
    id: "olympiades",
    label: "Olympiades 2e Année — Scores Live & Formulaires",
    priority: 110,
    column: "main",
    description: "Classement live des 5 filières 2A (BTS, BL, MPSI, PCSI, ECG) et formulaires.",
  },
  afterclass: {
    id: "afterclass",
    label: "Olympiades 2e Année & Événements",
    priority: 100,
    column: "main",
    description:
      "Scores en direct, planning et inscriptions Bénévoles 1A / Capitaines 2A (facultatif).",
  },
  next_event: {
    id: "next_event",
    label: "Prochain Rendez-vous & Export Calendrier",
    priority: 85,
    column: "sidebar",
    description: "Carte synthétique du prochain événement et téléchargement .ics.",
  },
  wellbeing: {
    id: "wellbeing",
    label: "Pouls de la Semaine",
    priority: 65,
    column: "sidebar",
    description: "Baromètre anonyme hebdomadaire des classes.",
  },
  reperes: {
    id: "reperes",
    label: "Repères BDE Stanislas",
    priority: 50,
    column: "sidebar",
    description: "Consignes Olympiades 2A et boutique.",
  },
  poll: {
    id: "poll",
    label: "Consultations Étudiantes",
    priority: 40,
    column: "main",
    description: "Votes et scrutins des promotions.",
  },
};

export function sortBlocksByPriority<T extends { priority: number }>(blocks: T[]): T[] {
  return [...blocks].sort((a, b) => b.priority - a.priority);
}
