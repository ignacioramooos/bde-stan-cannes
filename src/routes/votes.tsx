import { Link } from "@tanstack/react-router";
import { createFileRoute } from "@tanstack/react-router";
import { ModuleShell } from "@/components/bde/ModuleShell";
import { PollList } from "@/components/bde/polls/PollList";
import { WeeklyMood } from "@/components/bde/WeeklyMood";

export const Route = createFileRoute("/votes")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "Consultations & Votes · BDE Stan Cannes" },
      {
        name: "description",
        content: "Les scrutins et l'historique des votes du BDE Stanislas Cannes.",
      },
      { property: "og:title", content: "Consultations & Votes · BDE Stan Cannes" },
      {
        property: "og:description",
        content: "Les scrutins et l'historique des votes du BDE Stanislas Cannes.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VotesPage,
});

function VotesPage() {
  return (
    <ModuleShell
      title="Votes"
      intro="Tu peux modifier ton vote pendant une heure, tant que le sondage est ouvert."
      aside={
        <Link to="/stats" hash="votes" className="press text-sm hover:underline text-primary">
          Voir les résultats ↗
        </Link>
      }
    >
      <PollList />
      <div className="max-w-xl">
        <WeeklyMood />
      </div>
    </ModuleShell>
  );
}
