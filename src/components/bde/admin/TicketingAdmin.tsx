import { EventPoster } from "./EventPoster";
import type { RosterEntry } from "@/lib/database.types";
import { isMinor } from "@/lib/minor";
import { CLASS_OPTIONS, classLabel, toClassOption } from "@/lib/afterclass-flow";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Mail,
  RefreshCw,
  Search,
  Send,
  Upload,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { afterclassEndsAt } from "@/lib/afterclass";
import { addExterneToRoster, syncRosterFromSheet } from "@/lib/roster-sheet.functions";
import { QuickRosterBar } from "./QuickRosterBar";
import { supabase } from "@/lib/supabase";
import { isSameCannesDay } from "@/lib/ticket-email-template";
import {
  adminGetEmailStatus,
  adminSendTicketBatch,
  adminSendTicketEmail,
} from "@/lib/ticket-email.functions";
import {
  allRows,
  buildRosterAgeLookup,
  resolveTicketAge,
  rowsToCsv,
  rowsToXlsx,
  ticketAgeColumns,
  type RosterAgeLookup,
} from "@/lib/admin-exports";
import {
  matchRowsToCandidates,
  parseSpreadsheetBuffer,
  type MatchCandidate,
  type RowMatchResult,
} from "@/lib/name-matching";
import {
  formatEventDate,
  formatPrice,
  nextOrderStatus,
  ORDER_STATUS_LABEL,
  readPaidEmails,
  TICKET_STATUS_LABEL,
  TIER_ELIGIBILITY_LABEL,
  type EventRow,
  type HoodieOrderRow,
  type HoodieProduct,
  type TicketRow,
  type TierEligibility,
  type TierRow,
} from "@/lib/ticketing";

const db = supabase;

type P = {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  class_track: string | null;
  adhesion_status?: boolean | null;
  age?: number | null;
};

const fullName = (p?: P) =>
  p ? [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email || "—" : "—";

function ticketHolder(t: TicketRow, profiles: Map<string, P> | undefined) {
  const p = t.user_id ? profiles?.get(t.user_id) : undefined;
  if (p) {
    return {
      name: fullName(p),
      email: p.email ?? "",
      classTrack: p.class_track ?? null,
      adherent: toClassOption(p.class_track) !== "EXT" && Boolean(p.adhesion_status),
      age: p.age ?? null,
      isGuest: false,
    };
  }
  const guestName = [t.guest_first_name, t.guest_last_name].filter(Boolean).join(" ").trim();
  return {
    name: guestName || t.guest_email || "—",
    email: t.guest_email ?? "",
    classTrack: t.guest_class_track ?? null,
    adherent: toClassOption(t.guest_class_track) !== "EXT" && Boolean(t.guest_adherent),
    age: t.guest_age ?? null,
    isGuest: true,
  };
}

function useProfiles() {
  return useQuery<Map<string, P>>({
    queryKey: ["admin_profiles_map"],
    queryFn: async () => {
      const data = await allRows((a, b) =>
        db
          .from("profiles")
          .select("id,email,first_name,last_name,class_track,adhesion_status,age")
          .order("id")
          .range(a, b),
      );
      return new Map((data as P[]).map((p) => [p.id, p]));
    },
  });
}

function useAdminRoster() {
  return useQuery<RosterEntry[]>({
    queryKey: ["admin_roster_list"],
    queryFn: async () =>
      (await allRows((a, b) => db.rpc("admin_list_roster").order("id").range(a, b))) as RosterEntry[],
  });
}

function useRosterAges(roster: RosterEntry[]): RosterAgeLookup {
  const { data: demographics = [] } = useQuery<Array<{ id: number; age: number | null }>>({
    queryKey: ["admin_roster_demographics"],
    queryFn: async () => {
      try {
        return (await allRows((a, b) =>
          db.rpc("admin_roster_demographics").order("id").range(a, b),
        )) as Array<{ id: number; age: number | null }>;
      } catch {
        return [];
      }
    },
  });
  const { data: links = [] } = useQuery<Array<{ roster_id: number; profile_id: string }>>({
    queryKey: ["admin_roster_links"],
    queryFn: async () => {
      try {
        return (await allRows((a, b) =>
          db.rpc("admin_roster_links").order("roster_id").range(a, b),
        )) as Array<{ roster_id: number; profile_id: string }>;
      } catch {
        return [];
      }
    },
  });
  return useMemo(
    () => buildRosterAgeLookup(roster, demographics, links),
    [roster, demographics, links],
  );
}

function download(data: BlobPart, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const box = "rounded-2xl border border-border/80 bg-card p-5 shadow-2xs";

export function EventsAdmin() {
  const qc = useQueryClient();
  const syncSheet = useServerFn(syncRosterFromSheet);
  const autoSyncedRef = useRef(false);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const { data: profiles } = useProfiles();
  const { data: roster = [] } = useAdminRoster();
  const rosterAges = useRosterAges(roster);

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
          void qc.invalidateQueries({ queryKey: ["admin_roster_list"] });
          void qc.invalidateQueries({ queryKey: ["admin_profiles_map"] });
          void qc.invalidateQueries({ queryKey: ["accounts"] });
        }
      } catch {
        /* ignore background sync errors */
      }
    })();
  }, [qc, syncSheet]);

  async function manualSyncSheet() {
    setSyncingSheet(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) return void toast.error("Reconnecte-toi pour synchroniser.");
      const r = await syncSheet({ data: { accessToken: token } });
      if (!r.ok) return void toast.error(r.error);
      toast.success(
        `Google Sheet synchronisé : ${r.total} élèves, ${r.adherents} adhérents, ${r.profilesMatched} compte(s) mis à jour.`,
      );
      void qc.invalidateQueries({ queryKey: ["admin_roster_list"] });
      void qc.invalidateQueries({ queryKey: ["admin_profiles_map"] });
      void qc.invalidateQueries({ queryKey: ["accounts"] });
    } finally {
      setSyncingSheet(false);
    }
  }
  const { data, isLoading } = useQuery({
    queryKey: ["admin_events"],
    queryFn: async () => {
      const [e, t, k] = await Promise.all([
        db.from("events").select("*").order("starts_at", { ascending: false }),
        db.from("ticket_tiers").select("*").order("position"),
        db.from("tickets").select("*").order("created_at", { ascending: false }),
      ]);
      if (e.error || t.error || k.error) throw e.error ?? t.error ?? k.error;
      return {
        events: e.data as EventRow[],
        tiers: t.data as TierRow[],
        tickets: k.data as TicketRow[],
      };
    },
  });

  const [form, setForm] = useState({
    title: "",
    starts_at: "",
    location: "",
    capacity: "",
    description: "",
  });

  const { data: emailStatus } = useQuery({
    queryKey: ["admin_email_status"],
    queryFn: async () => {
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) return null;
      return adminGetEmailStatus({ data: { accessToken: s.session.access_token } });
    },
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["admin_events"] });
    void qc.invalidateQueries({ queryKey: ["admin_metrics"] });
    void qc.invalidateQueries({ queryKey: ["admin_email_status"] });
    void qc.invalidateQueries({ queryKey: ["events"] });
    void qc.invalidateQueries({ queryKey: ["home_afterclass_event"] });
    void qc.invalidateQueries({ queryKey: ["admin_profiles_map"] });
    void qc.invalidateQueries({ queryKey: ["admin_roster_list"] });
  };

  async function createEvent() {
    if (!form.title.trim() || !form.starts_at) return void toast.error("Titre et date requis.");
    const { error } = await db.from("events").insert({
      title: form.title.trim(),
      starts_at: new Date(form.starts_at).toISOString(),
      location: form.location.trim() || null,
      description: form.description.trim() || null,
      capacity: form.capacity ? Number(form.capacity) : null,
    });
    if (error) return void toast.error(error.message);
    setForm({ title: "", starts_at: "", location: "", capacity: "", description: "" });
    toast.success("Événement créé.");
    refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Billetterie</h2>
          {emailStatus ? (
            emailStatus.configured ? (
              <p className="mt-0.5 text-xs text-muted-foreground">
                E-mails automatiques actifs ({emailStatus.senderEmail})
                {typeof emailStatus.remainingCredits === "number"
                  ? ` · ${emailStatus.remainingCredits} envoi(s) Brevo dispo aujourd'hui`
                  : ""}
              </p>
            ) : (
              <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                <AlertTriangle className="size-3.5" />
                {!emailStatus.hasBrevoKey
                  ? "BREVO_API_KEY manquante sur le serveur (ajoute-la dans les Secrets Lovable)"
                  : "Configuration e-mail serveur incomplète"}
              </p>
            )
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={syncingSheet}
            onClick={() => void manualSyncSheet()}
          >
            <RefreshCw className={`mr-1.5 size-3.5 ${syncingSheet ? "animate-spin" : ""}`} />
            {syncingSheet ? "Synchro…" : "Sync Google Sheet"}
          </Button>
          <Button asChild size="sm">
            <Link to="/admin/scanner">Scanner</Link>
          </Button>
        </div>
      </div>

      <QuickRosterBar showSyncButton={false} />

      {isLoading ? <p className="text-sm text-muted-foreground">Chargement…</p> : null}

      {data?.events.map((ev) => (
        <EventBlock
          key={ev.id}
          event={ev}
          tiers={data.tiers.filter((t) => t.event_id === ev.id)}
          tickets={data.tickets.filter((t) => t.event_id === ev.id)}
          profiles={profiles}
          roster={roster}
          rosterAges={rosterAges}
          onChange={refresh}
        />
      ))}

      <details className={box}>
        <summary className="cursor-pointer font-medium">Nouvel événement · liste adhérents</summary>
        <div className="mt-4 space-y-6">
          {/* Synchronisation CSV de la liste des adhérents BDE */}
          <AdherentsCsvImporter roster={roster} profiles={profiles} onSynced={refresh} />

          <div className={box}>
            <p className="mb-3 font-medium">Nouvel événement</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                placeholder="Titre (ex. After-Class #2 — Bal Masqué)"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
              <Input
                type="datetime-local"
                value={form.starts_at}
                onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
              />
              <Input
                placeholder="Lieu"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
              <Input
                type="number"
                min={1}
                placeholder="Capacité totale (ex. 300)"
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: e.target.value })}
              />
              <Input
                className="sm:col-span-2"
                placeholder="Description & thème"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <Button className="mt-3" size="sm" onClick={createEvent}>
              Créer l'événement
            </Button>
          </div>
        </div>
      </details>
    </div>
  );
}

function AdherentsCsvImporter({
  roster,
  profiles,
  onSynced,
}: {
  roster: RosterEntry[];
  profiles: Map<string, P> | undefined;
  onSynced: () => void;
}) {
  const [results, setResults] = useState<RowMatchResult[] | null>(null);
  const [selectedByRow, setSelectedByRow] = useState<Record<number, string>>({});
  const [replaceAll, setReplaceAll] = useState(false);
  const [busy, setBusy] = useState(false);

  const candidates = useMemo<MatchCandidate[]>(() => {
    const out: MatchCandidate[] = roster
      .filter((r) => toClassOption(r.class_track) !== "EXT")
      .map((r) => ({
        id: `roster:${r.id}`,
        label: `${r.first_name} ${r.last_name} · ${classLabel(r.class_track)}`,
        firstName: r.first_name,
        lastName: r.last_name,
        classTrack: r.class_track,
        meta: r.adhesion_status ? "Déjà adhérent" : "Non-adhérent",
      }));

    // Include any registered profile not already in the roster list
    if (profiles) {
      const rosterKeys = new Set(roster.map((r) => `${r.norm_first_name}|${r.norm_last_name}`));
      for (const p of profiles.values()) {
        if (!p.first_name || !p.last_name || toClassOption(p.class_track) === "EXT") continue;
        const k = `${p.first_name.toLowerCase().replace(/[^a-z]/g, "")}|${p.last_name.toLowerCase().replace(/[^a-z]/g, "")}`;
        if (!rosterKeys.has(k)) {
          out.push({
            id: `profile:${p.id}`,
            label: `${p.first_name} ${p.last_name} · ${classLabel(p.class_track) || "Compte inscrit"}`,
            firstName: p.first_name,
            lastName: p.last_name,
            email: p.email,
            classTrack: p.class_track,
            meta: p.adhesion_status ? "Déjà adhérent" : "Compte élève",
          });
        }
      }
    }
    return out;
  }, [roster, profiles]);

  const adherentCount = useMemo(
    () => roster.filter((r) => toClassOption(r.class_track) !== "EXT" && r.adhesion_status).length,
    [roster],
  );

  async function handleFile(file: File) {
    try {
      const buf = await file.arrayBuffer();
      const rows = await parseSpreadsheetBuffer(buf, file.name);
      if (!rows.length) {
        toast.error("Aucune ligne d'élève détectée dans ce fichier.");
        return;
      }
      const matched = matchRowsToCandidates(rows, candidates);
      const initialSel: Record<number, string> = {};
      matched.forEach((m) => {
        if ((m.confidence === "exact" || m.confidence === "fuzzy") && m.matchedCandidateId) {
          initialSel[m.row.rowIndex] = m.matchedCandidateId;
        }
      });
      setResults(matched);
      setSelectedByRow(initialSel);
    } catch {
      toast.error("Impossible de lire ce fichier CSV / Excel.");
    }
  }

  async function applyAdherents() {
    const chosen = Object.values(selectedByRow).filter(Boolean);
    if (!chosen.length) return void toast.error("Aucun élève sélectionné.");
    setBusy(true);
    const rosterIds = chosen
      .filter((id) => id.startsWith("roster:"))
      .map((id) => Number(id.slice("roster:".length)));
    const profileIds = chosen
      .filter((id) => id.startsWith("profile:"))
      .map((id) => id.slice("profile:".length));

    const { data, error } = await db.rpc("admin_apply_adherents", {
      _roster_ids: rosterIds,
      _profile_ids: profileIds,
      _replace: replaceAll,
    });
    setBusy(false);
    if (error) return void toast.error("Erreur lors de la mise à jour : " + error.message);
    toast.success(
      `Liste adhérents mise à jour (${data?.roster_updated ?? rosterIds.length} élève(s) synchronisé(s)).`,
    );
    setResults(null);
    setSelectedByRow({});
    onSynced();
  }

  async function addMissingStudentToRoster(m: RowMatchResult) {
    let fn = m.row.firstName ?? "";
    let ln = m.row.lastName ?? "";
    if ((!fn || !ln) && m.row.fullName) {
      const parts = m.row.fullName.trim().split(/\s+/);
      if (parts.length >= 2) {
        fn = parts[0]!;
        ln = parts.slice(1).join(" ");
      }
    }
    if (!fn || !ln) {
      toast.error("Prénom et nom requis pour ajouter un nouvel élève au roster.");
      return;
    }
    if (toClassOption(m.row.classTrack) === "EXT")
      return void toast.error("Les invités Non-Stan ne sont pas adhérents.");
    const { data: rid, error } = await db.rpc("admin_upsert_roster_adherent", {
      _first_name: fn,
      _last_name: ln,
      _class_track: m.row.classTrack ?? "MPSI",
      _adherent: true,
    });
    if (error) return void toast.error(error.message);
    toast.success(`${fn} ${ln} ajouté(e) comme adhérent BDE.`);
    if (rid) {
      setSelectedByRow((prev) => ({ ...prev, [m.row.rowIndex]: `roster:${rid}` }));
    }
    onSynced();
  }

  return (
    <div className={box}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium text-foreground">
            Liste officielle des adhérents BDE ({adherentCount} / {roster.length || "…"} adhérents
            actifs)
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Importe ton CSV/Excel d'adhérents (colonnes Prénom + Nom, Nom complet ou Email). Tolère
            majuscules, accents et 1 faute de frappe ; bloque automatiquement les homonymes pour
            validation manuelle.
          </p>
        </div>
        <label className="press inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-4 py-2 text-xs font-medium hover:bg-muted">
          <Upload className="size-3.5" />
          Importer CSV / XLSX adhérents
          <input
            type="file"
            accept=".csv,.xlsx,.xls,.tsv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
              e.currentTarget.value = "";
            }}
          />
        </label>
      </div>

      {results ? (
        <CsvMatchReviewPanel
          title="Aperçu de synchronisation des adhérents"
          results={results}
          candidates={candidates}
          selectedByRow={selectedByRow}
          setSelectedByRow={setSelectedByRow}
          busy={busy}
          onCancel={() => {
            setResults(null);
            setSelectedByRow({});
          }}
          onConfirm={() => void applyAdherents()}
          confirmLabel={`Valider ${Object.values(selectedByRow).filter(Boolean).length} adhérent(s)`}
          extraControls={
            <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={replaceAll}
                onChange={(e) => setReplaceAll(e.target.checked)}
              />
              Remplacer toute la liste actuelle (décocher = ajouter aux adhérents existants)
            </label>
          }
          onAddUnmatched={addMissingStudentToRoster}
        />
      ) : null}
    </div>
  );
}

function EventBlock({
  event,
  tiers,
  tickets,
  profiles,
  roster,
  rosterAges,
  onChange,
}: {
  event: EventRow;
  tiers: TierRow[];
  tickets: TicketRow[];
  profiles: Map<string, P> | undefined;
  roster: RosterEntry[];
  rosterAges: RosterAgeLookup;
  onChange: () => void;
}) {
  const [editingEvent, setEditingEvent] = useState(false);
  const [manualPanelMode, setManualPanelMode] = useState<null | "cash" | "invite">(null);
  const [evDraft, setEvDraft] = useState({
    title: event.title,
    starts_at: toDatetimeLocalValue(event.starts_at),
    location: event.location ?? "",
    capacity: event.capacity ? String(event.capacity) : "",
    description: event.description ?? "",
  });

  const [tier, setTier] = useState<{
    name: string;
    price: string;
    quota: string;
    sales_end: string;
    eligibility: TierEligibility;
  }>({
    name: "",
    price: "",
    quota: "",
    sales_end: "",
    eligibility: "all",
  });

  const [editingTierId, setEditingTierId] = useState<string | null>(null);
  const [tierDraft, setTierDraft] = useState<{
    name: string;
    price: string;
    quota: string;
    eligibility: TierEligibility;
  }>({ name: "", price: "", quota: "", eligibility: "all" });

  const [paymentResults, setPaymentResults] = useState<RowMatchResult[] | null>(null);
  const [selectedTicketsByRow, setSelectedTicketsByRow] = useState<Record<number, string>>({});
  const [applyingPayments, setApplyingPayments] = useState(false);

  const [ticketQuery, setTicketQuery] = useState("");
  const [ticketStatus, setTicketStatus] = useState<
    "all" | "reserved" | "cash_pending" | "paid" | "used"
  >("all");

  const active = tickets.filter((t) => t.status !== "cancelled");
  const counts = { reserved: 0, paid: 0, used: 0 } as Record<string, number>;
  active.forEach((t) => (counts[t.status] = (counts[t.status] ?? 0) + 1));

  const tierById = useMemo(() => new Map(tiers.map((t) => [t.id, t])), [tiers]);

  const revenue = useMemo(() => {
    let totalCents = 0;
    let onlineCents = 0;
    let cashCents = 0;
    let cashPendingCents = 0;
    let cashPendingCount = 0;
    for (const t of active) {
      if (event.test_only || t.test_only) continue;
      const price = tierById.get(t.tier_id)?.price_cents ?? 0;
      const pm = t.payment_method ?? (price === 0 ? "free" : "online");
      const effectivePrice = pm === "free" ? 0 : price;
      if (t.status === "paid" || t.status === "used") {
        totalCents += effectivePrice;
        if (pm === "cash") cashCents += effectivePrice;
        else if (pm === "online") onlineCents += effectivePrice;
      } else if (t.status === "reserved" && pm === "cash") {
        cashPendingCents += effectivePrice;
        cashPendingCount += 1;
      }
    }
    return { totalCents, onlineCents, cashCents, cashPendingCents, cashPendingCount };
  }, [active, tierById, event.test_only]);

  const paymentCandidates = useMemo<MatchCandidate[]>(() => {
    return active.map((t) => {
      const h = ticketHolder(t, profiles);
      const p = t.user_id ? profiles?.get(t.user_id) : undefined;
      const tr = tierById.get(t.tier_id);
      return {
        id: t.id,
        label: `${h.name}${h.classTrack ? ` · ${classLabel(h.classTrack)}` : ""}${tr ? ` · ${tr.name} (${formatPrice(tr.price_cents)})` : ""} · ${TICKET_STATUS_LABEL[t.status]}`,
        firstName: p?.first_name ?? t.guest_first_name ?? "",
        lastName: p?.last_name ?? t.guest_last_name ?? "",
        email: h.email || null,
        classTrack: h.classTrack,
        ...(tr ? { meta: `${tr.price_cents}` } : {}),
      };
    });
  }, [active, profiles, tierById]);

  const { data: ages } = useQuery({
    queryKey: ["admin_ticket_ages", event.id],
    queryFn: async () => {
      try {
        const data = await allRows((a, b) =>
          db.rpc("admin_event_checkins", { _event: event.id }).order("ticket_id").range(a, b),
        );
        return new Map<string, number | null>(
          (data as { ticket_id: string; age: number | null }[]).map((r) => [
            r.ticket_id,
            r.age,
          ]),
        );
      } catch {
        return new Map<string, number | null>();
      }
    },
  });
  const ageOf = (t: TicketRow) => {
    const p = t.user_id ? profiles?.get(t.user_id) : undefined;
    return resolveTicketAge({
      ticketId: t.id,
      userId: t.user_id,
      profileAge: p?.age,
      guestAge: t.guest_age,
      firstName: p?.first_name ?? t.guest_first_name,
      lastName: p?.last_name ?? t.guest_last_name,
      checkinAges: ages,
      rosterAges,
    });
  };
  const filteredTickets = active.filter((t) => {
    if (ticketStatus === "cash_pending") {
      if (!(t.status === "reserved" && t.payment_method === "cash")) return false;
    } else if (ticketStatus !== "all" && t.status !== ticketStatus) {
      return false;
    }
    if (!ticketQuery.trim()) return true;
    const h = ticketHolder(t, profiles);
    const hay = `${h.name} ${h.email} ${h.classTrack ?? ""}`.toLowerCase();
    return hay.includes(ticketQuery.trim().toLowerCase());
  });

  async function saveEventEdits() {
    if (!evDraft.title.trim() || !evDraft.starts_at)
      return void toast.error("Titre et date requis.");
    const { error } = await db
      .from("events")
      .update({
        title: evDraft.title.trim(),
        starts_at: new Date(evDraft.starts_at).toISOString(),
        location: evDraft.location.trim() || null,
        capacity: evDraft.capacity ? Number(evDraft.capacity) : null,
        description: evDraft.description.trim() || null,
      })
      .eq("id", event.id);
    if (error) return void toast.error(error.message);
    toast.success("Événement mis à jour.");
    setEditingEvent(false);
    onChange();
  }

  async function addTier() {
    if (!tier.name.trim()) return void toast.error("Nom du tarif requis.");
    const { error } = await db.from("ticket_tiers").insert({
      event_id: event.id,
      name: tier.name.trim(),
      price_cents: Math.round(Number(tier.price || 0) * 100),
      quota: tier.quota ? Number(tier.quota) : null,
      sales_end: tier.sales_end ? new Date(tier.sales_end).toISOString() : null,
      position: tiers.length,
      eligibility: tier.eligibility,
    });
    if (error) return void toast.error(error.message);
    setTier({ name: "", price: "", quota: "", sales_end: "", eligibility: "all" });
    toast.success("Tarif ajouté.");
    onChange();
  }

  async function saveTierEdit(id: string) {
    if (!tierDraft.name.trim()) return void toast.error("Nom du tarif requis.");
    const { error } = await db
      .from("ticket_tiers")
      .update({
        name: tierDraft.name.trim(),
        price_cents: Math.round(Number(tierDraft.price || 0) * 100),
        quota: tierDraft.quota ? Number(tierDraft.quota) : null,
        eligibility: tierDraft.eligibility,
      })
      .eq("id", id);
    if (error) return void toast.error(error.message);
    setEditingTierId(null);
    toast.success("Tarif modifié.");
    onChange();
  }

  async function delTier(id: string) {
    const { error } = await db.from("ticket_tiers").delete().eq("id", id);
    if (error) return void toast.error("Impossible : des billets utilisent déjà ce tarif.");
    onChange();
  }

  async function sendBatchInChunks(
    ticketIds: string[],
    kind: "confirmation" | "reminder",
    opts: { force?: boolean; silentIfEmpty?: boolean } = {},
  ) {
    if (!ticketIds.length) {
      if (!opts.silentIfEmpty) toast.message("Aucun e-mail à envoyer.");
      return;
    }
    const { data: s } = await supabase.auth.getSession();
    if (!s.session) return void toast.error("Session expirée.");
    const BATCH_SIZE = 10;
    let totalSent = 0;
    let totalFailed = 0;
    let quotaHit = false;
    setBatchProgress({ done: 0, total: ticketIds.length, kind });
    try {
      for (let i = 0; i < ticketIds.length; i += BATCH_SIZE) {
        const chunk = ticketIds.slice(i, i + BATCH_SIZE);
        const r = await adminSendTicketBatch({
          data: {
            accessToken: s.session.access_token,
            ticketIds: chunk,
            kind,
            origin: window.location.origin,
            force: Boolean(opts.force),
          },
        });
        totalSent += r.sent;
        totalFailed += r.failed;
        setBatchProgress({
          done: Math.min(i + chunk.length, ticketIds.length),
          total: ticketIds.length,
          kind,
        });
        if (r.quotaExceeded) {
          quotaHit = true;
          break;
        }
      }
      if (quotaHit) {
        toast.warning(
          `${totalSent} e-mail(s) envoyé(s) avant limite journalière Brevo. Le reste pourra reprendre demain sans doublon.`,
        );
      } else if (totalSent > 0 || !opts.silentIfEmpty) {
        const label = kind === "reminder" ? "rappel(s) J-0" : "billet(s)";
        toast.success(
          `${totalSent} ${label} envoyé(s)${totalFailed ? ` · ${totalFailed} échec(s)` : ""}.`,
        );
      }
      onChange();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Envoi impossible.");
    } finally {
      setBatchProgress(null);
    }
  }

  async function setStatus(
    ids: string[],
    status: "paid" | "reserved" | "cancelled",
    paymentMethod?: "cash" | "online",
  ) {
    const uniqueIds = [...new Set(ids)];
    if (!uniqueIds.length) return;
    const patch: Partial<TicketRow> = {
      status,
      paid_at: status === "paid" ? new Date().toISOString() : null,
    };
    if (paymentMethod) patch["payment_method"] = paymentMethod;
    const { error } = await db.from("tickets").update(patch).in("id", uniqueIds);
    if (error) return void toast.error(error.message);
    toast.success(`${uniqueIds.length} billet(s) mis à jour.`);
    onChange();
    if (status === "paid") {
      await sendBatchInChunks(uniqueIds, "confirmation", { force: false, silentIfEmpty: true });
    }
  }

  async function togglePublish() {
    await db.from("events").update({ published: !event.published }).eq("id", event.id);
    onChange();
  }

  async function deleteEvent() {
    if (
      !window.confirm(
        `Supprimer définitivement l'événement « ${event.title} » et ses ${tickets.length} billet(s) ?`,
      )
    )
      return;
    const { error: tkErr } = await db.from("tickets").delete().eq("event_id", event.id);
    if (tkErr) return void toast.error("Impossible de supprimer les billets : " + tkErr.message);
    const { error: evErr } = await db.from("events").delete().eq("id", event.id);
    if (evErr) return void toast.error("Impossible de supprimer l'événement : " + evErr.message);
    toast.success(`Événement « ${event.title} » supprimé.`);
    onChange();
  }

  async function importPaymentsFile(file: File) {
    try {
      const buf = await file.arrayBuffer();
      const rows = await parseSpreadsheetBuffer(buf, file.name);
      if (!rows.length) {
        toast.error("Aucune ligne détectée dans ce fichier.");
        return;
      }
      const matched = matchRowsToCandidates(rows, paymentCandidates);
      const initialSel: Record<number, string> = {};
      matched.forEach((m) => {
        if ((m.confidence === "exact" || m.confidence === "fuzzy") && m.matchedCandidateId) {
          const tk = active.find((x) => x.id === m.matchedCandidateId);
          // Only pre-select tickets still awaiting payment; already-paid tickets stay visible but not re-applied unnecessarily
          if (tk && tk.status === "reserved") {
            initialSel[m.row.rowIndex] = m.matchedCandidateId;
          }
        }
      });
      setPaymentResults(matched);
      setSelectedTicketsByRow(initialSel);
    } catch {
      toast.error("Lecture du fichier impossible.");
    }
  }

  async function applyPaymentMatches() {
    const ids = [...new Set(Object.values(selectedTicketsByRow).filter(Boolean))];
    if (!ids.length) return void toast.error("Aucun billet en attente sélectionné.");
    setApplyingPayments(true);
    await setStatus(ids, "paid");
    setApplyingPayments(false);
    setPaymentResults(null);
    setSelectedTicketsByRow({});
  }

  const [exporting, setExporting] = useState(false);

  async function exportRows(kind: "csv" | "xlsx") {
    setExporting(true);
    try {
      const rows = active.map((t) => {
        const h = ticketHolder(t, profiles);
        const tr = tierById.get(t.tier_id);
        return {
          Nom: h.name,
          Email: h.email,
          Classe: classLabel(h.classTrack),
          ...ticketAgeColumns(ageOf(t)),
          Adhérent: h.adherent ? "Oui" : "Non",
          Tarif: tr?.name ?? "",
          "Prix (€)": tr ? tr.price_cents / 100 : 0,
          Paiement:
            t.payment_method === "cash"
              ? "Espèces"
              : t.payment_method === "free"
                ? "Gratuit"
                : "HelloAsso",
          Statut: TICKET_STATUS_LABEL[t.status],
        };
      });
      if (kind === "csv") download(rowsToCsv(rows), "text/csv", `billets-${event.title}.csv`);
      else
        download(
          (await rowsToXlsx(rows)) as BlobPart,
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          `billets-${event.title}.xlsx`,
        );
    } catch {
      toast.error("Export impossible. Réessaie.");
    } finally {
      setExporting(false);
    }
  }

  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
    kind: "confirmation" | "reminder";
  } | null>(null);
  const [sendingTicketId, setSendingTicketId] = useState<string | null>(null);

  const missingConfirmationIds = useMemo(
    () => active.filter((t) => t.status === "paid" && !t.confirmation_sent_at).map((t) => t.id),
    [active],
  );
  const reminderTargetIds = useMemo(
    () =>
      active
        .filter(
          (t) =>
            t.status === "paid" && !t.reminder_sent_at && !isSameCannesDay(t.confirmation_sent_at),
        )
        .map((t) => t.id),
    [active],
  );

  async function sendMissingConfirmations() {
    if (batchProgress || !missingConfirmationIds.length) return;
    await sendBatchInChunks(missingConfirmationIds, "confirmation", { force: false });
  }

  async function sendDayOfReminders() {
    if (batchProgress) return;
    if (reminderTargetIds.length === 0) {
      return void toast.message(
        "Tous les participants éligibles ont déjà reçu leur QR code (rappel J-0 ou confirmation envoyée aujourd'hui).",
      );
    }
    if (
      !window.confirm(
        `Envoyer le mail de rappel J-0 avec QR code à ${reminderTargetIds.length} participant(s) payé(s) (par paquets de 10, sans renvoyer à ceux ayant déjà acheté aujourd'hui) ?`,
      )
    )
      return;
    await sendBatchInChunks(reminderTargetIds, "reminder", { force: false });
  }

  async function resendOneTicket(ticketId: string) {
    if (sendingTicketId) return;
    const { data: s } = await supabase.auth.getSession();
    if (!s.session) return void toast.error("Session expirée.");
    setSendingTicketId(ticketId);
    try {
      await adminSendTicketEmail({
        data: {
          accessToken: s.session.access_token,
          ticketId,
          kind: "confirmation",
          origin: window.location.origin,
        },
      });
      toast.success("Billet renvoyé par e-mail.");
      onChange();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Envoi impossible.");
    } finally {
      setSendingTicketId(null);
    }
  }

  return (
    <article className={box}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-display text-xl font-semibold">
            {event.title}
            {event.published ? "" : " (masqué)"}
            {event.test_only ? (
              <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                TEST
              </span>
            ) : null}
          </p>
          <p className="text-sm text-muted-foreground">
            {formatEventDate(event.starts_at, afterclassEndsAt(event))}
            {event.location ? ` · ${event.location}` : ""}
            {event.capacity ? ` · capacité ${event.capacity}` : ""}
          </p>
          <p className="mt-1 text-sm font-medium">
            {counts["reserved"]} réservé(s) · {counts["paid"]} payé(s) · {counts["used"]} entré(s)
            {revenue.totalCents > 0 ? (
              <span className="ml-2 font-mono-meta font-semibold text-primary">
                · {formatPrice(revenue.totalCents)} encaissés
              </span>
            ) : null}
          </p>
          {revenue.totalCents > 0 || revenue.cashPendingCount > 0 ? (
            <p className="mt-0.5 text-xs text-muted-foreground">
              HelloAsso : {formatPrice(revenue.onlineCents)} · Espèces :{" "}
              {formatPrice(revenue.cashCents)}
              {revenue.cashPendingCount > 0
                ? ` · ${revenue.cashPendingCount} espèces en attente (${formatPrice(revenue.cashPendingCents)})`
                : ""}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {event.published && !event.test_only && Date.parse(event.starts_at) > Date.now() && (
            <EventPoster event={event} tiers={tiers} />
          )}
          <Button
            size="sm"
            variant={manualPanelMode === "cash" ? "default" : "outline"}
            onClick={() => setManualPanelMode((m) => (m === "cash" ? null : "cash"))}
          >
            <Banknote className="mr-1.5 size-3.5" />
            Encaisser espèces
          </Button>
          <Button
            size="sm"
            variant={manualPanelMode === "invite" ? "default" : "outline"}
            onClick={() => setManualPanelMode((m) => (m === "invite" ? null : "invite"))}
          >
            <Send className="mr-1.5 size-3.5" />
            Envoyer invitation
          </Button>
          <Button size="sm" variant="outline" onClick={() => setEditingEvent((v) => !v)}>
            Modifier
          </Button>
          <Button size="sm" variant="outline" onClick={togglePublish}>
            {event.published ? "Masquer" : "Publier"}
          </Button>
          {missingConfirmationIds.length > 0 ? (
            <Button
              size="sm"
              variant="outline"
              disabled={!!batchProgress}
              onClick={() => void sendMissingConfirmations()}
            >
              <Mail className="mr-1.5 size-3.5" />
              {batchProgress?.kind === "confirmation"
                ? `Envoi ${batchProgress.done}/${batchProgress.total}…`
                : `Confirmations (${missingConfirmationIds.length})`}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            disabled={!!batchProgress || reminderTargetIds.length === 0}
            onClick={() => void sendDayOfReminders()}
          >
            <Mail className="mr-1.5 size-3.5" />
            {batchProgress?.kind === "reminder"
              ? `Envoi ${batchProgress.done}/${batchProgress.total}…`
              : `Rappel J-0 (${reminderTargetIds.length})`}
          </Button>
          <Button size="sm" variant="outline" disabled={exporting || !profiles} onClick={() => void exportRows("csv")}>
            CSV
          </Button>
          <Button size="sm" variant="outline" disabled={exporting || !profiles} onClick={() => void exportRows("xlsx")}>
            XLSX
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => void deleteEvent()}
          >
            Supprimer
          </Button>
        </div>
      </div>

      {manualPanelMode ? (
        <CashSalePanel
          key={manualPanelMode}
          initialMode={manualPanelMode}
          eventId={event.id}
          tiers={tiers}
          profiles={profiles}
          roster={roster}
          onCreated={async (ticketId) => {
            setManualPanelMode(null);
            onChange();
            await sendBatchInChunks([ticketId], "confirmation", {
              force: false,
              silentIfEmpty: true,
            });
          }}
          onClose={() => setManualPanelMode(null)}
        />
      ) : null}

      {editingEvent ? (
        <div className="mt-4 grid gap-2.5 rounded-xl border border-border bg-muted/30 p-4 sm:grid-cols-2">
          <Input
            placeholder="Titre"
            value={evDraft.title}
            onChange={(e) => setEvDraft({ ...evDraft, title: e.target.value })}
          />
          <Input
            type="datetime-local"
            value={evDraft.starts_at}
            onChange={(e) => setEvDraft({ ...evDraft, starts_at: e.target.value })}
          />
          <Input
            placeholder="Lieu"
            value={evDraft.location}
            onChange={(e) => setEvDraft({ ...evDraft, location: e.target.value })}
          />
          <Input
            type="number"
            min={1}
            placeholder="Capacité"
            value={evDraft.capacity}
            onChange={(e) => setEvDraft({ ...evDraft, capacity: e.target.value })}
          />
          <Input
            className="sm:col-span-2"
            placeholder="Description"
            value={evDraft.description}
            onChange={(e) => setEvDraft({ ...evDraft, description: e.target.value })}
          />
          <div className="flex gap-2 sm:col-span-2">
            <Button size="sm" onClick={() => void saveEventEdits()}>
              Enregistrer
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditingEvent(false)}>
              Annuler
            </Button>
          </div>
        </div>
      ) : null}

      {active.length ? (
        <div className="mt-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={ticketQuery}
                onChange={(e) => setTicketQuery(e.target.value)}
                placeholder="Chercher un élève…"
                className="h-9 pl-9"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "Tous"],
                  [
                    "cash_pending",
                    `Espèces en attente${revenue.cashPendingCount ? ` (${revenue.cashPendingCount})` : ""}`,
                  ],
                  ["reserved", "Réservés"],
                  ["paid", "Payés"],
                  ["used", "Entrés"],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTicketStatus(k)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    ticketStatus === k
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nom</TableHead>
                <TableHead>Âge</TableHead>
                <TableHead className="hidden sm:table-cell">Classe</TableHead>
                <TableHead className="hidden sm:table-cell">Tarif</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredTickets.map((t) => {
                const h = ticketHolder(t, profiles);
                const age = ageOf(t);
                const minor = isMinor(age);
                const isCash = t.payment_method === "cash";
                return (
                  <TableRow
                    key={t.id}
                    className={minor ? "bg-yellow-100 dark:bg-yellow-400/20" : ""}
                  >
                    <TableCell className="font-medium">
                      <span className={minor ? "rounded bg-yellow-300 px-1.5 text-slate-950" : ""}>
                        {h.name}
                      </span>
                      {h.adherent ? (
                        <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                          Adhérent
                        </span>
                      ) : null}
                      {h.isGuest ? (
                        <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          Sans compte
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell
                      className={`tabular-nums ${minor ? "font-bold text-yellow-800" : ""}`}
                    >
                      {age ?? "—"}
                      {minor ? " · mineur" : ""}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {classLabel(h.classTrack) || "—"}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {tierById.get(t.tier_id)?.name}
                    </TableCell>
                    <TableCell>
                      <span>{TICKET_STATUS_LABEL[t.status]}</span>
                      {isCash ? (
                        <span className="ml-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                          {t.status === "reserved" ? "Espèces en attente" : "Espèces"}
                        </span>
                      ) : t.payment_method === "free" ? (
                        <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          Gratuit
                        </span>
                      ) : t.status === "paid" || t.status === "used" ? (
                        <span className="ml-1.5 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                          HelloAsso
                        </span>
                      ) : null}
                      {t.confirmation_sent_at ? (
                        <span className="ml-1.5 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                          ✓ Mail
                        </span>
                      ) : null}
                      {t.reminder_sent_at ? (
                        <span className="ml-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300">
                          ✓ J-0
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="space-x-2 text-right">
                      {t.status === "reserved" ? (
                        <>
                          <Button size="sm" onClick={() => void setStatus([t.id], "paid", "cash")}>
                            Confirmer espèces
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void setStatus([t.id], "paid", "online")}
                          >
                            Payé en ligne
                          </Button>
                        </>
                      ) : null}
                      {t.status === "paid" ? (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={sendingTicketId === t.id}
                            onClick={() => void resendOneTicket(t.id)}
                          >
                            {sendingTicketId === t.id ? "Envoi…" : "Renvoyer QR"}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void setStatus([t.id], "reserved")}
                          >
                            Annuler paiement
                          </Button>
                        </>
                      ) : null}
                      {t.status !== "used" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void setStatus([t.id], "cancelled")}
                        >
                          Annuler
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : null}

      <details className="mt-5 group">
        <summary className="cursor-pointer text-sm font-medium text-muted-foreground">
          Tarifs & import des paiements
        </summary>
        <div className="mt-5 space-y-2.5">
          <p className="text-sm font-medium">Tarifs & conditions d'éligibilité</p>
          {tiers.map((t) => {
            const elig = (t.eligibility ?? "all") as TierEligibility;
            const isEditing = editingTierId === t.id;
            return isEditing ? (
              <div
                key={t.id}
                className="grid gap-2 rounded-xl border border-border bg-muted/30 p-3 sm:grid-cols-5"
              >
                <Input
                  value={tierDraft.name}
                  onChange={(e) => setTierDraft({ ...tierDraft, name: e.target.value })}
                  placeholder="Nom"
                />
                <Input
                  type="number"
                  min={0}
                  step="0.5"
                  value={tierDraft.price}
                  onChange={(e) => setTierDraft({ ...tierDraft, price: e.target.value })}
                  placeholder="Prix €"
                />
                <select
                  value={tierDraft.eligibility}
                  onChange={(e) =>
                    setTierDraft({ ...tierDraft, eligibility: e.target.value as TierEligibility })
                  }
                  className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  <option value="all">Ouvert à tous</option>
                  <option value="adherent">Adhérents BDE uniquement</option>
                  <option value="non_adherent">Non-adhérents uniquement</option>
                </select>
                <Input
                  type="number"
                  min={1}
                  value={tierDraft.quota}
                  onChange={(e) => setTierDraft({ ...tierDraft, quota: e.target.value })}
                  placeholder="Quota (vide = illimité)"
                />
                <div className="flex gap-1.5">
                  <Button size="sm" onClick={() => void saveTierEdit(t.id)}>
                    OK
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditingTierId(null)}>
                    Annuler
                  </Button>
                </div>
              </div>
            ) : (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-background px-3.5 py-2 text-sm"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{t.name}</span>
                  <span className="font-mono-meta font-semibold">{formatPrice(t.price_cents)}</span>
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
                    {TIER_ELIGIBILITY_LABEL[elig]}
                  </span>
                  {t.quota ? (
                    <span className="text-xs text-muted-foreground">· {t.quota} places</span>
                  ) : null}
                  {t.sales_end ? (
                    <span className="text-xs text-muted-foreground">
                      · jusqu'au {new Date(t.sales_end).toLocaleString("fr-FR")}
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingTierId(t.id);
                      setTierDraft({
                        name: t.name,
                        price: String(t.price_cents / 100),
                        quota: t.quota ? String(t.quota) : "",
                        eligibility: elig,
                      });
                    }}
                  >
                    Modifier
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void delTier(t.id)}>
                    Supprimer
                  </Button>
                </div>
              </div>
            );
          })}

          <div className="grid gap-2 pt-1 sm:grid-cols-6">
            <Input
              placeholder="Nom (ex. Tarif Adhérent)"
              value={tier.name}
              onChange={(e) => setTier({ ...tier, name: e.target.value })}
            />
            <Input
              type="number"
              min={0}
              step="0.5"
              placeholder="Prix €"
              value={tier.price}
              onChange={(e) => setTier({ ...tier, price: e.target.value })}
            />
            <select
              aria-label="Éligibilité du tarif"
              value={tier.eligibility}
              onChange={(e) => setTier({ ...tier, eligibility: e.target.value as TierEligibility })}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
            >
              <option value="all">Ouvert à tous</option>
              <option value="adherent">Adhérents BDE</option>
              <option value="non_adherent">Non-adhérents</option>
            </select>
            <Input
              type="number"
              min={1}
              placeholder="Quota optionnel"
              value={tier.quota}
              onChange={(e) => setTier({ ...tier, quota: e.target.value })}
            />
            <Input
              type="datetime-local"
              value={tier.sales_end}
              onChange={(e) => setTier({ ...tier, sales_end: e.target.value })}
            />
            <Button size="sm" onClick={() => void addTier()}>
              Ajouter tarif
            </Button>
          </div>
        </div>

        {/* Import intelligent des paiements (email ou nom/prénom avec tolérance 1 lettre + garde homonymes) */}
        <div className="mt-5 rounded-xl border border-dashed border-border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Label className="text-sm font-medium">
                Rapprocher un fichier de paiements (.csv / .xlsx — par email ou par nom/prénom)
              </Label>
              <p className="text-xs text-muted-foreground">
                Gère les majuscules, accents et écarts d'1 lettre. Les homonymes (même nom ou même
                prénom) et écarts de montant sont signalés avant validation.
              </p>
            </div>
            <Input
              type="file"
              accept=".xlsx,.xls,.csv,.tsv"
              className="max-w-xs"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importPaymentsFile(f);
                e.currentTarget.value = "";
              }}
            />
          </div>

          {paymentResults ? (
            <CsvMatchReviewPanel
              title="Vérification des paiements avant activation des QR codes"
              results={paymentResults}
              candidates={paymentCandidates}
              selectedByRow={selectedTicketsByRow}
              setSelectedByRow={setSelectedTicketsByRow}
              busy={applyingPayments}
              onCancel={() => {
                setPaymentResults(null);
                setSelectedTicketsByRow({});
              }}
              onConfirm={() => void applyPaymentMatches()}
              confirmLabel={`Activer ${[...new Set(Object.values(selectedTicketsByRow).filter(Boolean))].length} billet(s) payé(s)`}
              checkAmountMismatch={(row, chosenId) => {
                if (row.amountCents == null || !chosenId) return null;
                const tk = active.find((t) => t.id === chosenId);
                if (!tk) return null;
                const tr = tierById.get(tk.tier_id);
                if (!tr || tr.price_cents === row.amountCents) return null;
                return `Montant CSV (${formatPrice(row.amountCents)}) ≠ tarif réservé (${formatPrice(tr.price_cents)})`;
              }}
            />
          ) : null}
        </div>
      </details>
    </article>
  );
}

function CsvMatchReviewPanel({
  title,
  results,
  candidates,
  selectedByRow,
  setSelectedByRow,
  busy,
  onCancel,
  onConfirm,
  confirmLabel,
  extraControls,
  onAddUnmatched,
  checkAmountMismatch,
}: {
  title: string;
  results: RowMatchResult[];
  candidates: MatchCandidate[];
  selectedByRow: Record<number, string>;
  setSelectedByRow: React.Dispatch<React.SetStateAction<Record<number, string>>>;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  confirmLabel: string;
  extraControls?: React.ReactNode;
  onAddUnmatched?: (m: RowMatchResult) => void;
  checkAmountMismatch?: (row: RowMatchResult["row"], chosenId: string | undefined) => string | null;
}) {
  const counts = {
    exact: results.filter((r) => r.confidence === "exact").length,
    fuzzy: results.filter((r) => r.confidence === "fuzzy").length,
    ambiguous: results.filter((r) => r.confidence === "ambiguous").length,
    unmatched: results.filter((r) => r.confidence === "unmatched").length,
  };

  const candById = useMemo(() => new Map(candidates.map((c) => [c.id, c])), [candidates]);

  return (
    <div className="mt-4 space-y-3 rounded-xl border border-border bg-background p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">{title}</p>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
            {counts.exact} exact(s)
          </span>
          {counts.fuzzy > 0 ? (
            <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 font-medium text-sky-700 dark:text-sky-300">
              {counts.fuzzy} proche(s) (1 lettre)
            </span>
          ) : null}
          {counts.ambiguous > 0 ? (
            <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 font-semibold text-amber-800 dark:text-amber-300">
              {counts.ambiguous} homonyme(s) à départager
            </span>
          ) : null}
          {counts.unmatched > 0 ? (
            <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 font-medium text-rose-700 dark:text-rose-300">
              {counts.unmatched} non reconnu(s)
            </span>
          ) : null}
        </div>
      </div>

      {extraControls ? <div>{extraControls}</div> : null}

      <div className="max-h-80 overflow-y-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">Inclure</TableHead>
              <TableHead>Ligne CSV</TableHead>
              <TableHead>Diagnostic</TableHead>
              <TableHead>Élève correspondant</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {results.map((m) => {
              const chosenId = selectedByRow[m.row.rowIndex] ?? "";
              const chosenCand = chosenId ? candById.get(chosenId) : undefined;
              const amountWarn = checkAmountMismatch?.(m.row, chosenId);
              const poolForDropdown =
                m.candidates.length > 0 ? m.candidates.map((x) => x.candidate) : candidates;

              return (
                <TableRow key={m.row.rowIndex}>
                  <TableCell>
                    <input
                      type="checkbox"
                      aria-label={`Inclure ${m.row.rawSummary}`}
                      checked={Boolean(chosenId)}
                      disabled={!chosenId && !m.matchedCandidateId}
                      onChange={(e) => {
                        setSelectedByRow((prev) => {
                          const next = { ...prev };
                          if (e.target.checked && m.matchedCandidateId) {
                            next[m.row.rowIndex] = m.matchedCandidateId;
                          } else {
                            delete next[m.row.rowIndex];
                          }
                          return next;
                        });
                      }}
                    />
                  </TableCell>
                  <TableCell className="text-xs font-medium">
                    {m.row.rawSummary}
                    {m.row.amountCents != null ? (
                      <span className="ml-1.5 font-mono-meta text-muted-foreground">
                        ({formatPrice(m.row.amountCents)})
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-xs">
                    {m.confidence === "exact" ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="size-3.5" /> Exact
                      </span>
                    ) : m.confidence === "fuzzy" ? (
                      <span className="inline-flex items-center gap-1 font-medium text-sky-700 dark:text-sky-300">
                        {m.note}
                      </span>
                    ) : m.confidence === "ambiguous" ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300">
                        <AlertTriangle className="size-3.5" /> {m.note}
                      </span>
                    ) : (
                      <span className="text-rose-600 dark:text-rose-400">Non trouvé</span>
                    )}
                    {amountWarn ? (
                      <p className="mt-0.5 font-semibold text-amber-700 dark:text-amber-300">
                        {amountWarn}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-xs">
                    {m.confidence === "ambiguous" || m.confidence === "fuzzy" ? (
                      <select
                        aria-label={`Choisir l'élève pour ${m.row.rawSummary}`}
                        value={chosenId}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSelectedByRow((prev) => {
                            const next = { ...prev };
                            if (val) next[m.row.rowIndex] = val;
                            else delete next[m.row.rowIndex];
                            return next;
                          });
                        }}
                        className="h-8 w-full max-w-xs rounded-md border border-input bg-background px-2 text-xs"
                      >
                        <option value="">— Choisir manuellement —</option>
                        {poolForDropdown.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    ) : m.confidence === "exact" && chosenCand ? (
                      <span>{chosenCand.label}</span>
                    ) : m.confidence === "unmatched" ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Associer manuellement ${m.row.rawSummary}`}
                          value={chosenId}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSelectedByRow((prev) => {
                              const next = { ...prev };
                              if (val) next[m.row.rowIndex] = val;
                              else delete next[m.row.rowIndex];
                              return next;
                            });
                          }}
                          className="h-8 max-w-[210px] rounded-md border border-input bg-background px-2 text-xs"
                        >
                          <option value="">— Associer à un élève —</option>
                          {candidates.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        {onAddUnmatched ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            onClick={() => onAddUnmatched(m)}
                          >
                            <UserPlus className="mr-1 size-3" /> Ajouter au roster
                          </Button>
                        ) : null}
                      </div>
                    ) : (
                      <span>{chosenCand?.label ?? "—"}</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={busy}>
          Annuler
        </Button>
        <Button size="sm" onClick={onConfirm} disabled={busy}>
          {busy ? "Application…" : confirmLabel}
        </Button>
      </div>
    </div>
  );
}

export function ShopAdmin() {
  const qc = useQueryClient();
  const { data: profiles } = useProfiles();
  const { data } = useQuery({
    queryKey: ["admin_shop"],
    queryFn: async () => {
      const [p, o] = await Promise.all([
        db.from("hoodie_products").select("*").order("created_at"),
        db.from("hoodie_orders").select("*").order("created_at", { ascending: false }),
      ]);
      if (p.error || o.error) throw p.error ?? o.error;
      return { products: p.data as HoodieProduct[], orders: o.data as HoodieOrderRow[] };
    },
  });
  const [form, setForm] = useState({
    name: "Sweat BDE",
    price: "",
    colors: "",
    nickname_max: "12",
  });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["admin_shop"] });
    void qc.invalidateQueries({ queryKey: ["hoodie_products"] });
  };

  async function createProduct() {
    if (!form.price) return void toast.error("Prix requis.");
    const { error } = await db.from("hoodie_products").insert({
      name: form.name.trim(),
      price_cents: Math.round(Number(form.price) * 100),
      colors: form.colors
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean),
      nickname_max: Number(form.nickname_max) || 12,
    });
    if (error) return void toast.error(error.message);
    toast.success("Article créé.");
    refresh();
  }
  async function toggle(p: HoodieProduct) {
    await db.from("hoodie_products").update({ active: !p.active }).eq("id", p.id);
    refresh();
  }
  async function advance(ids: string[]) {
    const orders = (data?.orders ?? []).filter((o) => ids.includes(o.id));
    for (const o of orders) {
      const next = nextOrderStatus(o.status);
      if (next) await db.from("hoodie_orders").update({ status: next }).eq("id", o.id);
    }
    setSelected(new Set());
    toast.success("Commandes avancées.");
    refresh();
  }
  async function importFile(file: File) {
    const emails = await readPaidEmails(file);
    const ids = (data?.orders ?? [])
      .filter(
        (o) =>
          o.status === "pending_payment" &&
          emails.has((profiles?.get(o.user_id)?.email ?? "").toLowerCase()),
      )
      .map((o) => o.id);
    if (!ids.length) return void toast.error("Aucune commande en attente ne correspond.");
    const { error } = await db.from("hoodie_orders").update({ status: "paid" }).in("id", ids);
    if (error) return void toast.error(error.message);
    toast.success(`${ids.length} commande(s) marquée(s) payée(s).`);
    refresh();
  }
  async function exportOrders(kind: "csv" | "xlsx") {
    const rows = (data?.orders ?? [])
      .filter((o) => o.status !== "cancelled")
      .map((o) => {
        const p = profiles?.get(o.user_id);
        return {
          Nom: fullName(p),
          Email: p?.email ?? "",
          Classe: classLabel(p?.class_track),
          Taille: o.size,
          Couleur: o.color ?? "",
          Surnom: o.nickname ?? "",
          Statut: ORDER_STATUS_LABEL[o.status],
        };
      });
    if (kind === "csv") download(rowsToCsv(rows), "text/csv", "commandes-sweats.csv");
    else
      download(
        (await rowsToXlsx(rows)) as BlobPart,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "commandes-sweats.xlsx",
      );
  }

  const orders = data?.orders ?? [];
  return (
    <div className="space-y-5">
      <div className={box}>
        <p className="mb-3 font-medium">Articles</p>
        {data?.products.map((p) => (
          <div key={p.id} className="flex items-center justify-between py-1 text-sm">
            <span>
              {p.name} · {formatPrice(p.price_cents)} · {p.active ? "commandes ouvertes" : "fermé"}
            </span>
            <Button size="sm" variant="outline" onClick={() => void toggle(p)}>
              {p.active ? "Fermer" : "Ouvrir"}
            </Button>
          </div>
        ))}
        <div className="mt-3 grid gap-2 sm:grid-cols-5">
          <Input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Nom"
          />
          <Input
            type="number"
            min={0}
            step="0.5"
            value={form.price}
            onChange={(e) => setForm({ ...form, price: e.target.value })}
            placeholder="Prix €"
          />
          <Input
            value={form.colors}
            onChange={(e) => setForm({ ...form, colors: e.target.value })}
            placeholder="Couleurs (virgules)"
          />
          <Input
            type="number"
            min={1}
            max={30}
            value={form.nickname_max}
            onChange={(e) => setForm({ ...form, nickname_max: e.target.value })}
            placeholder="Surnom max"
          />
          <Button size="sm" onClick={() => void createProduct()}>
            Créer l'article
          </Button>
        </div>
      </div>
      <div className={box}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-medium">
            {orders.filter((o) => o.status !== "cancelled").length} commande(s)
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!selected.size} onClick={() => void advance([...selected])}>
              Étape suivante ({selected.size})
            </Button>
            <Button size="sm" variant="outline" onClick={() => exportOrders("csv")}>
              CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => exportOrders("xlsx")}>
              XLSX
            </Button>
          </div>
        </div>
        <div className="mt-3">
          <Label className="text-sm">
            Importer les paiements (.xlsx / .csv avec une colonne email)
          </Label>
          <Input
            type="file"
            accept=".xlsx,.xls,.csv"
            className="mt-2"
            onChange={(e) => e.target.files?.[0] && void importFile(e.target.files[0])}
          />
        </div>
        {orders.length ? (
          <Table className="mt-4">
            <TableHeader>
              <TableRow>
                <TableHead />
                <TableHead>Nom</TableHead>
                <TableHead>Taille</TableHead>
                <TableHead>Surnom</TableHead>
                <TableHead>Statut</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((o) => (
                <TableRow key={o.id}>
                  <TableCell>
                    <input
                      type="checkbox"
                      aria-label="Sélectionner"
                      checked={selected.has(o.id)}
                      disabled={!nextOrderStatus(o.status)}
                      onChange={(e) => {
                        const s = new Set(selected);
                        if (e.target.checked) s.add(o.id);
                        else s.delete(o.id);
                        setSelected(s);
                      }}
                    />
                  </TableCell>
                  <TableCell>{fullName(profiles?.get(o.user_id))}</TableCell>
                  <TableCell>
                    {o.size}
                    {o.color ? ` · ${o.color}` : ""}
                  </TableCell>
                  <TableCell>{o.nickname ?? "—"}</TableCell>
                  <TableCell>{ORDER_STATUS_LABEL[o.status]}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </div>
    </div>
  );
}

function CashSalePanel({
  initialMode,
  eventId,
  tiers,
  profiles,
  roster,
  onCreated,
  onClose,
}: {
  initialMode: "cash" | "invite";
  eventId: string;
  tiers: TierRow[];
  profiles: Map<string, P> | undefined;
  roster: RosterEntry[];
  onCreated: (ticketId: string) => Promise<void>;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"cash" | "invite">(initialMode);
  const [invitationMessage, setInvitationMessage] = useState("");
  const defaultTierId =
    tiers.find((t) => t.eligibility === "adherent")?.id ??
    tiers.find((t) => t.price_cents > 0)?.id ??
    tiers[0]?.id ??
    "";

  const [lookup, setLookup] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [classTrack, setClassTrack] = useState("");
  const [age, setAge] = useState("");
  const [adherent, setAdherent] = useState(false);
  const external = toClassOption(classTrack) === "EXT";
  const [tierId, setTierId] = useState(defaultTierId);
  const [busy, setBusy] = useState(false);

  const pickTierForAdhesion = (isAdh: boolean) => {
    const match =
      tiers.find((t) => t.eligibility === (isAdh ? "adherent" : "non_adherent")) ??
      tiers.find((t) => t.eligibility === "all") ??
      tiers[0];
    if (match) setTierId(match.id);
  };

  const suggestions = useMemo(() => {
    const fold = (s: string) =>
      s
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
    const q = fold(lookup.trim());
    if (q.length < 2) return [];
    const out: {
      key: string;
      userId: string | null;
      firstName: string;
      lastName: string;
      email: string;
      classTrack: string;
      age: number | null;
      adherent: boolean;
      source: "compte" | "liste";
    }[] = [];
    const seen = new Set<string>();

    if (profiles) {
      for (const p of profiles.values()) {
        const hay = fold(
          `${p.first_name ?? ""} ${p.last_name ?? ""} ${p.email ?? ""} ${p.class_track ?? ""} ${classLabel(p.class_track)}`,
        );
        if (!hay.includes(q)) continue;
        const k = `${fold(p.first_name ?? "")}|${fold(p.last_name ?? "")}`;
        seen.add(k);
        out.push({
          key: `p:${p.id}`,
          userId: p.id,
          firstName: p.first_name ?? "",
          lastName: p.last_name ?? "",
          email: p.email ?? "",
          classTrack: p.class_track ?? "",
          age: p.age ?? null,
          adherent: toClassOption(p.class_track) !== "EXT" && Boolean(p.adhesion_status),
          source: "compte",
        });
        if (out.length >= 10) break;
      }
    }

    if (out.length < 10) {
      for (const r of roster) {
        const hay = fold(
          `${r.first_name} ${r.last_name} ${r.class_track} ${classLabel(r.class_track)}`,
        );
        if (!hay.includes(q)) continue;
        const k = `${fold(r.first_name)}|${fold(r.last_name)}`;
        if (seen.has(k)) continue;
        out.push({
          key: `r:${r.id}`,
          userId: null,
          firstName: r.first_name,
          lastName: r.last_name,
          email: "",
          classTrack: r.class_track,
          age: null,
          adherent: toClassOption(r.class_track) !== "EXT" && Boolean(r.adhesion_status),
          source: "liste",
        });
        if (out.length >= 10) break;
      }
    }
    return out;
  }, [lookup, profiles, roster]);

  async function submit() {
    if (!tierId) return void toast.error("Ajoute d'abord au moins un tarif sur l'événement.");
    if (
      mode === "cash" &&
      external &&
      tiers.some((t) => t.id === tierId && t.eligibility === "adherent")
    )
      return void toast.error("Choisis un tarif ouvert aux invités Non-Stan.");
    if (!selectedUserId && (!firstName.trim() || !lastName.trim())) {
      return void toast.error("Prénom et nom requis.");
    }
    setBusy(true);
    try {
      const isInvite = mode === "invite";
      const { data: ticketId, error } = await db.rpc("admin_create_cash_ticket", {
        _event: eventId,
        _tier: tierId,
        _user_id: selectedUserId,
        _first_name: selectedUserId ? null : firstName.trim(),
        _last_name: selectedUserId ? null : lastName.trim(),
        _email: selectedUserId ? null : email.trim() || null,
        _class_track: selectedUserId ? null : classTrack.trim() || null,
        _age: selectedUserId ? null : age ? Number(age) : null,
        _adherent: selectedUserId ? null : !external && adherent,
        _free: isInvite,
        _message: invitationMessage.trim() || null,
      });
      if (error) throw error;
      if (!selectedUserId && external && firstName.trim()) {
        const { data: sess } = await supabase.auth.getSession();
        const token = sess.session?.access_token;
        if (token) {
          void addExterneToRoster({
            data: { accessToken: token, firstName: firstName.trim(), lastName: lastName.trim() },
          }).catch(() => {});
        }
      }
      const tr = tiers.find((t) => t.id === tierId);
      const hasRecipientEmail = Boolean(email.trim() || selectedUserId);
      toast.success(
        isInvite
          ? `Invitation créée (0 €) !${hasRecipientEmail ? " Envoi du QR par e-mail…" : ""}`
          : `Paiement espèces enregistré (${tr ? formatPrice(tr.price_cents) : ""}) !${hasRecipientEmail ? " Envoi du QR par e-mail…" : ""}`,
      );
      await onCreated(ticketId as string);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Impossible d'enregistrer le billet.");
    } finally {
      setBusy(false);
    }
  }

  const isInvite = mode === "invite";

  return (
    <div
      className={`mt-4 space-y-3 rounded-xl border p-4 ${
        isInvite ? "border-primary/35 bg-primary/[0.04]" : "border-amber-500/35 bg-amber-500/[0.05]"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-foreground">
            {isInvite
              ? "Envoyer une invitation / billet offert (0 €)"
              : "Encaisser un billet en espèces"}
          </p>
          <p className="text-xs text-muted-foreground">
            Recherche un élève (compte ou Google Sheet) ou ajoute une personne manuellement. Le
            billet est validé immédiatement et le QR code est envoyé par e-mail si une adresse est
            renseignée.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant={!isInvite ? "default" : "outline"}
            onClick={() => setMode("cash")}
          >
            Espèces
          </Button>
          <Button
            size="sm"
            variant={isInvite ? "default" : "outline"}
            onClick={() => setMode("invite")}
          >
            Invitation (0 €)
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Fermer
          </Button>
        </div>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={lookup}
          onChange={(e) => {
            setLookup(e.target.value);
            setSelectedUserId(null);
          }}
          placeholder="Rechercher un élève dans les comptes ou le Google Sheet…"
          className="h-9 pl-9"
        />
        {suggestions.length > 0 ? (
          <div className="mt-1.5 divide-y divide-border/60 rounded-lg border border-border bg-card shadow-sm">
            {suggestions.map((s) => (
              <button
                key={s.key}
                type="button"
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-muted/60"
                onClick={() => {
                  setSelectedUserId(s.userId);
                  setFirstName(s.firstName);
                  setLastName(s.lastName);
                  setEmail(s.email);
                  setClassTrack(toClassOption(s.classTrack) || s.classTrack);
                  setAge(s.age ? String(s.age) : "");
                  setAdherent(s.adherent);
                  pickTierForAdhesion(s.adherent);
                  setLookup("");
                }}
              >
                <span className="font-medium text-foreground">
                  {s.firstName} {s.lastName}
                  {s.classTrack ? ` · ${classLabel(s.classTrack)}` : ""}
                  {s.email ? ` · ${s.email}` : ""}
                </span>
                <span className="shrink-0 text-[10px] text-muted-foreground">
                  {s.adherent ? "Adhérent" : "Non-adhérent"} ·{" "}
                  {s.source === "compte" ? "Compte" : "Liste Sheet"}
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {selectedUserId ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
          <span>
            Compte lié :{" "}
            <strong>
              {firstName} {lastName}
            </strong>{" "}
            ({email}) · {adherent ? "Adhérent BDE" : "Non-adhérent"}
          </span>
          <button
            type="button"
            className="text-muted-foreground underline hover:text-foreground"
            onClick={() => {
              setSelectedUserId(null);
              setFirstName("");
              setLastName("");
              setEmail("");
              setClassTrack("");
              setAge("");
              setAdherent(false);
            }}
          >
            Effacer
          </button>
        </div>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-3">
          <Input
            placeholder="Prénom *"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
          />
          <Input
            placeholder="Nom *"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
          />
          <select
            aria-label="Classe"
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            value={classTrack}
            onChange={(e) => {
              setClassTrack(e.target.value);
              if (e.target.value === "EXT") {
                setAdherent(false);
                pickTierForAdhesion(false);
              }
            }}
          >
            <option value="">Classe (optionnel)</option>
            {classTrack && !toClassOption(classTrack) && (
              <option value={classTrack}>{classTrack}</option>
            )}
            {CLASS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <Input
            type="email"
            placeholder="Email (pour envoyer le QR)"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="sm:col-span-2"
          />
          <Input
            type="number"
            min={14}
            max={40}
            placeholder="Âge (optionnel)"
            value={age}
            onChange={(e) => setAge(e.target.value)}
          />
        </div>
      )}

      <div className="space-y-1">
        <textarea
          rows={2}
          value={invitationMessage}
          onChange={(e) => setInvitationMessage(e.target.value)}
          placeholder={
            isInvite
              ? "Message personnalisé (optionnel, affiché dans l'e-mail d'invitation)…"
              : "Message personnalisé (optionnel, affiché dans l'e-mail de confirmation)…"
          }
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {!isInvite ? (
          <select
            aria-label="Tarif espèces"
            value={tierId}
            onChange={(e) => setTierId(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            {tiers.map((t) => (
              <option key={t.id} value={t.id} disabled={external && t.eligibility === "adherent"}>
                {t.name} ({formatPrice(t.price_cents)})
              </option>
            ))}
          </select>
        ) : (
          <span className="inline-flex h-9 items-center rounded-md border border-primary/30 bg-primary/10 px-3 text-xs font-semibold text-primary">
            Invitation BDE · Gratuit (0 €)
          </span>
        )}
        {!selectedUserId ? (
          <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={!external && adherent}
              disabled={external}
              onChange={(e) => {
                setAdherent(e.target.checked);
                pickTierForAdhesion(e.target.checked);
              }}
            />
            Adhérent BDE
          </label>
        ) : null}
        <Button size="sm" disabled={busy} onClick={() => void submit()}>
          {busy
            ? "Enregistrement…"
            : isInvite
              ? "Envoyer l'invitation"
              : "Valider paiement espèces"}
        </Button>
      </div>
    </div>
  );
}
