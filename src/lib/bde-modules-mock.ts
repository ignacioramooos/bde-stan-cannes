// Données de démo typées : synchronisées avec Supabase
export type Track =
  "MPSI" | "PCSI" | "MP" | "PSI" | "ECG 1" | "ECG 2" | "BL 1" | "BL 2" | "BTS 1" | "BTS 2";

export const tracks: Track[] = [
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

export const subjects = [
  "Mathématiques",
  "Physique",
  "Chimie",
  "SI",
  "Informatique",
  "Français/Philo",
  "Anglais",
] as const;
export type Subject = (typeof subjects)[number];

export type PollOptionData = { id: string; label: string; votes: number };
export type PollData = {
  id: string;
  title: string;
  description: string;
  publicResults: boolean;
  isClosed?: boolean;
  closedAt?: string | null;
  options: PollOptionData[];
};

export const mockPolls: PollData[] = [
  {
    id: "ee28de7b-92f9-4205-8e0b-d7400c39a5aa",
    title: "Quel thème pour l'after class du jeudi 15 octobre ?",
    description: "Scrutin clôturé par le bureau du BDE. Résultats définitifs ci-dessous.",
    publicResults: true,
    isClosed: true,
    closedAt: "2026-10-13T21:34:27Z",
    options: [
      { id: "halloween", label: "Halloween", votes: 1 },
      { id: "jazz-club", label: "Jazz Club", votes: 7 },
    ],
  },
];

export type Voter = { name: string; track: Track; member: boolean; vote: string };
export const mockVoters: Voter[] = [];

export type WellbeingPoint = { week: string; score: number };
export const mockWellbeing: WellbeingPoint[] = [];

export type ForumPost = {
  id: string;
  author: string;
  track: Track;
  createdAt: string;
  content: string;
  comments: number;
  anonymous: boolean;
};

export const mockPosts: ForumPost[] = [];

export type GalleryImage = { id: string; url: string; description: string };

// Aucune photo stock/inventée : le BDE utilise son dossier Google Drive officiel.
export const mockGallery: GalleryImage[] = [];

export type Resource = {
  id: string;
  name: string;
  uploadedBy: string;
  date: string;
  track: Track;
  subject: Subject;
  url: string;
};

export const mockResources: Resource[] = [];

export type HoodieOrder = {
  name: string;
  track: Track;
  member: boolean;
  size: string;
  price: number;
};
export const mockHoodieOrders: HoodieOrder[] = [];

export type AdminMetrics = { members: number; funds: number; activePolls: number };
export const mockMetrics: AdminMetrics = { members: 0, funds: 0, activePolls: 1 };
