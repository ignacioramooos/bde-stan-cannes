import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Banknote,
  CreditCard,
  Download,
  FileSpreadsheet,
  Ticket,
  Users,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { QuickRosterBar } from "./QuickRosterBar";
import { useAdminMetrics } from "@/hooks/use-bde-data";

import { rowsToCsv, rowsToXlsx, type ExportRow } from "@/lib/admin-exports";
import { AFTERCLASS_BAL_MASQUE_EVENT_ID } from "@/lib/afterclass";
import {
  allRows,
  fetchRoster,
  rosterRows,
  participantRows,
  hoodieOrdersToRows,
} from "@/lib/admin-exports";
import { classLabel } from "@/lib/afterclass-flow";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";

const fmtEur = (cents: number) =>
  (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

function download(data: BlobPart, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AdminDashboard() {
  const { data, isError, refetch } = useAdminMetrics();
  if (isError)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 py-4">
        Chiffres indisponibles. Vérifie la connexion.
        <Button variant="outline" onClick={() => void refetch()}>
          Réessayer
        </Button>
      </div>
    );
  const rev = data?.revenue;
  const byEvent = rev?.by_event ?? [];
  const chronological = [...byEvent].sort(
    (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at),
  );
  const currentCutoff = Date.now() - 6 * 3600000;
  const currentEvent =
    byEvent.find(
      (e) =>
        e.event_id === AFTERCLASS_BAL_MASQUE_EVENT_ID && Date.parse(e.starts_at) > currentCutoff,
    ) ??
    chronological.find((e) => Date.parse(e.starts_at) > currentCutoff) ??
    chronological.at(-1);
  const cards = [
    {
      label: "Fonds Récoltés",
      value: rev ? fmtEur(rev.total_cents) : "—",
      sub: rev
        ? `${rev.paid_count} billet(s) vendu(s) · ${fmtEur(rev.online_cents)} HelloAsso · ${fmtEur(rev.cash_cents)} espèces`
        : undefined,
      icon: Wallet,
    },
    {
      label: "Billets vendus",
      value: currentEvent ? currentEvent.paid_count : "—",
      sub: currentEvent
        ? `${currentEvent.title}${(currentEvent.free_count ?? 0) > 0 ? ` · ${currentEvent.free_count} invitation(s)` : ""}`
        : "Aucun événement actif",
      icon: Ticket,
    },
    {
      label: "Espèces à encaisser",
      value: rev ? fmtEur(rev.cash_pending_cents) : "—",
      sub: rev ? `${rev.cash_pending_count} réservation(s) en attente d'espèces` : undefined,
      icon: Banknote,
    },
    {
      label: "Total Adhérents",
      value: data?.members ?? "—",
      sub: data ? `${data.activePolls} sondage(s) actif(s)` : undefined,
      icon: Users,
    },
  ];
  const eventsWithActivity = byEvent.filter(
    (e) =>
      e.paid_count > 0 ||
      (e.free_count ?? 0) > 0 ||
      e.cash_pending_count > 0 ||
      e.online_pending_count > 0,
  );
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(({ label, value, sub, icon: Icon }) => (
          <div
            key={label}
            className="rounded-2xl border border-border/80 bg-card p-6 transition-colors hover:border-border"
          >
            <div className="flex items-center justify-between text-muted-foreground">
              <p className="text-sm font-medium">{label}</p>
              <span className="inline-flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-4" />
              </span>
            </div>
            <p className="font-display mt-3 text-3xl font-bold tabular-nums text-foreground">
              {value}
            </p>
            {sub ? <p className="mt-1.5 text-xs text-muted-foreground">{sub}</p> : null}
          </div>
        ))}
      </div>

      <QuickRosterBar />

      {eventsWithActivity.length > 0 ? (
        <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-5 py-4">
            <div>
              <h3 className="text-base font-semibold text-foreground">
                Recettes billetterie par événement
              </h3>
              <p className="text-xs text-muted-foreground">
                Montants réellement encaissés (billets payés et entrés, hors événements de test).
              </p>
            </div>
            {rev ? (
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <CreditCard className="size-3.5 text-primary" />
                  HelloAsso :{" "}
                  <strong className="text-foreground">{fmtEur(rev.online_cents)}</strong> (
                  {rev.online_count})
                </span>
                <span className="inline-flex items-center gap-1">
                  <Banknote className="size-3.5 text-emerald-600" />
                  Espèces : <strong className="text-foreground">{fmtEur(rev.cash_cents)}</strong> (
                  {rev.cash_count})
                </span>
              </div>
            ) : null}
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Événement</TableHead>
                <TableHead className="text-right">Vendus</TableHead>
                <TableHead className="text-right">Invit.</TableHead>
                <TableHead className="text-right">HelloAsso</TableHead>
                <TableHead className="text-right">Espèces</TableHead>
                <TableHead className="text-right">Espèces en attente</TableHead>
                <TableHead className="text-right">Total encaissé</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {eventsWithActivity.map((ev) => (
                <TableRow key={ev.event_id}>
                  <TableCell className="font-medium">{ev.title}</TableCell>
                  <TableCell className="text-right tabular-nums">{ev.paid_count}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {ev.free_count ?? 0}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {fmtEur(ev.online_cents)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{fmtEur(ev.cash_cents)}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {ev.cash_pending_count > 0
                      ? `${fmtEur(ev.cash_pending_cents)} (${ev.cash_pending_count})`
                      : "—"}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">
                    {fmtEur(ev.total_cents)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </div>
  );
}

const exportsList = [
  ["roster", "Liste officielle Roster"],
  ["participants", "Participants payés par classe"],
  ["profiles", "Comptes"],
  ["submissions", "Formulaires"],
  ["orders", "Commandes"],
] as const;

export function ExportManager() {
  const [tab, setTab] = useState("roster");
  const [filter, setFilter] = useState<"all" | "members" | "others">("all");
  const [selection, setSelection] = useState("");
  const roster = useQuery({
    queryKey: ["export_roster"],
    enabled: tab === "roster",
    queryFn: () => fetchRoster(supabase),
  });
  const events = useQuery({
    queryKey: ["export_events"],
    enabled: tab === "participants",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("events")
        .select("id,title,starts_at")
        .eq("test_only", false)
        .order("starts_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const eventId =
    selection ||
    events.data?.find((e) => e.id === AFTERCLASS_BAL_MASQUE_EVENT_ID)?.id ||
    events.data?.[0]?.id ||
    "";
  const participants = useQuery({
    queryKey: ["export_checkins", eventId],
    enabled: tab === "participants" && !!eventId,
    queryFn: () =>
      allRows((a, b) =>
        supabase
          .rpc("admin_event_checkins", { _event: eventId })
          .in("status", ["paid", "used"])
          .order("ticket_id")
          .range(a, b),
      ),
    refetchInterval: 15000,
  });
  const profiles = useQuery({
    queryKey: ["export_profiles"],
    enabled: tab === "profiles" || tab === "orders",
    queryFn: () =>
      allRows((a, b) =>
        supabase
          .from("profiles")
          .select("id,email,first_name,last_name,class_track,age,status,adhesion_status,created_at")
          .order("id")
          .range(a, b),
      ),
  });
  const orders = useQuery({
    queryKey: ["export_hoodie_orders"],
    enabled: tab === "orders",
    queryFn: () =>
      allRows((a, b) =>
        supabase
          .from("hoodie_orders")
          .select(
            "id,user_id,size,color,nickname,status,created_at,hoodie_products(name,price_cents)",
          )
          .neq("status", "cancelled")
          .order("created_at", { ascending: false })
          .order("id")
          .range(a, b),
      ),
  });
  const forms = useQuery({
    queryKey: ["export_form_submissions"],
    enabled: tab === "submissions",
    queryFn: () =>
      allRows((a, b) =>
        supabase
          .from("form_submissions")
          .select("id,form_id,answers,created_at")
          .order("created_at", { ascending: false })
          .order("id")
          .range(a, b),
      ),
  });
  const source =
    tab === "roster"
      ? [roster]
      : tab === "participants"
        ? [events, participants]
        : tab === "orders"
          ? [profiles, orders]
          : tab === "profiles"
            ? [profiles]
            : [forms];
  const error = source.find((q) => q.isError);
  const busy = source.some((q) => q.isLoading);
  const byId = new Map(profiles.data?.map((p) => [p.id, p]));
  function rows(): ExportRow[] {
    switch (tab) {
      case "roster":
        return rosterRows(roster.data?.students ?? [], filter);
      case "participants":
        return participantRows(participants.data ?? [], false);
      case "orders":
        return (orders.data ?? []).map((o) => {
          const p = byId.get(o.user_id);
          const [base] = hoodieOrdersToRows([
            {
              name: [p?.first_name, p?.last_name].filter(Boolean).join(" ") || "—",
              track: p?.class_track ?? "",
              member: p?.class_track !== "EXT" && p?.adhesion_status === true,
              size: o.size,
              price: o.hoodie_products ? o.hoodie_products.price_cents / 100 : null,
            },
          ]);
          return {
            ...base,
            Article: o.hoodie_products?.name ?? "",
            Couleur: o.color,
            Surnom: o.nickname,
            Statut: o.status,
            Date: o.created_at,
          };
        });
      case "profiles":
        return (profiles.data ?? []).map((p) => ({
          Prénom: p.first_name,
          Nom: p.last_name,
          Email: p.email,
          Filière: classLabel(p.class_track),
          Âge: p.age,
          Statut:
            p.status === "approved" ? "Validé" : p.status === "pending" ? "En attente" : "Refusé",
          "Adhérent BDE": p.class_track !== "EXT" && p.adhesion_status ? "Oui" : "Non",
          "Date inscription": new Date(p.created_at).toLocaleDateString("fr-FR"),
        }));
      default:
        return (forms.data ?? []).map((s) => {
          const answers =
            s.answers && typeof s.answers === "object" && !Array.isArray(s.answers)
              ? s.answers
              : {};
          const fields = Object.fromEntries(
            Object.entries(answers).map(([key, value]) => [
              key,
              typeof value === "object" ? JSON.stringify(value) : String(value ?? ""),
            ]),
          );
          return {
            ...fields,
            ID: s.id,
            Formulaire: s.form_id,
            Date: new Date(s.created_at).toLocaleString("fr-FR"),
          };
        });
    }
  }
  const list = rows();
  const headers = Object.keys(list[0] ?? {});
  const selectClass = "border rounded-lg bg-card px-3 py-2 text-sm w-full sm:w-auto max-w-full";
  return (
    <section className="space-y-5">
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto flex-wrap justify-start w-fit">
          {exportsList.map(([value, label]) => (
            <TabsTrigger key={value} value={value}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {tab === "roster" && (
        <div className="space-y-3">
          <select
            className={selectClass}
            aria-label="Adhésion"
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
          >
            <option value="all">Tous les élèves</option>
            <option value="members">Adhérents uniquement</option>
            <option value="others">Non-adhérents uniquement</option>
          </select>
          {roster.data?.warning && (
            <p role="alert" className="text-sm text-destructive">
              {roster.data.warning}
            </p>
          )}
        </div>
      )}
      {tab === "participants" && (
        <select
          className={selectClass}
          aria-label="Événement"
          value={eventId}
          onChange={(e) => setSelection(e.target.value)}
        >
          {events.data?.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </select>
      )}
      {error ? (
        <p role="alert">
          Export indisponible.{" "}
          <button className="underline" onClick={() => void error.refetch()}>
            Réessayer
          </button>
        </p>
      ) : busy ? (
        <p role="status">Chargement…</p>
      ) : !list.length ? (
        <p>Aucune donnée pour cette sélection.</p>
      ) : (
        <>
          <ExportActions
            title={
              (tab === "participants" ? "Liste complète + Mineurs" : "Exporter la sélection") +
              " (" +
              list.length +
              ")"
            }
            name={
              tab === "participants"
                ? "participants-" + eventId
                : tab === "roster"
                  ? "roster-" + filter
                  : tab
            }
            rows={list}
          />
          {tab === "participants" && (
            <ExportActions
              title="Tableau par colonnes de classe"
              name={"classes-" + eventId}
              rows={participantRows(participants.data ?? [], true)}
            />
          )}
          <div className="rounded-xl border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  {headers.map((k) => (
                    <TableHead key={k}>{k}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.slice(0, 5).map((r, i) => (
                  <TableRow key={i}>
                    {headers.map((k) => (
                      <TableCell key={k} className="max-w-60 truncate">
                        {String(r[k] ?? "")}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </section>
  );
}

function ExportActions({ title, name, rows }: { title: string; name: string; rows: ExportRow[] }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3 border-b pb-4">
      <h3 className="mr-auto">{title}</h3>
      <Button
        variant="outline"
        onClick={() => download(rowsToCsv(rows), "text/csv;charset=utf-8", name + ".csv")}
      >
        <Download />
        CSV
      </Button>
      <Button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            download(
              (await rowsToXlsx(rows)) as BlobPart,
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              name + ".xlsx",
            );
          } catch {
            toast.error("Export Excel indisponible. Réessaie ou télécharge le CSV.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <FileSpreadsheet />
        XLSX
      </Button>
    </div>
  );
}
