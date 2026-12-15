import { createFileRoute } from "@tanstack/react-router";
import { ModuleShell } from "@/components/bde/ModuleShell";
import { ForumLayout } from "@/components/bde/forum/ForumLayout";

export const Route = createFileRoute("/forum")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "Forum des élèves · BDE Stan Cannes" },
      {
        name: "description",
        content: "Discussions entre élèves, en clair ou en mode anonyme modéré.",
      },
      { property: "og:title", content: "Forum des élèves · BDE Stan Cannes" },
      {
        property: "og:description",
        content: "Discussions entre élèves, en clair ou en mode anonyme modéré.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <ModuleShell title="Forum" intro="Pose une question ou partage une idée avec ta promo.">
      <ForumLayout />
    </ModuleShell>
  ),
});
