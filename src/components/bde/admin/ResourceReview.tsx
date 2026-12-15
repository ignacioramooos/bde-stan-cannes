import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useResources } from "@/hooks/use-bde-data";
import { classLabel } from "@/lib/afterclass-flow";
import { tracks, subjects } from "@/lib/bde-modules-mock";
import { proposal, RESOURCE_FORM_ID } from "@/lib/resource-proposal";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Submission = { id: string; user_id: string | null; answers: Record<string, unknown> | null };

export function ResourceReview({ rows }: { rows: Submission[] }) {
  const resources = useResources();
  const ids = [...new Set(rows.flatMap((r) => (r.user_id ? [r.user_id] : [])))].sort();
  const profiles = useQuery({
    queryKey: ["proposal_profiles", ids],
    enabled: !!ids.length,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,first_name,class_track")
        .in("id", ids);
      if (error) throw error;
      return new Map(
        data.map((p) => [
          p.id,
          p.first_name
            ? [p.first_name, classLabel(p.class_track)].filter(Boolean).join(" · ")
            : "BDE",
        ]),
      );
    },
  });
  if (profiles.isLoading || resources.isLoading) return <p>Chargement des fiches…</p>;
  const urls = new Set(resources.data?.map((r) => r.url));
  return (
    <>
      {resources.isError && (
        <p role="alert">
          Vérification des publications impossible.{" "}
          <button className="underline" onClick={() => void resources.refetch()}>
            Réessayer
          </button>
        </p>
      )}
      <ul className="divide-y border-y">
        {rows.map((row) => (
          <ReviewRow
            key={row.id}
            row={row}
            author={profiles.data?.get(row.user_id ?? "") ?? "BDE"}
            published={urls.has(proposal(row.answers)?.url ?? "")}
            verified={resources.isSuccess}
          />
        ))}
      </ul>
    </>
  );
}

function ReviewRow({
  row,
  author,
  published,
  verified,
}: {
  row: Submission;
  author: string;
  published: boolean;
  verified: boolean;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const item = proposal(row.answers);
  async function reject() {
    if (
      !window.confirm(
        "Supprimer définitivement cette proposition ? Les fiches publiées restent disponibles.",
      )
    )
      return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from("form_submissions")
        .delete()
        .eq("id", row.id)
        .eq("form_id", RESOURCE_FORM_ID)
        .select("id")
        .single();
      if (error) throw error;
      await Promise.all(
        ["admin_form_submissions", "export_form_submissions"].map((key) =>
          qc.invalidateQueries({ queryKey: [key] }),
        ),
      );
      toast.success("Proposition supprimée.");
    } catch {
      toast.error("Suppression impossible.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className="py-5 space-y-3 text-sm">
      {item ? (
        <a
          className="underline break-all"
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {item.url}
        </a>
      ) : (
        <p>Proposition incomplète ou invalide.</p>
      )}
      {published ? (
        <p>Déjà publiée</p>
      ) : (
        item && (
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!verified || busy) return;
              const values = Object.fromEntries(new FormData(e.currentTarget));
              const checked = proposal({ ...values, url: item.url });
              const uploaded_by = String(values["uploaded_by"] ?? "").trim();
              if (!checked || !uploaded_by || uploaded_by.length > 100)
                return void toast.error("Vérifie les champs de la fiche.");
              if (
                !window.confirm(
                  "Le lien est-il vérifié et accessible en lecture seule ? La fiche et le nom indiqué seront publics.",
                )
              )
                return;
              setBusy(true);
              try {
                const { title, ...fields } = checked;
                const { error } = await supabase
                  .from("resources")
                  .insert({ ...fields, name: title, uploaded_by });
                if (error) throw error;
                await qc.invalidateQueries({ queryKey: ["resources"] });
                toast.success("Fiche publiée.");
              } catch {
                toast.error("Publication impossible. La proposition reste disponible.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Titre
              <Input name="title" defaultValue={item.title} maxLength={100} required />
            </label>
            <label>
              Publié par
              <Input name="uploaded_by" defaultValue={author} maxLength={100} required />
            </label>
            {(
              [
                ["track", "Filière", tracks],
                ["subject", "Matière", subjects],
              ] as const
            ).map(([name, label, choices]) => (
              <label key={name}>
                {label}
                <select
                  name={name}
                  defaultValue={item[name]}
                  className="block w-full border rounded-md bg-card px-3 h-10"
                >
                  {choices.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
            <Button disabled={!verified || busy}>Publier</Button>
          </form>
        )
      )}
      <Button variant="outline" className="text-destructive" onClick={reject} disabled={busy}>
        Rejeter / Supprimer
      </Button>
    </li>
  );
}
