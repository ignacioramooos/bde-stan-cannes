import { createFileRoute } from "@tanstack/react-router";
import { ModuleShell } from "@/components/bde/ModuleShell";
import { ResourceHub } from "@/components/bde/resources/ResourceHub";

export const Route = createFileRoute("/ressources")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "Banque de ressources · BDE Stan Cannes" },
      {
        name: "description",
        content: "Fiches, TD et méthodes partagés par filière et par matière.",
      },
      { property: "og:title", content: "Banque de ressources · BDE Stan Cannes" },
      {
        property: "og:description",
        content: "Fiches, TD et méthodes partagés par filière et par matière.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <ModuleShell
      title="Ressources"
      intro="Cours, fiches et annales partagés par les élèves, rangés par filière et par matière."
    >
      <ResourceHub />
    </ModuleShell>
  ),
});
