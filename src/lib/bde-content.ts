import { BdeLogoVariant } from "@/components/bde/BdeLogo";

export type StudyTrack =
  "MPSI" | "PCSI" | "MP" | "PSI" | "ECG 1" | "ECG 2" | "BL 1" | "BL 2" | "BTS 1" | "BTS 2";

export interface FeaturedEvent {
  badge: string;
  title: string;
  dateLabel: string;
  hoursLabel: string;
  venueName: string;
  venueAddress: string;
  pricing: {
    label: string;
    price: string;
    details: string;
  }[];
  includes: string[];
  notes: string[];
  ctaLabel: string;
  ctaHref: string;
}

export interface ServiceEntry {
  id: string;
  title: string;
  category: "Vie étudiante" | "Académique" | "Événements" | "Quotidien";
  status: "En ligne" | "En préparation" | "Permanent";
  summary: string;
  ctaLabel: string;
  href: string;
}

export interface QuickResource {
  id: string;
  title: string;
  track: StudyTrack | "Inter-filières";
  type: "Colle" | "Annales" | "Fiche méthode" | "Orientation" | "Vie de campus";
  subject: string;
  updatedAt: string;
  href: string;
}

export interface FeedbackItem {
  id: string;
  topic: "Cantine" | "Salles d'étude" | "Événements" | "Bien-être";
  title: string;
  status: "En cours d'examen" | "Transmis à la direction" | "Planifié";
  summary: string;
  updatedAt: string;
}

export interface MandateAction {
  id: string;
  pole: string;
  title: string;
  cadence: string;
  description: string;
}

export interface MandateCalendarEntry {
  id: string;
  date: string;
  title: string;
  category: "Sport" | "Soirée" | "Campus" | "Gala";
  status: "Terminé" | "En cours" | "À venir";
  detail: string;
}

export const allTracks: StudyTrack[] = [
  "MPSI",
  "PCSI",
  "MP",
  "PSI",
  "ECG 1",
  "ECG 2",
  "BL 1",
  "BL 2",
  "BTS 1",
  "BTS 2",
];

export const bdeHeaderMeta = {
  school: "Institution Stanislas Cannes — Enseignement supérieur",
  mandate: "Bureau des Étudiants 2026–2027",
  tagline: "Soirées, votes, ressources et vie de campus.",
  logoVariant: "color-light-bg" as BdeLogoVariant,
};

export const featuredEvent: FeaturedEvent = {
  badge: "Événement majeur • Samedi 21 novembre",
  title: "Olympiades 2e Année — Inter-Filières",
  dateLabel: "Samedi 21 novembre 2026",
  hoursLabel: "13h30 – 19h00 (Fin impérative à 19h00)",
  venueName: "Complexe Sportif Stanislas Cannes",
  venueAddress:
    "Piste, 2 terrains Volley, 2 terrains Basket (provisoire), 2 terrains Foot éclairés & Corde",
  pricing: [
    {
      label: "Accueil, brief & Relais",
      price: "13h30 / 13h50",
      details:
        "Pointage des 5 filières (BTS, BL, MPSI, PCSI, ECG) et rappel des règles à 13h30, puis course de relais à 13h50.",
    },
    {
      label: "Comptage & remise des prix",
      price: "18h20 – 19h00",
      details:
        "Table de marque de 18h20 à 18h35, puis remise des prix de 18h35 à 19h00 (fin impérative à 19h00).",
    },
  ],
  includes: [
    "5 filières 2A (BTS, BL, MPSI, PCSI, ECG — 160 étudiants)",
    "5 épreuves : Relais (13h50, 2F+2G), Volley (14h00, 2 terrains), Basket (15h15, 2 terrains provisoire), Foot (16h30, 5v5 sur 2 terrains éclairés), Tir à la corde (17h45, 20 duels 4F+4G)",
    "Barème : Poules 3/1/0 · Finales Volley/Basket/Foot +3 bonus · Relais 6/4/3/2/1 (départage les égalités) · Tir à la corde 1 pt/duel gagné",
  ],
  notes: [
    "Bénévoles sur /formulaires/benevoles (min. 4 bénévoles dont 2 arbitres toute la journée). Compositions des équipes annoncées à l'arbitre avant le coup d'envoi (/formulaires/capitaines facultatif).",
    "Basket (15h15) : le format exact sur les deux terrains (5v5 & 4v4) est encore en cours de confirmation.",
  ],
  ctaLabel: "Scores live & Formulaires Olympiades",
  ctaHref: "/evenements",
};

export const mandateCalendar: MandateCalendarEntry[] = [
  {
    id: "cal-afterclass-1",
    date: "15 oct. 2026",
    title: "After-Class #1 — Naya Club",
    category: "Soirée",
    status: "Terminé",
    detail:
      "Thème Halloween & Jazz · Entrées 19h20–20h00 • Naya Club, 15 Rue des Frères Pradignac, Cannes",
  },
  {
    id: "cal-elegance",
    date: "5 nov. 2026",
    title: "Journée de l'Élégance",
    category: "Campus",
    status: "Terminé",
    detail: "Tenue élégante sur le campus & photobooth en salle L001 (sans classement)",
  },
  {
    id: "cal-passation",
    date: "9 nov. 2026",
    title: "Passation BDE",
    category: "Campus",
    status: "Terminé",
    detail: "Passation officielle du mandat 2026–2027 en salle Chaminade",
  },
  {
    id: "cal-olympiades-2a",
    date: "21 nov. 2026",
    title: "Olympiades 2e Année",
    category: "Sport",
    status: "À venir",
    detail:
      "BTS, BL, MPSI, PCSI, ECG • Relais (13h50), Volley (14h00), Basket (15h15 provisoire), Foot (16h30), Tir à la corde (17h45) · 13h30 – 19h00",
  },
  {
    id: "cal-pulls",
    date: "Nov. – Déc. 2026",
    title: "Pulls de Promo Stanislas",
    category: "Campus",
    status: "En cours",
    detail: "Précommandes ouvertes sur l'onglet Boutique",
  },
  {
    id: "cal-sapin",
    date: "2 déc. 2026",
    title: "Goûter & Sapin de Noël",
    category: "Campus",
    status: "À venir",
    detail: "Après-midi détente inter-filières",
  },
  {
    id: "cal-afterclass-2",
    date: "17 déc. 2026",
    title: "After-Class #2 — Fin de Semestre",
    category: "Soirée",
    status: "À venir",
    detail: "Veille des vacances de Noël",
  },
  {
    id: "cal-j100",
    date: "3 janv. 2027",
    title: "Goûter J-100 Concours",
    category: "Campus",
    status: "À venir",
    detail: "Soutien aux 2e années avant les écrits",
  },
  {
    id: "cal-sde",
    date: "13, 20, 27 janv. 2027",
    title: "Soirée Des Étoiles (SDE)",
    category: "Gala",
    status: "À venir",
    detail: "Cycles de conférences et gala caritatif",
  },
  {
    id: "cal-olympiades-1a",
    date: "20 mars 2027",
    title: "Olympiades 1re Année",
    category: "Sport",
    status: "À venir",
    detail: "MPSI, PCSI, ECG1, BL1, STS1",
  },
  {
    id: "cal-bal",
    date: "3 juin 2027",
    title: "Bal de Promo & Certificats",
    category: "Gala",
    status: "À venir",
    detail: "Clôture annuelle Prepa & BTS",
  },
];

export const serviceDirectory: ServiceEntry[] = [
  {
    id: "srv-foro-agora",
    title: "Foro Agora — Maths Sup / Spé",
    category: "Académique",
    status: "Permanent",
    summary: "Cours, exercices corrigés, DM et programmes de colles pour MPSI, PCSI, MP et PSI.",
    ctaLabel: "Ouvrir Foro Agora",
    href: "https://foro-agora.pages.dev",
  },
  {
    id: "srv-olympiades",
    title: "Olympiades 2A & Formulaires",
    category: "Événements",
    status: "En ligne",
    summary:
      "Classement en direct, planning (Relais 13h50, Volley 14h00, Basket 15h15 provisoire, Foot 16h30, Corde 17h45) et formulaires.",
    ctaLabel: "Accéder aux Olympiades",
    href: "/evenements",
  },
  {
    id: "srv-sweat",
    title: "Boutique — Pulls de Promo",
    category: "Vie étudiante",
    status: "En ligne",
    summary: "Précommande du sweat officiel Stanislas 2026–2027 par taille et coloris.",
    ctaLabel: "Commander un sweat",
    href: "/boutique",
  },
  {
    id: "srv-sondages",
    title: "Votes & Consultations",
    category: "Quotidien",
    status: "En ligne",
    summary: "Sondages officiels réservés aux étudiants vérifiés.",
    ctaLabel: "Voter",
    href: "/votes",
  },
];

export const quickResources: QuickResource[] = [
  {
    id: "res-1",
    title: "Intégration généralisée — Exercices corrigés",
    track: "MP",
    type: "Colle",
    subject: "Mathématiques",
    updatedAt: "Nov. 2026",
    href: "https://foro-agora.pages.dev",
  },
  {
    id: "res-2",
    title: "Algèbre linéaire & Polynômes — Banque d'exercices",
    track: "MPSI",
    type: "Colle",
    subject: "Mathématiques",
    updatedAt: "Nov. 2026",
    href: "https://foro-agora.pages.dev",
  },
  {
    id: "res-3",
    title: "Thermodynamique — Bilan enthalpique & machines thermiques",
    track: "PCSI",
    type: "Fiche méthode",
    subject: "Physique-Chimie",
    updatedAt: "Nov. 2026",
    href: "/ressources",
  },
  {
    id: "res-4",
    title: "Convertisseurs statiques & Asservissements — Synthèse",
    track: "PSI",
    type: "Fiche méthode",
    subject: "SII / Physique",
    updatedAt: "Nov. 2026",
    href: "/ressources",
  },
  {
    id: "res-5",
    title: "Macroéconomie — Modèle IS-LM & politiques conjoncturelles",
    track: "ECG 2",
    type: "Annales",
    subject: "ESH / Géopolitique",
    updatedAt: "Nov. 2026",
    href: "/ressources",
  },
  {
    id: "res-6",
    title: "Méthodologie de la dissertation HGG / ESH",
    track: "ECG 1",
    type: "Fiche méthode",
    subject: "Histoire-Géographie",
    updatedAt: "Nov. 2026",
    href: "/ressources",
  },
  {
    id: "res-7",
    title: "Sociologie & Économie — Corpus de textes Khâgne B/L",
    track: "BL 2",
    type: "Colle",
    subject: "Sciences sociales",
    updatedAt: "Nov. 2026",
    href: "/ressources",
  },
  {
    id: "res-8",
    title: "Organisation du travail en Hypokhâgne B/L",
    track: "BL 1",
    type: "Orientation",
    subject: "Méthodologie",
    updatedAt: "Nov. 2026",
    href: "/ressources",
  },
  {
    id: "res-9",
    title: "Droit civil — Fiches de révision contrats & responsabilité",
    track: "BTS 1",
    type: "Fiche méthode",
    subject: "Culture juridique",
    updatedAt: "Nov. 2026",
    href: "/ressources",
  },
  {
    id: "res-10",
    title: "Dossier professionnel & préparation aux oraux BTS",
    track: "BTS 2",
    type: "Orientation",
    subject: "Épreuves professionnelles",
    updatedAt: "Nov. 2026",
    href: "/ressources",
  },
  {
    id: "res-11",
    title: "Dossier complet Olympiades 2A — Règlement & Planning",
    track: "Inter-filières",
    type: "Vie de campus",
    subject: "BDE Stanislas",
    updatedAt: "Nov. 2026",
    href: "/evenements",
  },
];

export const openFeedback: FeedbackItem[] = [
  {
    id: "fb-1",
    topic: "Événements",
    title: "Organisation des Olympiades 2A (21 novembre)",
    status: "Planifié",
    summary:
      "Programmation 13h30–19h00 calée (Relais, Volley 2 terrains, Foot 5v5 2 terrains éclairés, Tir à la corde 20 duels) ; format 2 terrains du Basket en cours de confirmation.",
    updatedAt: "Nov. 2026",
  },
  {
    id: "fb-2",
    topic: "Salles d'étude",
    title: "Créneaux d'accès aux salles de travail en soirée",
    status: "En cours d'examen",
    summary: "Recensement des besoins par classe pour les révisions de concours et DS.",
    updatedAt: "Nov. 2026",
  },
  {
    id: "fb-3",
    topic: "Cantine",
    title: "Restauration du midi : temps d'attente, cuisson, portions et prix",
    status: "Transmis à la direction",
    summary:
      "Demande de réunion transmise par les délégués à la direction et aux responsables de la restauration.",
    updatedAt: "Nov. 2026",
  },
];

export const mandateActions: MandateAction[] = [
  {
    id: "act-sport",
    pole: "Sport & Olympiades",
    title: "Tournois inter-filières 2A (21 nov.) et 1A (20 mars)",
    cadence: "Semestriel",
    description:
      "Compétitions multi-sports sur le complexe sportif avec arbitrage neutre et classement en direct.",
  },
  {
    id: "act-soirees",
    pole: "Événements",
    title: "After-Class & Soirée Des Étoiles",
    cadence: "Bimestriel",
    description:
      "4 After-Class sur l'année, Soirée Des Étoiles en janvier et Bal de Promo le 3 juin.",
  },
  {
    id: "act-entraide",
    pole: "Académique",
    title: "Continuité avec Foro Agora & Annales",
    cadence: "Continu",
    description:
      "Centralisation des annales, colloscopes et fiches de révision pour les 10 classes.",
  },
  {
    id: "act-ecoute",
    pole: "Vie de campus",
    title: "Formulaires, boutique & baromètre bien-être",
    cadence: "Hebdomadaire",
    description: "Consultations rapides, suivi de la charge de travail et précommandes de promo.",
  },
];
