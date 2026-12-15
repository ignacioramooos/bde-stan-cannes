import { useQuery, useQueryClient } from "@tanstack/react-query";
import { classLabel } from "@/lib/afterclass-flow";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { supabase } from "@/lib/supabase";
import type { AccountStatus, Profile } from "@/lib/auth";
import { isBdeAdminMember } from "@/lib/bde-team";
import { useServerFn } from "@tanstack/react-start";
import { addExterneToRoster, syncRosterFromSheet } from "@/lib/roster-sheet.functions";

const labels: Record<AccountStatus, string> = {
  pending: "En attente",
  approved: "Validé",
  rejected: "Refusé",
};

export function AccountsManager() {
  const qc = useQueryClient();
  const [syncing, setSyncing] = useState(false);
  const autoSyncedRef = useRef(false);
  const syncSheet = useServerFn(syncRosterFromSheet);
  const addExterneFn = useServerFn(addExterneToRoster);
  const [extFirst, setExtFirst] = useState("");
  const [extLast, setExtLast] = useState("");
  const [addingExt, setAddingExt] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | AccountStatus>("all");

  // Silently refresh from Google Sheet in the background if stale so admins never have to click manually.
  useEffect(() => {
    if (!supabase || autoSyncedRef.current) return;
    autoSyncedRef.current = true;
    void (async () => {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) return;
      try {
        const r = await syncSheet({ data: { accessToken: token, onlyIfStale: true } });
        if (r.ok && !r.skipped) {
          qc.invalidateQueries({ queryKey: ["accounts"] });
          qc.invalidateQueries({ queryKey: ["admin_roster_list"] });
          qc.invalidateQueries({ queryKey: ["admin_profiles_map"] });
        }
      } catch {
        /* ignore background sync errors */
      }
    })();
  }, [qc, syncSheet]);

  const { data = [] } = useQuery<
    (Omit<Profile, "email"> & { email: string | null; created_at?: string })[]
  >({
    queryKey: ["accounts"],
    queryFn: async () => {
      if (!supabase) return [];
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  async function setStatus(id: string, status: AccountStatus) {
    const { error } = await supabase.from("profiles").update({ status }).eq("id", id);
    if (error) return void toast.error(error.message);
    toast.success(`Compte ${labels[status].toLowerCase()}.`);
    qc.invalidateQueries({ queryKey: ["accounts"] });
  }

  async function toggleAdhesion(id: string, nextAdhesion: boolean) {
    const { error } = await supabase
      .from("profiles")
      .update({ adhesion_status: nextAdhesion })
      .eq("id", id);
    if (error) return void toast.error(error.message);
    toast.success(nextAdhesion ? "Statut Adhérent activé." : "Statut Adhérent retiré.");
    qc.invalidateQueries({ queryKey: ["accounts"] });
  }

  async function syncWithOfficialRoster() {
    if (!supabase) return;
    setSyncing(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) return void toast.error("Reconnecte-toi pour synchroniser.");
      const r = await syncSheet({ data: { accessToken: token } });
      if (!r.ok) return void toast.error(r.error);
      toast.success(
        `Google Sheet synchronisé : ${r.total} élèves, ${r.adherents} adhérents, ${r.profilesMatched} compte(s) mis à jour.`,
      );
      qc.invalidateQueries({ queryKey: ["accounts"] });
      qc.invalidateQueries({ queryKey: ["admin_roster_list"] });
      qc.invalidateQueries({ queryKey: ["admin_profiles_map"] });
    } finally {
      setSyncing(false);
    }
  }

  async function handleAddExterne(e: FormEvent) {
    e.preventDefault();
    if (!supabase || addingExt) return;
    const first = extFirst.trim();
    const last = extLast.trim();
    if (!first) return void toast.error("Entre au moins un prénom.");
    setAddingExt(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) return void toast.error("Reconnecte-toi pour ajouter un externe.");
      const res = await addExterneFn({
        data: { accessToken: token, firstName: first, lastName: last },
      });
      if (!res.ok) return void toast.error(res.error);
      const fullName = [res.firstName, res.lastName].filter(Boolean).join(" ");
      if (res.sheetSynced) {
        toast.success(
          `${fullName} ajouté(e) en Non-Stan et synchronisé(e) sur le Sheet${res.relinked > 0 ? ` (${res.relinked} compte validé)` : ""}.`,
        );
      } else {
        toast.warning(
          `${fullName} ajouté(e) en base (peut acheter tout de suite), mais miroir Sheet impossible : ${res.sheetError ?? "erreur"}.`,
        );
      }
      setExtFirst("");
      setExtLast("");
      qc.invalidateQueries({ queryKey: ["accounts"] });
      qc.invalidateQueries({ queryKey: ["admin_roster_list"] });
      qc.invalidateQueries({ queryKey: ["admin_profiles_map"] });
    } finally {
      setAddingExt(false);
    }
  }

  const pending = data.filter((p) => p.status === "pending").length;
  const adherentsCount = data.filter(
    (p) =>
      p.class_track !== "EXT" &&
      Boolean(p.adhesion_status || isBdeAdminMember(p.first_name, p.last_name)),
  ).length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [p.first_name, p.last_name, p.email, p.class_track, classLabel(p.class_track)]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [data, search, statusFilter]);

  return (
    <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-2xs">
      <div className="space-y-4 border-b border-border/80 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            <span className="font-mono-meta font-semibold text-foreground">{pending}</span> en
            attente ·{" "}
            <span className="font-mono-meta font-semibold text-foreground">{adherentsCount}</span>{" "}
            adhérents · Liste officielle : Google Sheet « BDE 26-27 »
          </p>
          <Button
            size="sm"
            variant="outline"
            className="rounded-full"
            disabled={syncing}
            onClick={syncWithOfficialRoster}
          >
            {syncing ? "Synchronisation…" : "Synchroniser avec le Google Sheet"}
          </Button>
        </div>
        <form
          onSubmit={handleAddExterne}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-muted/30 p-3"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <UserPlus className="size-3.5" />
            Ajouter un externe (Non-Stan) :
          </span>
          <Input
            value={extFirst}
            onChange={(e) => setExtFirst(e.target.value)}
            placeholder="Prénom *"
            className="h-8 w-40 bg-background text-sm"
            required
          />
          <Input
            value={extLast}
            onChange={(e) => setExtLast(e.target.value)}
            placeholder="Nom (optionnel)"
            className="h-8 w-44 bg-background text-sm"
          />
          <Button
            type="submit"
            size="sm"
            className="h-8 rounded-full"
            disabled={addingExt || !extFirst.trim()}
          >
            {addingExt ? "Ajout…" : "Ajouter Non-Stan"}
          </Button>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Chercher un élève, email, filière…"
              className="h-9 pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["all", "Tous"],
                ["pending", "En attente"],
                ["approved", "Validés"],
                ["rejected", "Refusés"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  statusFilter === k
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nom</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Filière</TableHead>
            <TableHead>Adhérent BDE</TableHead>
            <TableHead>Statut</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtered.map((p) => {
            const isBde = p.class_track !== "EXT" && isBdeAdminMember(p.first_name, p.last_name);
            const isAdh = Boolean(isBde || p.adhesion_status);
            return (
              <TableRow key={p.id}>
                <TableCell className="font-medium">
                  {[p.first_name, p.last_name].filter(Boolean).join(" ") || "—"}
                </TableCell>
                <TableCell>{p.email}</TableCell>
                <TableCell>
                  {classLabel(p.class_track) || "—"}
                  {p.age ? ` · ${p.age} ans` : ""}
                </TableCell>
                <TableCell>
                  {p.class_track === "EXT" ? (
                    "Non-adhérent"
                  ) : isBde ? (
                    <span className="rounded bg-foreground px-2 py-0.5 text-xs font-medium text-background">
                      Membre BDE
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleAdhesion(p.id, !p.adhesion_status)}
                      className={`rounded border px-2 py-0.5 text-xs font-medium transition-colors ${
                        isAdh
                          ? "border-primary/40 bg-primary/10 text-primary"
                          : "border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {isAdh ? "Adhérent" : "Non-adhérent"}
                    </button>
                  )}
                </TableCell>
                <TableCell>{labels[p.status]}</TableCell>
                <TableCell className="space-x-2 text-right">
                  {p.status === "pending" ? <RosterLink profileId={p.id} /> : null}
                  {p.status !== "approved" ? (
                    <Button size="sm" onClick={() => setStatus(p.id, "approved")}>
                      Accepter
                    </Button>
                  ) : null}
                  {p.status !== "rejected" ? (
                    <Button size="sm" variant="outline" onClick={() => setStatus(p.id, "rejected")}>
                      {p.status === "approved" ? "Révoquer" : "Refuser"}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

type Candidate = {
  id: number;
  first_name: string;
  last_name: string;
  class_track: string;
  score: number;
  taken: boolean;
};

/** Suggests the closest roster rows for a pending account; one click links and approves it. */
function RosterLink({ profileId }: { profileId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const { data = [], isLoading } = useQuery<Candidate[]>({
    queryKey: ["roster_candidates", profileId],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_roster_candidates", {
        _profile: profileId,
      });
      if (error) throw error;
      return data ?? [];
    },
  });
  async function link(rosterId: number) {
    const { error } = await supabase.rpc("admin_link_roster", {
      _profile: profileId,
      _roster: rosterId,
    });
    if (error)
      return void toast.error(
        error.message.includes("ROSTER_TAKEN")
          ? "Cet élève est déjà lié à un autre compte."
          : error.message,
      );
    toast.success("Compte lié au Sheet et validé.");
    setOpen(false);
    qc.invalidateQueries({ queryKey: ["accounts"] });
  }
  if (!open)
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Lier au Sheet
      </Button>
    );
  return (
    <span className="inline-flex flex-col items-end gap-1 align-top">
      {isLoading ? (
        <span className="text-xs text-muted-foreground">…</span>
      ) : (
        data.map((c) => (
          <Button
            key={c.id}
            size="sm"
            variant="ghost"
            disabled={c.taken}
            onClick={() => link(c.id)}
          >
            {c.first_name} {c.last_name} · {classLabel(c.class_track)}
            {c.taken ? " (déjà lié)" : ""}
          </Button>
        ))
      )}
      <button
        type="button"
        className="text-xs text-muted-foreground underline"
        onClick={() => setOpen(false)}
      >
        Fermer
      </button>
    </span>
  );
}
