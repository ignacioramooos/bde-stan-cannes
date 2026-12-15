import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, type LegalSection } from "@/components/bde/LegalPage";

const T = "Conditions d'utilisation · BDE Stan Cannes";
const D = "Les règles d'utilisation de l'espace élèves du BDE de Stanislas Cannes.";

export const Route = createFileRoute("/conditions")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: T },
      { name: "description", content: D },
      { property: "og:title", content: T },
      { property: "og:description", content: D },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <LegalPage title="Conditions d'utilisation" intro={D} sections={sections} />,
});

const sections: LegalSection[] = [
  {
    title: "Accès",
    body: [
      "L'espace élèves est réservé aux élèves de Stanislas Cannes. Chaque compte est validé par le BDE, qui peut refuser ou retirer l'accès.",
    ],
  },
  {
    title: "Compte",
    body: [
      "Un compte par élève. Tu es responsable de ce qui est fait avec ton compte ; ne partage pas tes identifiants.",
    ],
  },
  {
    title: "Comportement",
    body: [
      "Pas d'insultes, de harcèlement, de contenus discriminatoires, ni d'informations personnelles sur d'autres personnes. Cela vaut aussi pour le forum anonyme.",
      "Le BDE peut supprimer un message et suspendre un compte en cas d'abus.",
    ],
  },
  {
    title: "Votes",
    body: [
      "Un seul vote par élève et par sondage. Toute tentative de fausser un vote entraîne la suspension du compte.",
    ],
  },
  {
    title: "Documents partagés",
    body: [
      "Ne partage que des documents que tu as le droit de diffuser. Le BDE peut retirer tout document sur demande.",
    ],
  },
  {
    title: "Modifications",
    body: ["Ces conditions peuvent évoluer ; la version en ligne est celle qui s'applique."],
  },
];
