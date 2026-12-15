import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ModuleShell, SectionTitle } from "@/components/bde/ModuleShell";
import { Bars, Figure, NoData } from "@/components/bde/stats/StatPrimitives";
import { Skeleton } from "@/components/ui/skeleton";
import { FinalResults } from "@/components/bde/olympiades/FinalResults";
import { classLabel } from "@/lib/afterclass-flow";
import { supabase } from "@/lib/supabase";
import { pct, entriesSorted, rate, type PublicStats } from "@/lib/stats";
import { formatPrice, ORDER_STEPS } from "@/lib/ticketing";

const TITLE = "Stats · BDE Stan Cannes";
const DESC =
  "Tous les chiffres du BDE Stanislas Cannes : Olympiades, votes, événements, boutique, bien-être et ressources.";

export const Route = createFileRoute("/stats")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: StatsPage,
});

function usePublicStats() {
  return useQuery<PublicStats>({
    queryKey: ["public_stats"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("public_stats");
      if (error) throw error;
      return data as PublicStats;
    },
    refetchInterval: 60_000,
  });
}

const SECTIONS = [
  ["communaute", "Communauté"],
  ["olympiades", "Olympiades"],
  ["votes", "Votes"],
  ["evenements", "Événements"],
  ["boutique", "Boutique"],
  ["bien-etre", "Bien-être"],
  ["ressources", "Ressources & forum"],
] as const;

function StatsPage() {
  const { data, isLoading, isError, refetch } = usePublicStats();
  return (
    <ModuleShell
      title="Les chiffres du BDE"
      intro="Tout ce qui se passe à Stan, compté en direct. Seuls des totaux et des moyennes sont publiés, jamais de noms ; les groupes de moins de 5 personnes sont masqués."
      aside={
        data ? (
          <p className="text-sm text-muted-foreground">
            Mis à jour à{" "}
            {new Date(data.generated_at).toLocaleTimeString("fr-FR", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        ) : null
      }
    >
      <nav
        aria-label="Sections des stats"
        className="-mt-8 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]"
      >
        {SECTIONS.map(([id, label]) => (
          <a
            key={id}
            href={`#${id}`}
            className="press shrink-0 rounded-full bg-muted px-4 py-2 text-sm text-foreground transition-colors hover:bg-secondary"
          >
            {label}
          </a>
        ))}
      </nav>

      {isLoading ? (
        <div className="space-y-6">
          <Skeleton className="h-10 w-64" />
          <div className="grid gap-8 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
        </div>
      ) : isError || !data ? (
        <>
          <div className="rounded-xl bg-muted/60 px-6 py-8">
            <p className="text-foreground">Les chiffres n'ont pas pu être chargés.</p>
            <button
              type="button"
              onClick={() => refetch()}
              className="press mt-4 text-sm font-medium underline underline-offset-4"
            >
              Réessayer
            </button>
          </div>
          <OlympiadesStats />
        </>
      ) : (
        <>
          <CommunityStats s={data} />
          <OlympiadesStats />
          <VoteStats s={data} />
          <EventStats s={data} />
          <ShopStats s={data} />
          <WellbeingStats s={data} />
          <ResourceForumStats s={data} />
        </>
      )}
    </ModuleShell>
  );
}

/* ---------------- Olympiades ---------------- */

// Final results from the BDE score sheet (same source as Événements), not the live scoring state.
function OlympiadesStats() {
  return (
    <div id="olympiades" className="scroll-mt-24">
      <FinalResults />
    </div>
  );
}

/* ---------------- Other sections ---------------- */

function CommunityStats({ s }: { s: PublicStats }) {
  const m = s.members;
  return (
    <section id="communaute" className="scroll-mt-24 grid gap-12 lg:grid-cols-12">
      <div className="lg:col-span-5">
        <SectionTitle title="Communauté">Les comptes d'élèves validés par le BDE.</SectionTitle>
        <div className="grid grid-cols-2 gap-10">
          <Figure label="Élèves inscrits" value={m.approved} />
          <Figure
            label="Adhérents"
            value={m.adherents}
            note={
              rate(m.adherents, m.approved) !== null
                ? `${pct(rate(m.adherents, m.approved))} des inscrits`
                : undefined
            }
          />
        </div>
      </div>
      <div className="lg:col-span-6 lg:col-start-7 lg:pt-20">
        <h3 className="mb-4 text-lg font-semibold">Par filière</h3>
        {m.by_track.length ? (
          <Bars
            highlightFirst
            rows={m.by_track.map((t) => ({ label: classLabel(t.track), value: t.count }))}
          />
        ) : (
          <NoData />
        )}
      </div>
    </section>
  );
}

function VoteStats({ s }: { s: PublicStats }) {
  const total = s.polls.reduce((n, p) => n + p.responses, 0);
  return (
    <section id="votes" className="scroll-mt-24">
      <SectionTitle
        title="Votes"
        action={
          <Link to="/votes" className="text-sm text-muted-foreground hover:text-foreground">
            Aller voter →
          </Link>
        }
      >
        Participation à chaque sondage. Les résultats détaillés ne sont affichés que pour les
        sondages publics.
      </SectionTitle>
      <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
        <Figure label="Sondages" value={s.polls.length} />
        <Figure label="Votes exprimés" value={total} />
        <Figure
          label="Participation moyenne"
          value={
            s.polls.length && s.members.approved
              ? Math.round((total / s.polls.length / s.members.approved) * 1000) / 10
              : null
          }
          suffix=" %"
          decimals={1}
          note="votes par sondage / élèves inscrits"
        />
      </div>
      {s.polls.length ? (
        <ul className="mt-14 divide-y divide-border">
          {s.polls.map((p) => {
            const sum = p.options?.reduce((n, o) => n + o.votes, 0) ?? 0;
            return (
              <li key={p.id} className="grid gap-6 py-8 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <p className="text-lg font-medium text-foreground">{p.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {new Date(p.created_at).toLocaleDateString("fr-FR", {
                      day: "numeric",
                      month: "long",
                    })}{" "}
                    · {p.closed ? "Clos" : "Ouvert"} · {p.responses} vote
                    {p.responses > 1 ? "s" : ""}
                    {rate(p.responses, s.members.approved) !== null
                      ? ` · ${pct(rate(p.responses, s.members.approved))} de participation`
                      : ""}
                  </p>
                </div>
                <div className="lg:col-span-7">
                  {p.options ? (
                    <Bars
                      highlightFirst
                      rows={[...p.options]
                        .sort((a, b) => b.votes - a.votes)
                        .map((o) => ({ label: o.label, value: o.votes }))}
                      max={Math.max(1, sum)}
                      format={(n) => `${(rate(n, sum) ?? 0).toLocaleString("fr-FR")} %`}
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">Résultats réservés au BDE.</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-10">
          <NoData>Aucun sondage pour l'instant.</NoData>
        </div>
      )}
    </section>
  );
}

function EventStats({ s }: { s: PublicStats }) {
  return (
    <section id="evenements" className="scroll-mt-24">
      <SectionTitle title="Événements">
        Réservations, paiements et entrées scannées à la porte.
      </SectionTitle>
      {s.events.length ? (
        <div className="space-y-14">
          {s.events.map((e) => (
            <article key={e.title + e.starts_at} className="grid gap-10 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <p className="text-xl font-semibold text-foreground">{e.title}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {new Date(e.starts_at).toLocaleDateString("fr-FR", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}
                  {e.capacity ? ` · ${e.capacity} places` : ""}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-6 lg:col-span-8">
                <Figure
                  label="Réservés"
                  value={e.reserved}
                  note={
                    e.capacity ? `${pct(rate(e.reserved, e.capacity))} de remplissage` : undefined
                  }
                />
                <Figure label="Payés" value={e.paid} />
                <Figure
                  label="Entrées scannées"
                  value={e.scanned}
                  note={
                    rate(e.scanned, e.paid) !== null
                      ? `${pct(rate(e.scanned, e.paid))} des payés`
                      : undefined
                  }
                />
              </div>
              {e.tiers.length ? (
                <div className="lg:col-span-8 lg:col-start-5">
                  <Bars
                    rows={e.tiers.map((t) => ({
                      label: `${t.name} · ${formatPrice(t.price_cents)}`,
                      value: t.sold,
                    }))}
                    format={(n) => `${n} vendu${n > 1 ? "s" : ""}`}
                  />
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <NoData>Aucun événement publié pour l'instant.</NoData>
      )}
    </section>
  );
}

function ShopStats({ s }: { s: PublicStats }) {
  const sh = s.shop;
  return (
    <section id="boutique" className="scroll-mt-24">
      <SectionTitle
        title="Boutique"
        action={
          <Link to="/boutique" className="text-sm text-muted-foreground hover:text-foreground">
            Commander →
          </Link>
        }
      >
        Les pulls commandés et où en est leur fabrication.
      </SectionTitle>
      {sh.orders ? (
        <div className="grid gap-12 lg:grid-cols-3">
          <Figure label="Pulls commandés" value={sh.orders} />
          <div>
            <h3 className="mb-4 text-lg font-semibold">Tailles</h3>
            <Bars rows={entriesSorted(sh.by_size).map((e) => ({ label: e.key, value: e.value }))} />
          </div>
          <div>
            <h3 className="mb-4 text-lg font-semibold">Couleurs</h3>
            <Bars
              rows={entriesSorted(sh.by_color).map((e) => ({ label: e.key, value: e.value }))}
            />
          </div>
          <div className="lg:col-span-3">
            <h3 className="mb-4 text-lg font-semibold">Avancement</h3>
            <ol className="grid grid-cols-2 gap-6 sm:grid-cols-5">
              {ORDER_STEPS.map((st) => (
                <li key={st.status}>
                  <div className="font-heading text-3xl font-semibold tabular-nums">
                    {sh.by_status[st.status] ?? 0}
                  </div>
                  <div className="mt-1 text-sm text-muted-foreground">{st.label}</div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      ) : (
        <NoData>Aucune commande pour l'instant.</NoData>
      )}
    </section>
  );
}

function WellbeingStats({ s }: { s: PublicStats }) {
  const points = s.wellbeing.map((w) => ({
    week: new Date(w.week).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }),
    avg: w.avg,
    count: w.count,
  }));
  const shown = points.filter((p) => p.avg !== null);
  const last = shown[shown.length - 1];
  const answers = s.wellbeing.reduce((n, w) => n + w.count, 0);
  return (
    <section id="bien-etre" className="scroll-mt-24 grid gap-12 lg:grid-cols-12">
      <div className="lg:col-span-4">
        <SectionTitle title="Bien-être">
          La note moyenne de la semaine, de 1 (tendu) à 5 (top).
        </SectionTitle>
        <div className="grid grid-cols-2 gap-8 lg:grid-cols-1">
          <Figure
            label="Dernière moyenne"
            value={last?.avg ?? null}
            suffix=" / 5"
            decimals={1}
            note={last ? `semaine du ${last.week}` : "moins de 5 réponses"}
          />
          <Figure label="Réponses au total" value={answers} />
        </div>
      </div>
      <div className="lg:col-span-8">
        {shown.length ? (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points} margin={{ top: 10, right: 16, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="week"
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[1, 5]}
                  ticks={[1, 2, 3, 4, 5]}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    fontSize: 13,
                  }}
                  formatter={(v) => (v === null ? "masqué (< 5 réponses)" : `${v} / 5`)}
                />
                <Line
                  type="monotone"
                  dataKey="avg"
                  stroke="var(--foreground)"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <NoData>Pas encore assez de réponses pour publier une moyenne.</NoData>
        )}
      </div>
    </section>
  );
}

function ResourceForumStats({ s }: { s: PublicStats }) {
  return (
    <section id="ressources" className="scroll-mt-24">
      <SectionTitle title="Ressources & forum" />
      <div className="grid gap-14 lg:grid-cols-2">
        <div>
          <Figure label="Documents partagés" value={s.resources.total} />
          <div className="mt-8">
            {s.resources.total ? (
              <Bars
                rows={entriesSorted(s.resources.by_track).map((e) => ({
                  label: e.key,
                  value: e.value,
                }))}
              />
            ) : (
              <NoData>Aucun document partagé pour l'instant.</NoData>
            )}
          </div>
        </div>
        <div>
          <Figure
            label="Messages sur le forum"
            value={s.forum.total}
            note={s.forum.total ? `dont ${s.forum.anonymous} anonymes` : undefined}
          />
          <div className="mt-8">
            {s.forum.by_week.length ? (
              <Bars
                rows={s.forum.by_week.map((w) => ({
                  label: `Sem. du ${new Date(w.week).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}`,
                  value: w.count,
                }))}
              />
            ) : (
              <NoData>Aucun message pour l'instant.</NoData>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
