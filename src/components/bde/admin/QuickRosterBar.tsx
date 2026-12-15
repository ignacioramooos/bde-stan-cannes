import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addExterneToRoster, syncRosterFromSheet } from "@/lib/roster-sheet.functions";
import { supabase } from "@/lib/supabase";

const ROSTER_QUERY_KEYS = [
  "accounts",
  "admin_roster_list",
  "admin_roster_links",
  "admin_profiles_map",
  "admin_metrics",
  "export_roster",
  "export_profiles",
] as const;

export function QuickRosterBar({ showSyncButton = true }: { showSyncButton?: boolean }) {
  const qc = useQueryClient();
  const syncSheet = useServerFn(syncRosterFromSheet);
  const addExterneFn = useServerFn(addExterneToRoster);
  const [extFirst, setExtFirst] = useState("");
  const [extLast, setExtLast] = useState("");
  const [addingExt, setAddingExt] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const invalidateAll = () => {
    for (const key of ROSTER_QUERY_KEYS) {
      void qc.invalidateQueries({ queryKey: [key] });
    }
  };

  async function handleSync() {
    setSyncing(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) return void toast.error("Reconnecte-toi pour synchroniser.");
      const r = await syncSheet({ data: { accessToken: token } });
      if (!r.ok) return void toast.error(r.error);
      toast.success(
        `Google Sheet synchronisé : ${r.total} élèves, ${r.adherents} adhérents, ${r.profilesMatched} compte(s) mis à jour${r.relinked ? `, ${r.relinked} relié(s)` : ""}.`,
      );
      invalidateAll();
    } finally {
      setSyncing(false);
    }
  }

  async function handleAddExterne(e: FormEvent) {
    e.preventDefault();
    if (addingExt) return;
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
          `${fullName} ajouté(e) en Non-Stan et synchronisé(e) sur le Sheet${res.relinked > 0 ? ` (${res.relinked} compte lié)` : ""}.`,
        );
      } else {
        toast.warning(
          `${fullName} ajouté(e) en base (peut acheter tout de suite), mais miroir Sheet impossible : ${res.sheetError ?? "erreur"}.`,
        );
      }
      setExtFirst("");
      setExtLast("");
      invalidateAll();
    } finally {
      setAddingExt(false);
    }
  }

  return (
    <form
      onSubmit={handleAddExterne}
      className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-muted/30 p-3"
    >
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <UserPlus className="size-3.5 text-primary" />
        Ajouter un externe (Non-Stan) :
      </span>
      <Input
        value={extFirst}
        onChange={(e) => setExtFirst(e.target.value)}
        placeholder="Prénom *"
        aria-label="Prénom de l'invité Non-Stan"
        className="h-8 w-36 bg-background text-sm sm:w-40"
        required
      />
      <Input
        value={extLast}
        onChange={(e) => setExtLast(e.target.value)}
        placeholder="Nom (optionnel)"
        aria-label="Nom de l'invité Non-Stan"
        className="h-8 w-40 bg-background text-sm sm:w-44"
      />
      <Button
        type="submit"
        size="sm"
        className="h-8 rounded-full"
        disabled={addingExt || !extFirst.trim()}
      >
        {addingExt ? "Ajout…" : "Ajouter Non-Stan"}
      </Button>
      {showSyncButton ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 rounded-full sm:ml-auto"
          disabled={syncing}
          onClick={() => void handleSync()}
        >
          <RefreshCw className={`mr-1.5 size-3.5 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? "Synchronisation…" : "Sync Google Sheet"}
        </Button>
      ) : null}
    </form>
  );
}
