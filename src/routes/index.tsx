import { Button } from "@/components/ui/button";
import { quickLinks } from "@/lib/navigation";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { ArrowUpRight, Ticket } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/bde/SiteHeader";
import { EventTools, Programme, Venue } from "@/components/bde/Programme";
import { PollList } from "@/components/bde/polls/PollList";
import { useProgramme } from "@/hooks/use-programme";
import { campaign, eventTime, cannesDate, type AgendaItem } from "@/lib/programme";
import { computeCountdown, type CountdownParts } from "@/lib/afterclass";
import { useAuth } from "@/lib/auth";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { WeeklyMood } from "@/components/bde/WeeklyMood";

export const Route = createFileRoute("/")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "BDE Stan Cannes · Événements, billets et vie étudiante" },
      {
        name: "description",
        content:
          "Le BDE de Stanislas Cannes. Retrouve les soirées, tes billets, les photos, les votes et le programme de ta promo.",
      },
    ],
  }),
  component: BdeHome,
});

function Countdown({ start }: { start: string }) {
  const [parts, setParts] = useState<CountdownParts>();
  useEffect(() => {
    const tick = () => setParts(computeCountdown(start));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [start]);
  if (parts?.isLive)
    return (
      <p
        className="rounded-lg bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 text-sm font-medium p-3"
        role="status"
      >
        Ce soir · Présente ton billet QR à l’entrée
      </p>
    );
  return (
    <div
      className="grid grid-cols-4 divide-x border-y py-4"
      role="timer"
      aria-label="Temps avant l’événement"
    >
      {(["days", "hours", "minutes", "seconds"] as const).map((key, i) => (
        <span
          key={key}
          className="text-center font-mono-meta tabular-nums text-2xl sm:text-3xl font-semibold"
        >
          {parts ? String(parts[key]).padStart(2, "0") : "––"}
          <small className="mt-1 block font-sans text-xs font-medium text-muted-foreground">
            {["Jours", "Heures", "Min", "Sec"][i]}
          </small>
        </span>
      ))}
    </div>
  );
}

function Spotlight({ item }: { item: AgendaItem | undefined }) {
  const { session } = useAuth();
  const {
    data: ticket,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["my_tickets", "home", session?.user.id, item?.id],
    enabled: !!session && !!item,
    refetchInterval: 30000,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tickets")
        .select("status")
        .eq("user_id", session!.user.id)
        .eq("event_id", item!.id)
        .in("status", ["paid", "reserved", "used"])
        .limit(1);
      if (error) throw error;
      return data?.[0]?.status ?? null;
    },
  });
  if (!item)
    return (
      <div className="rounded-xl border bg-card p-6 lg:col-span-7">
        <h1 className="text-3xl">BDE Stanislas Cannes</h1>
        <p className="my-4 text-muted-foreground">
          Retrouve les prochaines dates du mandat dans l’agenda.
        </p>
        <Button asChild>
          <Link to="/evenements">Voir les événements</Link>
        </Button>
      </div>
    );
  const day = cannesDate(item.start, { weekday: "long", day: "numeric", month: "long" });
  return (
    <section
      className="flex min-w-0 flex-col justify-between gap-6 rounded-xl border border-border bg-card p-5 sm:p-8 lg:col-span-7"
      aria-label="Prochain événement"
    >
      <div className="space-y-4">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-primary">
          <time className="first-letter:uppercase" dateTime={item.start}>
            {day}
          </time>
          <span className="font-mono-meta tabular-nums">{eventTime(item)}</span>
        </p>
        <h1 className="text-balance text-3xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-[2.75rem]">
          {item.title}
        </h1>
        {item.location && (
          <div className="text-base text-muted-foreground">
            <Venue location={item.location} />
            {item.id === campaign.id && /^Naya Club Cannes$/i.test(item.location.trim()) && (
              <p className="mt-1 pl-[26px] text-sm">15 rue des Frères Pradignac, 06400 Cannes</p>
            )}
          </div>
        )}
      </div>
      <Countdown start={item.start} />
      <div className="flex flex-wrap items-center gap-2">
        {isLoading ? (
          <div className="h-10 w-44 animate-pulse rounded-lg bg-muted" />
        ) : (
          <Button asChild className="press h-10 max-sm:w-full sm:mr-auto">
            {ticket || isError ? (
              <Link to="/billets">
                <Ticket />
                {ticket ? "Ouvrir mon billet QR" : "Vérifier mes billets"}
              </Link>
            ) : item.id === campaign.id ? (
              <Link to="/bal-masque">Réserver ma place</Link>
            ) : (
              <Link to="/evenements" hash={"event-" + item.id}>
                Réserver ma place
              </Link>
            )}
          </Button>
        )}
        <EventTools item={item} />
      </div>
    </section>
  );
}

function BdeHome() {
  const { items, isError, refetch } = useProgramme();
  return (
    <div className="workspace-shell">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-10 sm:space-y-14">
        <div>
          <div className="grid gap-5 lg:grid-cols-12">
            <Spotlight item={items.find((i) => !i.tentative)} />
            <section
              className="min-w-0 lg:col-span-5 rounded-xl border border-border bg-card p-5 sm:p-6 flex flex-col justify-between gap-5"
              aria-label="Participation étudiante"
            >
              <div className="space-y-3">
                <div className="flex justify-between items-center gap-4">
                  <h2 className="text-lg">Sondage en cours</h2>
                  <Link className="text-sm text-primary hover:underline" to="/votes">
                    Tous les votes
                  </Link>
                </div>
                <PollList limit={1} openOnly emptyText="Aucun sondage ouvert pour le moment." />
              </div>
              <div className="border-t pt-4">
                <WeeklyMood />
              </div>
            </section>
          </div>
          {isError && (
            <p className="mt-3 text-sm text-muted-foreground" role="alert">
              Actualisation des dates impossible.{" "}
              <button className="underline" onClick={() => void refetch()}>
                Réessayer
              </button>
            </p>
          )}
        </div>
        <Programme items={items} limit={5} />
        <section>
          <h2 className="mb-5 text-xl">Accès rapides BDE</h2>
          <ul className="grid gap-x-8 sm:grid-cols-2">
            {quickLinks.map((link) => (
              <li key={link.to} className="flex items-center gap-2 border-t py-4">
                <Link
                  className="press flex items-center gap-2 font-semibold hover:text-primary grow"
                  to={link.to}
                >
                  {link.quickLabel}
                  <ArrowUpRight size={16} className="ml-auto text-muted-foreground" />
                </Link>
                {link.to === "/boutique" && (
                  <Link
                    className="text-sm text-primary border-l pl-3 hover:underline"
                    to="/formulaires/$slug"
                    params={{ slug: "pull-promo" }}
                  >
                    Pull de promo
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
