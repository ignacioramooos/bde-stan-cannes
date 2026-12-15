import { useEffect, useState } from "react";
import { classLabel } from "@/lib/afterclass-flow";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/lib/supabase";
import { downloadCsv } from "@/lib/admin-exports";
import { doorFilters, filterEntries, doorSummary, type DoorFilter } from "@/lib/door";
import { isMinor } from "@/lib/minor";

import { cannesDate } from "@/lib/cannes";
import type { CheckinRow as Row } from "@/lib/door";
const db = supabase;
const clock = (d: string | number) =>
  cannesDate(d, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const fmt = (d: string | null) =>
  d
    ? cannesDate(d, {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "";

export function CheckinsAdmin() {
  const qc = useQueryClient();
  const [eventId, setEventId] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<DoorFilter>("used");

  const {
    data: events = [],
    error: listError,
    refetch: retryEvents,
  } = useQuery<{ id: string; title: string; starts_at: string }[]>({
    queryKey: ["checkin_events"],
    queryFn: async () => {
      const { data, error } = await db
        .from("events")
        .select("id,title,starts_at")
        .order("starts_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  useEffect(() => {
    if (!eventId && events.length) {
      const next = [...events]
        .reverse()
        .find((e) => new Date(e.starts_at).getTime() >= Date.now() - 36 * 3600e3);
      const pick = next ?? events[0];
      if (pick) setEventId(pick.id);
    }
  }, [events, eventId]);

  const {
    data: rows = [],
    isLoading,
    isError,
    dataUpdatedAt,
    refetch,
  } = useQuery<Row[]>({
    queryKey: ["checkins", eventId],
    enabled: !!eventId,
    queryFn: async () => {
      const { data, error } = await db.rpc("admin_event_checkins", { _event: eventId });
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 15_000,
  });

  useEffect(() => {
    if (!eventId) return;
    const ch = db
      .channel(`checkins-${eventId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tickets", filter: `event_id=eq.${eventId}` },
        () => void qc.invalidateQueries({ queryKey: ["checkins", eventId] }),
      )
      .subscribe();
    return () => void db.removeChannel(ch);
  }, [eventId, qc]);

  const entered = rows.filter((r) => r.status === "used");
  const minorsIn = entered.filter((r) => isMinor(r.age)).length;
  const shown = filterEntries(rows, filter, q);
  const counts = doorSummary(rows, dataUpdatedAt);
  if (listError)
    return (
      <p role="alert">
        Impossible de charger la liste des événements.{" "}
        <button className="underline" onClick={() => void retryEvents()}>
          Réessayer
        </button>
      </p>
    );

  function exportCsv() {
    const ev = events.find((e) => e.id === eventId);
    downloadCsv(
      `entrees-${(ev?.title ?? "evenement").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`,
      shown.map((r) => ({
        Nom: r.name ?? "",
        Classe: classLabel(r.class_track),
        Âge: r.age ?? "",
        Mineur: r.age == null ? "À vérifier" : isMinor(r.age) ? "Oui" : "Non",
        Genre: r.gender ?? "",
        Adhérent: r.class_track !== "EXT" && r.adherent ? "Oui" : "Non",
        Tarif: r.tier ?? "",
        Prix: r.price_cents != null ? r.price_cents / 100 : "",
        Statut: r.status === "used" ? "entré" : r.status === "paid" ? "payé" : "réservé",
        "Heure d'entrée": fmt(r.used_at),
        "Scanné par": r.scanned_by ?? "",
        Méthode: r.method === "manual" ? "manuel" : r.method === "qr" ? "QR" : "",
      })),
    );
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Événement"
          value={eventId}
          onChange={(e) => setEventId(e.target.value)}
          className="min-h-11 w-full sm:w-auto max-w-full rounded-md border border-border bg-card px-3 text-sm"
        >
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </select>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Nom ou classe"
            placeholder="Nom ou classe"
            className="pl-9"
          />
        </div>
        <Button variant="outline" onClick={exportCsv} disabled={!shown.length}>
          <Download className="size-4" /> CSV
        </Button>
      </div>

      {isError && (
        <p role="alert" className="text-destructive">
          Actualisation impossible.{" "}
          <button className="underline" onClick={() => void refetch()}>
            Réessayer
          </button>
        </p>
      )}
      {dataUpdatedAt > 0 && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="grid grid-cols-2 gap-5 sm:flex sm:flex-wrap">
            {[
              [counts.arrived + " / " + counts.total, "Entrés"],
              [counts.expected, "Payés à venir"],
              [counts.recent, "Entrées (15 min)"],
              [minorsIn, "Mineurs entrés"],
            ].map(([value, label]) => (
              <div
                key={label}
                className={
                  label === "Mineurs entrés" && minorsIn > 0
                    ? "rounded-lg bg-yellow-300 px-2 text-slate-950"
                    : ""
                }
              >
                <b className="block text-2xl tabular-nums">{value}</b>
                <span className="text-sm">{label}</span>
              </div>
            ))}
            <button
              type="button"
              onClick={() => void refetch()}
              className="press inline-flex items-center gap-2 col-span-2 text-sm sm:ml-auto hover:underline"
            >
              {!isError && (
                <span className="size-2 rounded-full bg-emerald-500 motion-safe:animate-pulse" />
              )}{" "}
              Relevé à {clock(dataUpdatedAt)}
            </button>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary"
              style={{ width: (100 * counts.arrived) / Math.max(1, counts.total) + "%" }}
            />
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {doorFilters.map(([value, label]) => (
          <button
            key={value}
            className="press rounded-full border bg-card text-sm px-3 py-2 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <ul className="divide-y md:hidden">
        {shown.map((r) => (
          <li
            key={r.ticket_id}
            className={
              isMinor(r.age) ? "bg-yellow-100 dark:bg-yellow-400/20 p-3 text-sm" : "p-3 text-sm"
            }
          >
            <div className="flex flex-wrap justify-between gap-2">
              <b>{[r.name || "—", classLabel(r.class_track)].filter(Boolean).join(" · ")}</b>
              <span>
                {r.status === "used" ? fmt(r.used_at) : r.status === "paid" ? "Payé" : "Réservé"}
              </span>
            </div>
            {isMinor(r.age) && <strong className="bg-yellow-300 text-slate-950">Mineur · </strong>}
            {r.age != null && r.age + " ans · "}
            {r.tier}
            {r.scanned_by && " · " + r.scanned_by}
          </li>
        ))}
      </ul>
      <div className="overflow-x-auto">
        <table className="hidden md:table w-full min-w-[760px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              {[
                "Heure",
                "Nom",
                "Classe",
                "Âge",
                "Genre",
                "Adhérent",
                "Tarif",
                "Scanné par",
                "Méthode",
              ].map((h) => (
                <th key={h} className="border-b border-border px-2 py-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const minor = isMinor(r.age);
              return (
                <tr
                  key={r.ticket_id}
                  className={minor ? "bg-yellow-100 dark:bg-yellow-400/20" : ""}
                >
                  <td className="border-b border-border px-2 py-2 font-mono-meta tabular-nums">
                    {r.used_at ? clock(r.used_at) : r.status === "paid" ? "Payé" : "Réservé"}
                  </td>
                  <td className="border-b border-border px-2 py-2 font-semibold">
                    <span className={minor ? "rounded bg-yellow-300 px-1.5 text-slate-950" : ""}>
                      {r.name || "—"}
                    </span>
                    {minor ? (
                      <span className="ml-2 text-[10px] font-bold uppercase text-yellow-700">
                        Mineur
                      </span>
                    ) : null}
                  </td>
                  <td className="border-b border-border px-2 py-2">{classLabel(r.class_track)}</td>
                  <td className="border-b border-border px-2 py-2 tabular-nums">{r.age ?? "?"}</td>
                  <td className="border-b border-border px-2 py-2">{r.gender ?? ""}</td>
                  <td className="border-b border-border px-2 py-2">
                    {r.class_track !== "EXT" && r.adherent ? "Oui" : "Non"}
                  </td>
                  <td className="border-b border-border px-2 py-2">
                    {r.tier ?? ""}
                    {r.price_cents != null ? ` · ${r.price_cents / 100} €` : ""}
                  </td>
                  <td className="border-b border-border px-2 py-2">{r.scanned_by ?? ""}</td>
                  <td className="border-b border-border px-2 py-2">
                    {r.method === "manual" ? "Manuel" : r.method === "qr" ? "QR" : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!isLoading && !isError && !shown.length ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Aucun billet ne correspond à ce filtre.
          </p>
        ) : null}
      </div>
    </section>
  );
}
