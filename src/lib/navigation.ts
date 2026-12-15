import {
  BarChart3,
  BookOpen,
  Calendar,
  Camera,
  ClipboardList,
  House,
  MessageSquare,
  ScanLine,
  Shield,
  ShoppingBag,
  Ticket,
  Vote,
} from "lucide-react";
export const NAV_LINKS = [
  { to: "/", label: "Accueil", icon: House, group: "home" },
  { to: "/evenements", label: "Événements", icon: Calendar, group: "main" },
  { to: "/votes", label: "Votes", icon: Vote, group: "main" },
  { to: "/boutique", quickLabel: "Boutique", label: "Boutique", icon: ShoppingBag, group: "main" },
  { to: "/galerie", quickLabel: "Galerie photos", label: "Galerie", icon: Camera, group: "main" },
  {
    to: "/stats",
    quickLabel: "Chiffres & résultats des Olympiades",
    label: "Stats",
    icon: BarChart3,
    group: "main",
  },
  {
    to: "/ressources",
    quickLabel: "Ressources & Foro Agora Maths",
    label: "Ressources",
    icon: BookOpen,
    group: "community",
  },
  {
    to: "/forum",
    quickLabel: "Forum d’entraide",
    label: "Forum",
    icon: MessageSquare,
    group: "community",
  },
  { to: "/formulaires", label: "Formulaires", icon: ClipboardList, group: "community" },
  { to: "/admin", label: "Admin", icon: Shield, group: "admin" },
  { to: "/admin/scanner", label: "Scanner", icon: ScanLine, group: "admin" },
  { to: "/billets", label: "Mes billets", icon: Ticket, group: "ticket" },
  { to: "/conditions", label: "Conditions", group: "legal", icon: ClipboardList },
  { to: "/confidentialite", label: "Confidentialité", group: "legal", icon: Shield },
] as const;
export const ticketsLink = NAV_LINKS.find((l) => l.group === "ticket")!;
export const adminLink = NAV_LINKS.find((l) => l.to === "/admin")!;

export const quickLinks = NAV_LINKS.filter((l) => "quickLabel" in l);
