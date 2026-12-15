import { sanitizeRedirect } from "@/lib/redirect";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ModuleShell } from "@/components/bde/ModuleShell";
import { RosterSelfMatch } from "@/components/bde/RosterSelfMatch";
import { useAuth } from "@/lib/auth";
import { reverifyStudentWithSheet } from "@/lib/roster-sheet.functions";

export const Route = createFileRoute("/en-attente")({
  staticData: { sitemap: false },
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => {
    const r = sanitizeRedirect(search["redirect"]);
    return r ? { redirect: r } : {};
  },
  head: () => ({
    meta: [
      { title: "Compte en validation · BDE Stan Cannes" },
      { name: "description", content: "Ton compte élève attend la validation du BDE." },
      { property: "og:title", content: "Compte en validation · BDE Stan Cannes" },
      { property: "og:description", content: "Ton compte élève attend la validation du BDE." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Pending,
});

function Pending() {
  const { session, profile, access, refresh } = useAuth();
  const { redirect: redirectTo } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [checking, setChecking] = useState(false);

  const nextTarget = redirectTo ?? "/evenements";

  async function recheck() {
    if (!session) return void refresh();
    setChecking(true);
    try {
      const rev = await reverifyStudentWithSheet({
        data: {
          accessToken: session.access_token,
          firstName: profile?.first_name ?? undefined,
          lastName: profile?.last_name ?? undefined,
          classTrack: profile?.class_track ?? undefined,
          forceSync: true,
        },
      });
      await qc.invalidateQueries({ queryKey: ["my_roster_candidates"] });
      await refresh();
      if (rev.matched || rev.approved) {
        toast.success("Compte validé automatiquement !");
        void navigate({ to: nextTarget, replace: true });
      } else {
        toast.message(
          "Ton nom n'est pas encore sur la liste officielle. Le BDE va valider ton compte manuellement.",
        );
      }
    } finally {
      setChecking(false);
    }
  }

  const text =
    access === "approved"
      ? "Ton compte est validé, tu peux accéder à la billetterie et aux votes."
      : access === "rejected"
        ? "Ton compte n'a pas été validé. Contacte le BDE si c'est une erreur."
        : access === "anonymous"
          ? "Connecte-toi pour accéder à l'espace élèves."
          : "Ton nom n'a pas été reconnu automatiquement sur la liste officielle Stanislas. Sélectionne ton nom ci-dessous s'il apparaît, ou attends la validation manuelle du BDE.";
  return (
    <ModuleShell title="Validation du compte" intro={text}>
      <div className="max-w-md space-y-5">
        {access === "pending" ? (
          <RosterSelfMatch
            firstName={profile?.first_name}
            lastName={profile?.last_name}
            classTrack={profile?.class_track}
            onMatched={() => void navigate({ to: nextTarget, replace: true })}
          />
        ) : null}
        <div className="flex flex-wrap gap-2">
          {access === "approved" ? (
            <Button asChild>
              <Link to={nextTarget}>Continuer vers la billetterie</Link>
            </Button>
          ) : access === "anonymous" ? (
            <Button asChild>
              <Link to="/connexion">Se connecter</Link>
            </Button>
          ) : (
            <>
              <Button variant="default" asChild>
                <Link to="/bienvenue" search={redirectTo ? { redirect: redirectTo } : {}}>
                  Corriger mon nom / classe
                </Link>
              </Button>
              <Button variant="outline" disabled={checking} onClick={() => void recheck()}>
                {checking ? "Vérification…" : "Vérifier à nouveau"}
              </Button>
            </>
          )}
        </div>
      </div>
    </ModuleShell>
  );
}
