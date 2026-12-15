import { EventTools, Programme, Venue } from "@/components/bde/Programme";
import { fromEvent, programme, isCurrent, campaign } from "@/lib/programme";
import { classLabel } from "@/lib/afterclass-flow";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ModuleShell } from "@/components/bde/ModuleShell";
import { FinalResults } from "@/components/bde/olympiades/FinalResults";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { AFTERCLASS_BAL_MASQUE_META, afterclassEndsAt } from "@/lib/afterclass";
import { supabase } from "@/lib/supabase";
import { PreCheckoutDialog, type PreCheckoutTarget } from "@/components/bde/PreCheckoutDialog";
import { refreshRosterIfStale } from "@/lib/roster-sheet.functions";
import { ensureMyTicketConfirmationEmail } from "@/lib/ticket-email.functions";
import {
  formatEventDate,
  formatPrice,
  ticketError,
  publicTier,
  tierAvailability,
  TICKET_STATUS_LABEL,
  type EventRow,
  type TicketRow,
  type TierRow,
} from "@/lib/ticketing";

export const Route = createFileRoute("/evenements")({
  staticData: { sitemap: true },
  validateSearch: (raw: Record<string, unknown>): { date?: string } =>
    typeof raw["date"] === "string" ? { date: raw["date"] } : {},
  head: () => ({
    meta: [
      { title: "Agenda & billetterie · BDE Stan Cannes" },
      {
        name: "description",
        content: "Retrouve les prochaines dates du BDE et réserve ta place.",
      },
      { property: "og:title", content: "Agenda & billetterie · BDE Stan Cannes" },
      {
        property: "og:description",
        content: "Agenda, réservations et résultats des Olympiades 2A.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EventsPage,
});

const db = supabase;

function useEventsData() {
  return useQuery({
    queryKey: ["events"],
    refetchInterval: 30_000,
    retry: 1,
    queryFn: async () => {
      const [e, t, c] = await Promise.all([
        db
          .from("events")
          .select("*")
          .eq("published", true)
          .eq("test_only", false)
          .order("starts_at"),
        db.from("ticket_tiers").select("*").order("position"),
        db.rpc("tier_counts"),
      ]);
      if (e.error) throw e.error;
      if (t.error) throw t.error;
      if (c.error) throw c.error;
      return {
        events: (e.data ?? []) as EventRow[],
        tiers: (t.data ?? []) as TierRow[],
        counts: (c.data ?? []) as { tier_id: string; event_id: string; taken: number }[],
      };
    },
  });
}

function EventsPage() {
  const { session, profile, isAdherent, access, refresh } = useAuth();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [preCheckout, setPreCheckout] = useState<PreCheckoutTarget | null>(null);
  const refreshedSheetRef = useRef<string | null>(null);

  useEffect(() => {
    if (!session || access !== "approved") return;
    if (refreshedSheetRef.current === session.user.id) return;
    refreshedSheetRef.current = session.user.id;
    void refreshRosterIfStale({ data: { accessToken: session.access_token } })
      .then((r) => {
        if (r.ok && r.updated) void refresh();
      })
      .catch(() => {});
  }, [session, access, refresh]);
  const { data, isLoading, error, refetch } = useEventsData();
  const { date } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: mine = [] } = useQuery<TicketRow[]>({
    queryKey: ["my_tickets", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await db.from("tickets").select("*").eq("user_id", session!.user.id);
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 15_000,
  });

  async function reserve(tierId: string) {
    setBusy(tierId);
    const { data: ticketId, error } = await db.rpc("reserve_ticket", { _tier: tierId });
    qc.invalidateQueries({ queryKey: ["events"] });
    qc.invalidateQueries({ queryKey: ["my_tickets"] });
    qc.invalidateQueries({ queryKey: ["my_tickets_full"] });
    if (error) {
      setBusy(null);
      return void toast.error(ticketError(error.message));
    }
    const tier = data?.tiers.find((t) => t.id === tierId);
    if (tier && tier.price_cents > 0 && session) {
      const ev = data?.events.find((e) => e.id === tier.event_id);
      setBusy(null);
      setPreCheckout({
        ticketId: ticketId as string,
        eventTitle: ev?.title ?? "Événement",
        tierName: tier.name,
        priceCents: tier.price_cents,
      });
      return;
    }
    if (tier && tier.price_cents === 0 && session && typeof ticketId === "string") {
      void ensureMyTicketConfirmationEmail({
        data: {
          accessToken: session.access_token,
          ticketId,
          origin: window.location.origin,
        },
      }).catch(() => {});
    }
    setBusy(null);
    toast.success("Place réservée ! Retrouve ton billet dans « Mes billets » (et par e-mail).");
  }

  async function cancelTicket(ticketId: string) {
    setBusy(ticketId);
    const { error } = await db.from("tickets").update({ status: "cancelled" }).eq("id", ticketId);
    setBusy(null);
    if (error) return void toast.error("Impossible d'annuler cette réservation.");
    toast.success("Réservation annulée.");
    qc.invalidateQueries({ queryKey: ["events"] });
    qc.invalidateQueries({ queryKey: ["my_tickets"] });
    qc.invalidateQueries({ queryKey: ["my_tickets_full"] });
  }

  const now = new Date();
  const upcoming = (data?.events ?? []).filter((e) => isCurrent(fromEvent(e), now.getTime()));

  return (
    <ModuleShell
      title="Événements"
      aside={
        session ? (
          <Button asChild variant="outline" className="press rounded-full">
            <Link to="/billets">Mes billets QR</Link>
          </Button>
        ) : null
      }
    >
      {/* 1. Billetterie Soirées (After-Class 17 Décembre — Bal Masqué en tête de page) */}
      <section id="afterclass" className="mb-16">
        {session && access === "approved" ? (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/[0.04] px-4 py-3 text-sm">
            <span>
              Connecté en tant que{" "}
              <strong className="font-semibold">
                {[profile?.first_name, profile?.last_name].filter(Boolean).join(" ") ||
                  profile?.email}
              </strong>
              {profile?.class_track ? ` (${classLabel(profile.class_track)})` : ""}
            </span>
            <span className="rounded-full bg-primary/15 px-3 py-0.5 text-xs font-semibold text-primary">
              {isAdherent ? "Adhérent" : "Non-adhérent"}
            </span>
          </div>
        ) : null}

        {isLoading ? <div className="h-48 animate-pulse rounded-2xl bg-muted" /> : null}
        {error ? (
          <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            Billetterie indisponible.{" "}
            <button className="underline" onClick={() => void refetch()}>
              Réessayer
            </button>
          </p>
        ) : null}
        {data && !upcoming.length ? (
          <p className="rounded-xl bg-muted/60 px-6 py-8 text-muted-foreground">
            Aucune soirée ouverte pour l'instant. Les prochaines dates seront annoncées par le
            bureau.
          </p>
        ) : null}

        <div className="space-y-6">
          {upcoming.map((ev) => {
            const tiers = data!.tiers.filter((t) => t.event_id === ev.id && publicTier(t));
            const eventTaken = data!.counts
              .filter((c) => c.event_id === ev.id)
              .reduce((a, c) => a + Number(c.taken), 0);
            const myTicket = mine.find((t) => t.event_id === ev.id && t.status !== "cancelled");
            const myTier = myTicket ? data!.tiers.find((t) => t.id === myTicket.tier_id) : null;
            const isBalMasque = ev.id === campaign.id;

            return (
              <article
                key={ev.id}
                id={"event-" + ev.id}
                className="scroll-mt-24 rounded-xl border border-border bg-card p-4 sm:p-6"
              >
                <div className="grid gap-8 lg:grid-cols-12">
                  <div className="lg:col-span-5">
                    <div className="flex flex-wrap items-center gap-2">
                      {isBalMasque ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                          {AFTERCLASS_BAL_MASQUE_META.themeBadge}
                        </span>
                      ) : null}
                      <span className="font-mono-meta text-xs font-medium text-muted-foreground">
                        {formatEventDate(ev.starts_at, afterclassEndsAt(ev))}
                      </span>
                    </div>

                    <h2 className="mt-3 text-balance font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
                      {ev.title}
                    </h2>

                    {ev.description &&
                    !ev.description
                      .trim()
                      .replace(/\.$/, "")
                      .endsWith(AFTERCLASS_BAL_MASQUE_META.themeBadge) ? (
                      <p className="mt-3 max-w-[52ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
                        {ev.description}
                      </p>
                    ) : null}

                    <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
                      {ev.location ? <Venue location={ev.location} /> : null}
                      {ev.capacity ? (
                        <span className="inline-flex items-center gap-1.5">
                          {Math.max(ev.capacity - eventTaken, 0)} / {ev.capacity} places disponibles
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-4 flex gap-2">
                      <EventTools item={fromEvent(ev)} />
                    </div>
                  </div>
                  <div className="lg:col-span-7">
                    {myTicket ? (
                      <div className="rounded-2xl border border-primary/30 bg-primary/[0.04] p-5 sm:p-6">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
                              {TICKET_STATUS_LABEL[myTicket.status]}
                            </span>
                            <h3 className="mt-1 text-xl font-semibold text-foreground">
                              Ta place
                              {myTier
                                ? ` · ${myTier.name} (${formatPrice(myTier.price_cents)})`
                                : ""}
                            </h3>
                          </div>
                        </div>

                        {myTicket.status === "paid" ? (
                          <div className="mt-4 space-y-3">
                            <p className="text-sm text-muted-foreground">Payé. Ton QR est prêt.</p>
                            <Button asChild size="lg" className="press rounded-full">
                              <Link to="/billets">Ouvrir mon QR code</Link>
                            </Button>
                          </div>
                        ) : myTicket.status === "reserved" ? (
                          <div className="mt-4 space-y-3">
                            <p className="text-sm text-muted-foreground">
                              Place bloquée 30 min : paie pour activer ton QR.
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {myTier && myTier.price_cents > 0 ? (
                                <Button
                                  size="sm"
                                  variant="default"
                                  onClick={() =>
                                    setPreCheckout({
                                      ticketId: myTicket.id,
                                      eventTitle: ev.title,
                                      tierName: myTier.name,
                                      priceCents: myTier.price_cents,
                                    })
                                  }
                                >
                                  Payer ma place
                                </Button>
                              ) : (
                                <Button asChild size="sm" variant="default">
                                  <Link to="/billets">Payer ma place</Link>
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy === myTicket.id}
                                onClick={() => cancelTicket(myTicket.id)}
                              >
                                Annuler ma réservation
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <p className="mt-3 text-sm text-muted-foreground">
                            Billet déjà scanné à l'entrée.
                          </p>
                        )}
                      </div>
                    ) : !session ? (
                      <div className="space-y-4">
                        <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
                          <Button asChild className="rounded-full">
                            {isBalMasque ? (
                              <Link to="/bal-masque">Réserver ma place</Link>
                            ) : (
                              <Link to="/connexion" search={{ redirect: "/evenements" }}>
                                Se connecter pour réserver
                              </Link>
                            )}
                          </Button>
                        </div>
                        <ul className="space-y-2.5">
                          {tiers.map((t) => (
                            <li
                              key={t.id}
                              className="flex items-center justify-between rounded-xl border border-border/70 bg-background px-4 py-3 text-sm"
                            >
                              <span className="font-medium text-foreground">{t.name}</span>
                              <span className="font-heading text-lg font-semibold tabular-nums">
                                {formatPrice(t.price_cents)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : access !== "approved" ? (
                      <div className="rounded-xl border border-border bg-muted/50 p-5 text-sm">
                        <p className="font-semibold text-foreground">Nom non reconnu</p>
                        <Button asChild size="sm" className="mt-3">
                          <Link to="/bienvenue" search={{ redirect: "/evenements" }}>
                            Vérifier mon nom et prénom
                          </Link>
                        </Button>
                      </div>
                    ) : tiers.length ? (
                      <ul className="space-y-3">
                        {tiers.map((t) => {
                          const taken = Number(
                            data!.counts.find((c) => c.tier_id === t.id)?.taken ?? 0,
                          );
                          const av = tierAvailability(t, ev, taken, eventTaken, now, isAdherent);
                          return (
                            <li
                              key={t.id}
                              className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border px-5 py-4 transition-colors ${
                                av.open
                                  ? "border-primary/40 bg-primary/[0.04]"
                                  : "border-border/60 bg-muted/40 opacity-75"
                              }`}
                            >
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-base font-semibold text-foreground">
                                    {t.name}
                                  </p>
                                  <span className="font-heading text-xl font-bold tabular-nums text-foreground">
                                    {formatPrice(t.price_cents)}
                                  </span>
                                  {av.open ? (
                                    <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                                      Ton tarif
                                    </span>
                                  ) : null}
                                </div>
                                <p className="mt-1 text-sm text-muted-foreground">
                                  {av.open
                                    ? av.left != null
                                      ? `${av.left} place(s) restante(s)`
                                      : "Places disponibles"
                                    : av.reason}
                                  {t.sales_end
                                    ? ` · jusqu'au ${new Date(t.sales_end).toLocaleDateString("fr-FR")}`
                                    : ""}
                                </p>
                              </div>
                              <Button
                                size="default"
                                className="rounded-full px-5"
                                variant={av.open ? "default" : "outline"}
                                disabled={!av.open || busy === t.id}
                                onClick={() => reserve(t.id)}
                              >
                                {busy === t.id
                                  ? "Redirection…"
                                  : av.open
                                    ? t.price_cents > 0
                                      ? "Réserver et payer"
                                      : "Réserver ma place"
                                    : "Non applicable"}
                              </Button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="rounded-xl bg-muted/60 px-5 py-6 text-muted-foreground">
                        Billetterie bientôt ouverte.
                      </p>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <Programme
        items={programme(data?.events, now.getTime())}
        selected={date}
        onSelect={(id) =>
          void navigate({ search: id ? { date: id } : {}, resetScroll: false, replace: true })
        }
      />
      <details className="border-t border-border pt-5" id="olympiades-resultats">
        <summary className="cursor-pointer text-lg font-semibold mb-4">
          Résultats des Olympiades 2A
        </summary>
        <FinalResults />
      </details>
      <PreCheckoutDialog
        target={preCheckout}
        accessToken={session?.access_token}
        onClose={() => setPreCheckout(null)}
      />
    </ModuleShell>
  );
}
