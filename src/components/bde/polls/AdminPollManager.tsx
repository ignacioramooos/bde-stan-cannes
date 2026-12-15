import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePolls } from "@/hooks/use-bde-data";
import { rowsToCsv, rowsToXlsx } from "@/lib/admin-exports";
import { supabase } from "@/lib/supabase";
import { isBdeAdminMember } from "@/lib/bde-team";

type VoteRow = {
  id: string;
  name: string;
  track: string;
  member: boolean;
  bde: boolean;
  option: string;
  date: string;
};

export function AdminPollManager() {
  const qc = useQueryClient();
  const { data: polls = [] } = usePolls();
  const [selected, setSelected] = useState<string>("");
  const pollId = selected || polls[0]?.id || "";
  const poll = polls.find((p) => p.id === pollId);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [publicResults, setPublicResults] = useState(true);
  const [saving, setSaving] = useState(false);
  const clean = options.map((o) => o.trim()).filter(Boolean);
  const valid = title.trim() && clean.length >= 2;

  const { data: votes = [] } = useQuery<VoteRow[]>({
    queryKey: ["admin_votes", pollId],
    enabled: !!supabase && !!pollId,
    queryFn: async () => {
      const sb = supabase;
      const { data: rows, error } = await sb
        .from("poll_responses")
        .select("id,option_id,user_id,created_at")
        .eq("poll_id", pollId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      const ids = [...new Set((rows ?? []).map((r) => r.user_id))];
      const { data: profs } = ids.length
        ? await sb
            .from("profiles")
            .select("id,first_name,last_name,class_track,adhesion_status")
            .in("id", ids)
        : { data: [] };
      return (rows ?? []).map((r) => {
        const p = (profs ?? []).find((x) => x.id === r.user_id);
        return {
          id: r.id,
          name: p ? `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() || "—" : "—",
          track: p?.class_track ?? "—",
          member:
            p?.class_track !== "EXT" &&
            (p?.adhesion_status === true || isBdeAdminMember(p?.first_name, p?.last_name)),
          bde: p?.class_track !== "EXT" && isBdeAdminMember(p?.first_name, p?.last_name),
          option: poll?.options.find((o) => o.id === r.option_id)?.label ?? "—",
          date: new Date(r.created_at).toLocaleString("fr-FR"),
        };
      });
    },
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["polls"] });
    qc.invalidateQueries({ queryKey: ["admin_votes"] });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
      <form
        className="space-y-4 rounded-2xl border border-border/80 bg-card p-6 shadow-2xs"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!supabase) return;
          setSaving(true);
          const sb = supabase;
          const { data: created, error } = await sb
            .from("polls")
            .insert({
              title: title.trim(),
              description: description.trim(),
              public_results: publicResults,
            })
            .select("id")
            .single();
          if (!error) {
            const { error: e2 } = await sb
              .from("poll_options")
              .insert(clean.map((label) => ({ poll_id: created.id, label })));
            if (e2) toast.error("Options non enregistrées : " + e2.message);
            else toast.success("Sondage publié.");
          } else toast.error("Sondage non enregistré : " + error.message);
          setSaving(false);
          if (!error) {
            setTitle("");
            setDescription("");
            setOptions(["", ""]);
            refresh();
          }
        }}
      >
        <h3 className="text-lg font-semibold">Créer un sondage</h3>
        <div className="space-y-1.5">
          <Label htmlFor="poll-title">Titre</Label>
          <Input id="poll-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="poll-desc">Description</Label>
          <Textarea
            id="poll-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label>Options</Label>
          {options.map((o, i) => (
            <div key={i} className="flex gap-2">
              <Input
                aria-label={`Option ${i + 1}`}
                value={o}
                onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Retirer l'option"
                disabled={options.length <= 2}
                onClick={() => setOptions(options.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOptions([...options, ""])}
          >
            <Plus /> Ajouter une option
          </Button>
        </div>
        <div className="flex items-center justify-between border-t border-border pt-4">
          <Label htmlFor="poll-public">Résultats publics</Label>
          <Switch id="poll-public" checked={publicResults} onCheckedChange={setPublicResults} />
        </div>
        <Button type="submit" disabled={!valid || saving} className="w-full">
          {saving ? "Publication…" : "Publier le sondage"}
        </Button>
      </form>

      <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 p-5">
          <h3 className="text-lg font-semibold">Détail des votes</h3>
          {polls.length ? (
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Sondage"
                className="h-9.5 rounded-xl border border-input bg-background/50 px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={pollId}
                onChange={(e) => setSelected(e.target.value)}
              >
                {polls.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant="outline"
                disabled={!votes.length}
                onClick={() => {
                  const csv = rowsToCsv(
                    votes.map((v) => ({
                      Nom: v.name,
                      Classe: v.track,
                      Adhérent: v.bde ? "Membre BDE" : v.member ? "Oui" : "Non",
                      Vote: v.option,
                      Date: v.date,
                    })),
                  );
                  const a = document.createElement("a");
                  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
                  a.download = `votes-${pollId}.csv`;
                  a.click();
                }}
              >
                CSV
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!votes.length}
                onClick={async () => {
                  const xlsx = await rowsToXlsx(
                    votes.map((v) => ({
                      Nom: v.name,
                      Classe: v.track,
                      Adhérent: v.bde ? "Membre BDE" : v.member ? "Oui" : "Non",
                      Vote: v.option,
                      Date: v.date,
                    })),
                  );
                  const a = document.createElement("a");
                  a.href = URL.createObjectURL(
                    new Blob([xlsx as BlobPart], {
                      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    }),
                  );
                  a.download = `votes-${pollId}.xlsx`;
                  a.click();
                }}
              >
                Excel (.xlsx)
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  if (!confirm("Supprimer ce sondage et tous ses votes ?")) return;
                  const { error } = await supabase.from("polls").delete().eq("id", pollId);
                  if (error) toast.error("Suppression impossible : " + error.message);
                  else {
                    toast.success("Sondage supprimé.");
                    setSelected("");
                    refresh();
                  }
                }}
              >
                <Trash2 /> Supprimer
              </Button>
            </div>
          ) : null}
        </div>
        {poll ? (
          <p className="border-b border-border px-5 py-3 text-sm text-muted-foreground">
            {poll.options.map((o) => `${o.label} : ${o.votes}`).join(" · ")}
          </p>
        ) : null}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nom</TableHead>
              <TableHead>Classe</TableHead>
              <TableHead>Adhérent</TableHead>
              <TableHead>Vote</TableHead>
              <TableHead>Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {votes.length ? (
              votes.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="font-medium">{v.name}</TableCell>
                  <TableCell>{v.track}</TableCell>
                  <TableCell>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                        v.member
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {v.bde ? "Membre BDE" : v.member ? "Adhérent" : "Non"}
                    </span>
                  </TableCell>
                  <TableCell>{v.option}</TableCell>
                  <TableCell>{v.date}</TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground">
                  Aucun vote pour l'instant.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
