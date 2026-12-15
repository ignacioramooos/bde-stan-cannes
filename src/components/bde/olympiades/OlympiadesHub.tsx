import { Link } from "@tanstack/react-router";
import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { useOlympiadesState } from "@/hooks/use-bde-data";
import {
  computeGeneralStandings,
  computePoolStandings,
  createInitialOlympiadesState,
  FILIERES_2A,
  OLYMPIADES_BAREME,
  OLYMPIADES_COMMON_RULES,
  OLYMPIADES_EVENT_META,
  OLYMPIADES_SCHEDULE,
  OLYMPIADES_VOLUNTEER_ROLES,
  SPORTS_META,
  submitOlympiadesForm,
  type Filiere2ACode,
  type OlympiadesSportCode,
} from "@/lib/olympiades";

type HubTab = "live" | "planning" | "form-benevoles" | "form-capitaines";

const VOLUNTEER_ROLE_OPTIONS = [
  "Arbitre de basket (14h00 – 15h30)",
  "Arbitre de foot (15h45 – 16h45)",
  "Arbitre de volley (16h45 – 17h45)",
  "Juge du tir à la corde (17h45 – 18h15)",
  "Table de marque (toute la journée · saisie scores)",
  "Accueil, pointage & chronométrage Relais (13h30 – 14h00)",
] as const;

const VOLUNTEER_SHIFT_OPTIONS = [
  "Toute la journée (13h30 – 19h00)",
  "Début d'après-midi : Accueil, Relais & Basket (13h30 – 15h30)",
  "Milieu d'après-midi : Foot & Volley (15h45 – 17h45)",
  "Fin d'après-midi : Tir à la corde, comptage & remise des prix (17h45 – 19h00)",
] as const;

export function OlympiadesHub({ initialTab = "live" }: { initialTab?: HubTab }) {
  const { session, profile } = useAuth();
  const { data: liveState } = useOlympiadesState();
  const state = liveState ?? createInitialOlympiadesState();

  const [activeTab, setActiveTab] = useState<HubTab>(initialTab);
  const [selectedSport, setSelectedSport] = useState<OlympiadesSportCode>("basketball");

  // Volunteer form state (No login required!)
  const [vFirstName, setVFirstName] = useState(profile?.first_name ?? "");
  const [vLastName, setVLastName] = useState(profile?.last_name ?? "");
  const [vClass, setVClass] = useState(profile?.class_track ?? "MPSI");
  const [vPhone, setVPhone] = useState("");
  const [vChoice1, setVChoice1] = useState<string>(VOLUNTEER_ROLE_OPTIONS[0]);
  const [vChoice2, setVChoice2] = useState<string>(VOLUNTEER_ROLE_OPTIONS[4]);
  const [vShift, setVShift] = useState<string>(VOLUNTEER_SHIFT_OPTIONS[0]);
  const [vNotes, setVNotes] = useState("");
  const [vSubmitting, setVSubmitting] = useState(false);
  const [vSubmitted, setVSubmitted] = useState(false);

  // Captain 2A form state (No login required!)
  const [cFiliere, setCFiliere] = useState<Filiere2ACode>("BL2");
  const [cName, setCName] = useState(
    profile ? `${profile.first_name ?? ""} ${profile.last_name ?? ""}`.trim() : "",
  );
  const [cPhone, setCPhone] = useState("");
  const [cFoot, setCFoot] = useState("");
  const [cVolley, setCVolley] = useState("");
  const [cBasket, setCBasket] = useState("");
  const [cRelais, setCRelais] = useState("");
  const [cCorde, setCCorde] = useState("");
  const [cSubmitting, setCSubmitting] = useState(false);
  const [cSubmitted, setCSubmitted] = useState(false);

  const generalStandings = useMemo(() => computeGeneralStandings(state), [state]);
  const poolStandings = useMemo(
    () => computePoolStandings(state.matches, selectedSport),
    [state.matches, selectedSport],
  );
  const sportMatches = useMemo(
    () => state.matches.filter((m) => m.sport === selectedSport),
    [state.matches, selectedSport],
  );

  const completedCount = useMemo(
    () => state.matches.filter((m) => m.status === "completed").length,
    [state.matches],
  );
  const liveCount = useMemo(
    () => state.matches.filter((m) => m.status === "live").length,
    [state.matches],
  );

  const copyDirectFormLink = (slug: "benevoles" | "capitaines") => {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/formulaires/${slug}`
        : `/formulaires/${slug}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url);
      toast.success(`Lien copié : ${url}`);
    } else {
      toast.success(`Lien direct : ${url}`);
    }
  };

  const handleVolunteerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vFirstName.trim() || !vLastName.trim() || !vPhone.trim()) {
      toast.error("Veuillez renseigner prénom, nom et téléphone.");
      return;
    }
    setVSubmitting(true);
    try {
      await submitOlympiadesForm(
        "olympiades-2a-benevoles",
        {
          createdAt: new Date().toISOString(),
          firstName: vFirstName.trim(),
          lastName: vLastName.trim(),
          classTrack: vClass,
          phone: vPhone.trim(),
          choice1: vChoice1,
          choice2: vChoice2,
          shift: vShift,
          notes: vNotes.trim(),
        },
        session?.user.id ?? null,
      );
      setVSubmitted(true);
      toast.success("Inscription bénévole enregistrée !");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de l'envoi.");
    } finally {
      setVSubmitting(false);
    }
  };

  const handleCaptainSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim() || !cPhone.trim()) {
      toast.error("Veuillez renseigner le nom et le téléphone du capitaine.");
      return;
    }
    setCSubmitting(true);
    try {
      await submitOlympiadesForm(
        "olympiades-2a-capitaines",
        {
          createdAt: new Date().toISOString(),
          filiere: cFiliere,
          captainName: cName.trim(),
          captainPhone: cPhone.trim(),
          footRef: cFoot.trim(),
          volleyRef: cVolley.trim(),
          basketRef: cBasket.trim(),
          pingRef: "",
          relaisRunners: cRelais.trim(),
          cordeSquad: cCorde.trim(),
        },
        session?.user.id ?? null,
      );
      setCSubmitted(true);
      toast.success(`Délégation ${cFiliere} enregistrée.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de l'envoi.");
    } finally {
      setCSubmitting(false);
    }
  };

  return (
    <div className="space-y-10">
      <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-8">
          <p className="text-sm text-muted-foreground">
            {OLYMPIADES_EVENT_META.dateLabel} · {OLYMPIADES_EVENT_META.hoursLabel}
            {liveCount > 0 ? (
              <span className="ml-2 font-medium text-primary">
                · {liveCount} match{liveCount > 1 ? "s" : ""} en cours
              </span>
            ) : null}
          </p>
          <h2 className="mt-3 text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Olympiades 2e année
          </h2>
          <p className="mt-3 max-w-[65ch] text-muted-foreground">
            4 filières (BL, MPSI, PCSI, ECG) · 13h30 – 19h00 · Relais (13h45), Basket (14h00), Foot
            (15h45), Volley (16h45), Tir à la corde (17h45) · {completedCount}/
            {state.matches.length} matchs joués.{" "}
            <Link
              to="/stats"
              hash="olympiades"
              className="underline underline-offset-4 hover:text-foreground"
            >
              Toutes les stats
            </Link>
          </p>
          {state.announcement ? (
            <p className="mt-3 max-w-[65ch] text-sm text-foreground">{state.announcement}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2 lg:col-span-4 lg:justify-end">
          <button
            type="button"
            onClick={() => setActiveTab("form-benevoles")}
            className="press inline-flex h-11 items-center rounded-full bg-muted px-5 text-sm font-medium text-foreground transition-colors hover:bg-secondary"
          >
            Formulaire bénévoles
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("form-capitaines")}
            className="press inline-flex h-11 items-center rounded-full bg-foreground px-5 text-sm font-medium text-background"
          >
            Équipes & capitaines
          </button>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Olympiades"
        className="-mx-1 flex gap-1 overflow-x-auto border-b border-border px-1 [scrollbar-width:none]"
      >
        {(
          [
            { id: "live", label: "Classement & Matchs" },
            { id: "planning", label: "Format & Horaires (13h30 – 19h00)" },
            { id: "form-benevoles", label: "Bénévoles 1A" },
            { id: "form-capitaines", label: "Inscription équipes" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => setActiveTab(t.id)}
            className={`relative shrink-0 px-3 py-3 text-sm transition-colors ${
              activeTab === t.id
                ? "font-medium text-foreground after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:bg-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: LIVE STANDINGS & POOLS */}
      {activeTab === "live" && (
        <div className="space-y-5">
          <div className="overflow-hidden rounded-xl bg-muted/40">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Classement Général Inter-Filières (4 Filières & 5 Épreuves)
                </h3>
                <p className="text-xs text-muted-foreground">
                  Poules (Basket, Foot, Volley) : 3 / 1 / 0 · Finales : +3 pts bonus · Relais : 6 /
                  4 / 3 / 2 (départage les égalités) · Tir à la corde : 1 pt / duel gagné
                </p>
              </div>
              <span className="text-xs tabular-nums text-muted-foreground">
                Maj :{" "}
                {new Date(state.updatedAt).toLocaleTimeString("fr-FR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm tabular-nums">
                <thead className="border-b border-border text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5">Rang</th>
                    <th className="px-3 py-2.5">Filière</th>
                    <th className="px-3 py-2.5">Effectif</th>
                    <th className="px-3 py-2.5 text-right font-medium text-foreground">
                      Relais (13h45)
                    </th>
                    <th className="px-3 py-2.5 text-right">Basket (14h00)</th>
                    <th className="px-3 py-2.5 text-right">Foot (15h45)</th>
                    <th className="px-3 py-2.5 text-right">Volley (16h45)</th>
                    <th className="px-3 py-2.5 text-right font-medium text-foreground">
                      Corde (17h45)
                    </th>
                    <th className="px-3 py-2.5 text-right">Finales (+3)</th>
                    <th className="px-3 py-2.5 text-right font-bold text-foreground">
                      Total Points
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {generalStandings.map((row) => (
                    <tr key={row.team} className="hover:bg-muted/20">
                      <td className="px-3 py-2.5 font-bold text-foreground">#{row.rank}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center rounded-md bg-background px-2 py-0.5 text-sm font-semibold">
                            {row.meta.label}{" "}
                            <span className="ml-1 text-xs text-muted-foreground">({row.team})</span>
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">
                        {row.meta.studentsCount} ({row.meta.femaleCount}F/
                        {row.meta.maleCount}M)
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium">{row.relaisPts}</td>
                      <td className="px-3 py-2.5 text-right">{row.basketballPts}</td>
                      <td className="px-3 py-2.5 text-right">{row.footballPts}</td>
                      <td className="px-3 py-2.5 text-right">{row.volleyballPts}</td>
                      <td className="px-3 py-2.5 text-right font-medium">{row.cordePts}</td>
                      <td className="px-3 py-2.5 text-right">{row.finalesPts}</td>
                      <td className="px-3 py-2.5 text-right text-sm font-bold text-primary">
                        {row.totalPts} pts
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-border/60 px-5 py-2.5 text-[11px] text-muted-foreground">
              En cas d'égalité au classement final, la filière la mieux classée au relais passe
              devant. Responsables des scores : Rwann, George.
            </p>
          </div>

          {/* Sport Pool Selector & Matches */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { code: "basketball", label: "Basket (14h00 · Poule + Finale 15h30)" },
                    { code: "football", label: "Foot (15h45 · 2 terrains)" },
                    { code: "volleyball", label: "Volley (16h45 · 2 terrains)" },
                    { code: "corde", label: "Tir à la corde (17h45 · 12 duels)" },
                  ] as const
                ).map((sp) => (
                  <button
                    key={sp.code}
                    type="button"
                    onClick={() => setSelectedSport(sp.code)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      selectedSport === sp.code
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
              <span className="text-xs tabular-nums text-muted-foreground">
                {selectedSport === "corde"
                  ? "Tir à la corde : 1 pt par duel gagné (max 6 pts · pas de finale)"
                  : "Poule : Victoire 3 · Nul 1 · Défaite 0 | Finale : +3 pts bonus"}
              </span>
            </div>

            <div className="grid gap-4 lg:grid-cols-12">
              <div className="overflow-hidden rounded-xl bg-muted/40 lg:col-span-5">
                <div className="px-5 pt-5 pb-3">
                  <h4 className="text-xs font-semibold text-foreground">
                    {selectedSport === "corde"
                      ? "Classement Tir à la corde (12 duels · 1 pt/duel)"
                      : `Classement Poule ${selectedSport === "volleyball" ? "Volley" : selectedSport === "basketball" ? "Basket" : "Foot"} (6 matchs)`}
                  </h4>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm tabular-nums">
                    <thead className="border-b border-border text-xs font-medium text-muted-foreground">
                      <tr>
                        <th className="px-2.5 py-2">#</th>
                        <th className="px-2.5 py-2">Filière</th>
                        <th className="px-2 py-2 text-center">J</th>
                        <th className="px-2 py-2 text-center">G</th>
                        <th className="px-2 py-2 text-center">N</th>
                        <th className="px-2 py-2 text-center">P</th>
                        <th className="px-2 py-2 text-right">Diff</th>
                        <th className="px-2.5 py-2 text-right font-bold text-foreground">Pts</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {poolStandings.map((r) => {
                        const meta = FILIERES_2A.find((f) => f.code === r.team);
                        return (
                          <tr key={r.team}>
                            <td className="px-2.5 py-2 font-bold">{r.rank}</td>
                            <td className="px-2.5 py-2">
                              <span className="inline-block text-sm font-semibold">
                                {meta?.label ?? r.team}
                              </span>
                              <span className="ml-1 text-[11px] text-muted-foreground">
                                ({r.team})
                              </span>
                            </td>
                            <td className="px-2 py-2 text-center">{r.played}</td>
                            <td className="px-2 py-2 text-center">{r.won}</td>
                            <td className="px-2 py-2 text-center">{r.drawn}</td>
                            <td className="px-2 py-2 text-center">{r.lost}</td>
                            <td className="px-2 py-2 text-right">
                              {r.diff > 0 ? `+${r.diff}` : r.diff}
                            </td>
                            <td className="px-2.5 py-2 text-right font-bold text-primary">
                              {r.poolPoints}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl bg-muted/40 lg:col-span-7">
                <div className="px-5 pt-5 pb-3">
                  <h4 className="text-xs font-semibold text-foreground">
                    {selectedSport === "corde"
                      ? "Ordre des 20 Duels (Filles puis Garçons · ~1 min 45/duel)"
                      : `Calendrier des Matchs — ${selectedSport === "volleyball" ? "Volley" : selectedSport === "basketball" ? "Basket (provisoire)" : "Foot"}`}
                  </h4>
                </div>
                <div className="divide-y divide-border">
                  {sportMatches.map((m) => {
                    const metaA = FILIERES_2A.find((f) => f.code === m.teamA);
                    const metaB = FILIERES_2A.find((f) => f.code === m.teamB);
                    const metaRest = m.restingTeam
                      ? FILIERES_2A.find((f) => f.code === m.restingTeam)
                      : undefined;
                    const isFinal = m.phase === "final";
                    const showPlaceholderFinalists =
                      isFinal && m.status === "upcoming" && !m.finalistsConfirmed;
                    const labelA = showPlaceholderFinalists
                      ? "1er poule"
                      : (metaA?.label ?? m.teamA);
                    const labelB = showPlaceholderFinalists
                      ? "2e poule"
                      : (metaB?.label ?? m.teamB);

                    return (
                      <div
                        key={m.id}
                        className={`flex items-center justify-between gap-2 px-3.5 py-2 text-xs tabular-nums ${
                          isFinal ? "bg-primary/5 font-medium" : ""
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          <span className="font-semibold text-foreground">{m.slot}</span>
                          <span>·</span>
                          <span className="rounded bg-background px-1.5 py-0.5 text-[10px] font-medium text-foreground">
                            {m.court}
                          </span>
                          {m.restingTeam ? (
                            <span className="hidden rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground sm:inline">
                              Repos : {metaRest?.label ?? m.restingTeam}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2 font-semibold">
                          <span className="w-20 text-right">{labelA}</span>
                          <span className="rounded border border-border bg-muted/40 px-2 py-0.5 text-xs font-bold text-foreground">
                            {m.status === "upcoming" ? "vs" : `${m.scoreA} - ${m.scoreB}`}
                          </span>
                          <span className="w-20 text-left">{labelB}</span>
                        </div>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                            m.status === "completed"
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : m.status === "live"
                                ? "bg-amber-500/20 text-amber-600 dark:text-amber-300"
                                : isFinal
                                  ? "bg-primary/15 text-primary"
                                  : "bg-secondary text-muted-foreground"
                          }`}
                        >
                          {m.status === "completed"
                            ? "Terminé"
                            : m.status === "live"
                              ? "En cours"
                              : isFinal
                                ? "Finale"
                                : "À jouer"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: FORMAT, RÈGLES & HORAIRES */}
      {activeTab === "planning" && (
        <div className="space-y-6">
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="overflow-hidden rounded-xl bg-muted/40 lg:col-span-7">
              <div className="px-5 pt-5 pb-3">
                <h3 className="text-xs font-semibold text-foreground">
                  Les 5 Épreuves Officielles & Formats
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Épreuve</th>
                      <th className="px-3 py-2">Format</th>
                      <th className="px-3 py-2">Horaire / Règle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {SPORTS_META.map((sp) => (
                      <tr key={sp.code}>
                        <td className="px-3 py-2.5 font-semibold text-foreground">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{sp.shortLabel}</span>
                            {sp.provisional ? (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                                Provisoire
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-muted-foreground">{sp.format}</td>
                        <td className="px-3 py-2.5 text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">{sp.duration}</span> ·{" "}
                          {sp.ruleSummary}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl bg-muted/40 lg:col-span-5">
              <div className="px-5 pt-5 pb-3">
                <h4 className="text-xs font-semibold text-foreground">
                  Règles Communes & Départages
                </h4>
              </div>
              <div className="divide-y divide-border text-xs">
                {OLYMPIADES_COMMON_RULES.map((rule) => (
                  <div key={rule.title} className="px-5 py-3">
                    <p className="font-semibold text-foreground">{rule.title}</p>
                    <p className="mt-0.5 text-muted-foreground">{rule.body}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <div className="overflow-hidden rounded-xl bg-muted/40 lg:col-span-7">
              <div className="px-5 pt-5 pb-3">
                <h3 className="text-xs font-semibold text-foreground">
                  Planning de la Journée (13h30 – 19h00)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Horaire</th>
                      <th className="px-3 py-2">Épreuve</th>
                      <th className="px-3 py-2">Format</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {OLYMPIADES_SCHEDULE.map((s) => (
                      <tr key={s.time} className="hover:bg-muted/20">
                        <td className="whitespace-nowrap px-3 py-2 text-xs font-semibold tabular-nums">
                          {s.time}
                        </td>
                        <td className="px-3 py-2 font-semibold text-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            {s.event}
                            {s.provisional ? (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                                Provisoire
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{s.format}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-4 lg:col-span-5">
              <div className="overflow-hidden rounded-xl bg-muted/40">
                <div className="px-5 pt-5 pb-3">
                  <h3 className="text-xs font-semibold text-foreground">
                    Barème Officiel (Classement Unique)
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border font-medium text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Épreuve</th>
                        <th className="px-3 py-2">Points</th>
                        <th className="px-3 py-2 text-right">Max / filière</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {OLYMPIADES_BAREME.map((b) => (
                        <tr key={b.event}>
                          <td className="px-3 py-2 font-semibold text-foreground">
                            {b.event}
                            {b.provisional ? " *" : ""}
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">{b.points}</td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">
                            {b.maxPoints}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="border-t border-border/60 px-4 py-2.5 text-[11px] text-muted-foreground">
                  En cas d'égalité au classement final, la filière la mieux classée au relais passe
                  devant.
                </p>
              </div>

              <div className="overflow-hidden rounded-xl bg-muted/40">
                <div className="px-5 pt-5 pb-3">
                  <h3 className="text-xs font-semibold text-foreground">
                    Bénévoles & Staff (min. 4 bénévoles dont 2 arbitres toute la journée)
                  </h3>
                </div>
                <div className="divide-y divide-border text-xs">
                  {OLYMPIADES_VOLUNTEER_ROLES.map((vr) => (
                    <div
                      key={vr.role}
                      className="flex items-start justify-between gap-2 px-4 py-2.5"
                    >
                      <div>
                        <span className="font-semibold text-foreground">{vr.role}</span>
                        {vr.provisional ? (
                          <span className="ml-1.5 text-[10px] text-amber-700 dark:text-amber-300">
                            (provisoire)
                          </span>
                        ) : null}
                        <p className="text-muted-foreground">{vr.when}</p>
                      </div>
                      <span className="shrink-0 font-bold tabular-nums text-primary">
                        {vr.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FORMULAIRE BENEVOLES 1A (NO LOGIN REQUIRED) */}
      {activeTab === "form-benevoles" && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-xl bg-muted/40 p-5 lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-xl font-semibold tracking-tight text-foreground">
                  Inscription Bénévoles & Arbitres
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Aucune connexion requise · Réponse en 20 secondes.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyDirectFormLink("benevoles")}
                  className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                >
                  Copier le lien direct
                </button>
                <Link
                  to="/formulaires/$slug"
                  params={{ slug: "benevoles" }}
                  className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  Page plein écran ↗
                </Link>
              </div>
            </div>

            {vSubmitted ? (
              <div className="mt-4 rounded-lg border bg-muted p-5 text-sm text-foreground">
                <p className="font-semibold">Inscription enregistrée !</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Rendez-vous à 13h30 au complexe sportif pour le brief & la mise en place.
                </p>
                <button
                  type="button"
                  onClick={() => setVSubmitted(false)}
                  className="mt-3 rounded border border-border px-3 py-1 text-xs font-semibold"
                >
                  Ajouter une autre réponse
                </button>
              </div>
            ) : (
              <form onSubmit={handleVolunteerSubmit} className="mt-4 space-y-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">Prénom</label>
                    <input
                      type="text"
                      required
                      value={vFirstName}
                      onChange={(e) => setVFirstName(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                      placeholder="Prénom"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">Nom</label>
                    <input
                      type="text"
                      required
                      value={vLastName}
                      onChange={(e) => setVLastName(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                      placeholder="Nom"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">Classe</label>
                    <select
                      value={vClass}
                      onChange={(e) => setVClass(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                    >
                      <option value="MPSI">MPSI</option>
                      <option value="PCSI">PCSI</option>
                      <option value="ECG1">ECG1</option>
                      <option value="BL1">BL1</option>
                      <option value="STS1">STS1</option>
                      <option value="Bureau BDE">Bureau BDE</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">Téléphone</label>
                    <input
                      type="tel"
                      required
                      value={vPhone}
                      onChange={(e) => setVPhone(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                      placeholder="06 00 00 00 00"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">Poste souhaité n°1</label>
                    <select
                      value={vChoice1}
                      onChange={(e) => setVChoice1(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                    >
                      {VOLUNTEER_ROLE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">Poste souhaité n°2</label>
                    <select
                      value={vChoice2}
                      onChange={(e) => setVChoice2(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                    >
                      {VOLUNTEER_ROLE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium">Disponibilité</label>
                  <select
                    value={vShift}
                    onChange={(e) => setVShift(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                  >
                    {VOLUNTEER_SHIFT_OPTIONS.map((sh) => (
                      <option key={sh} value={sh}>
                        {sh}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium">Remarque (optionnel)</label>
                  <input
                    type="text"
                    value={vNotes}
                    onChange={(e) => setVNotes(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                    placeholder="Sifflet, chronomètre, expérience arbitrage..."
                  />
                </div>

                <button
                  type="submit"
                  disabled={vSubmitting}
                  className="press h-11 w-full rounded-full bg-foreground px-5 text-sm font-medium text-background transition-opacity hover:opacity-90 active:scale-[0.99] disabled:opacity-50"
                >
                  {vSubmitting ? "Enregistrement..." : "Envoyer ma disponibilité"}
                </button>
              </form>
            )}
          </div>

          <div className="rounded-xl bg-muted/40 p-5 lg:col-span-5">
            <h4 className="text-xs font-semibold text-foreground">
              Besoins Staff & Postes Clés (min. 4 bénévoles dont 2 arbitres toute la journée)
            </h4>
            <div className="mt-3 space-y-2.5 text-xs">
              {OLYMPIADES_VOLUNTEER_ROLES.map((vr) => (
                <div key={vr.role} className="rounded border border-border bg-muted/20 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-foreground">
                      {vr.role}
                      {vr.provisional ? " (provisoire)" : ""}
                    </span>
                    <span className="font-bold tabular-nums text-primary">{vr.count} pers.</span>
                  </div>
                  <p className="mt-1 text-muted-foreground">{vr.when}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: FORMULAIRE CAPITAINES 2A (NO LOGIN REQUIRED) */}
      {activeTab === "form-capitaines" && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-xl bg-muted/40 p-5 lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-xl font-semibold tracking-tight text-foreground">
                  Feuille de Délégation 2A (Capitaines & Équipes)
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Aucune connexion requise · Facultatif (compositions annoncées à l'arbitre avant le
                  coup d'envoi) · Sports co : mixité miroir · Relais : 2F+2G (F-G-F-G) · Corde :
                  4F+4G.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyDirectFormLink("capitaines")}
                  className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                >
                  Copier le lien direct
                </button>
                <Link
                  to="/formulaires/$slug"
                  params={{ slug: "capitaines" }}
                  className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  Page plein écran ↗
                </Link>
              </div>
            </div>

            {cSubmitted ? (
              <div className="mt-4 rounded-lg border bg-muted p-5 text-sm text-foreground">
                <p className="font-semibold">Délégation {cFiliere} enregistrée !</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Rendez-vous à 13h30 au complexe sportif pour le pointage et le brief.
                </p>
                <button
                  type="button"
                  onClick={() => setCSubmitted(false)}
                  className="mt-3 rounded border border-border px-3 py-1 text-xs font-semibold"
                >
                  Modifier / Autre classe
                </button>
              </div>
            ) : (
              <form onSubmit={handleCaptainSubmit} className="mt-4 space-y-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">Filière 2A</label>
                    <select
                      value={cFiliere}
                      onChange={(e) => setCFiliere(e.target.value as Filiere2ACode)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                    >
                      {FILIERES_2A.map((f) => (
                        <option key={f.code} value={f.code}>
                          {f.label} ({f.code}) — {f.studentsCount} élèves
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">Capitaine de filière</label>
                    <input
                      type="text"
                      required
                      value={cName}
                      onChange={(e) => setCName(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                      placeholder="Prénom Nom"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">Téléphone</label>
                    <input
                      type="tel"
                      required
                      value={cPhone}
                      onChange={(e) => setCPhone(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                      placeholder="06 00 00 00 00"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">
                      Équipe Volley (14h00 · 2 terrains · mixité miroir)
                    </label>
                    <input
                      type="text"
                      value={cVolley}
                      onChange={(e) => setCVolley(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                      placeholder="Joueurs + remplaçants"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">
                      Équipe Foot (16h30 · 5v5 sur 2 terrains · mixité miroir)
                    </label>
                    <input
                      type="text"
                      value={cFoot}
                      onChange={(e) => setCFoot(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                      placeholder="5 joueurs + remplaçants"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">
                      Équipe Basket (15h15 · 5v5/4v4 provisoire · mixité miroir)
                    </label>
                    <input
                      type="text"
                      value={cBasket}
                      onChange={(e) => setCBasket(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                      placeholder="Joueurs + remplaçants"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">
                      Tir à la corde (17h45 · 4 filles et 4 garçons)
                    </label>
                    <input
                      type="text"
                      value={cCorde}
                      onChange={(e) => setCCorde(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                      placeholder="4 filles + 4 garçons (duels F puis G)"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium">
                    Relais (13h50 · 2 filles et 2 garçons : fille, garçon, fille, garçon)
                  </label>
                  <input
                    type="text"
                    value={cRelais}
                    onChange={(e) => setCRelais(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                    placeholder="Ordre : 1. Fille, 2. Garçon, 3. Fille, 4. Garçon"
                  />
                </div>

                <button
                  type="submit"
                  disabled={cSubmitting}
                  className="press h-11 w-full rounded-full bg-foreground px-5 text-sm font-medium text-background transition-opacity hover:opacity-90 active:scale-[0.99] disabled:opacity-50"
                >
                  {cSubmitting ? "Enregistrement..." : `Enregistrer la délégation ${cFiliere}`}
                </button>
              </form>
            )}
          </div>

          <div className="rounded-xl bg-muted/40 p-5 lg:col-span-5">
            <h4 className="text-xs font-semibold text-foreground">
              Effectifs Officiels 2A (160 Élèves)
            </h4>
            <div className="mt-3 space-y-2">
              {FILIERES_2A.map((f) => (
                <div
                  key={f.code}
                  className="flex items-center justify-between rounded border border-border bg-muted/20 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="inline-block text-sm font-semibold">{f.label}</span>
                    <span className="ml-1 text-xs text-muted-foreground">({f.code})</span>
                  </div>
                  <div className="text-right text-xs tabular-nums text-muted-foreground">
                    <div>
                      {f.studentsCount} él. ({f.femaleCount}F / {f.maleCount}M)
                    </div>
                    <div>{f.bdeMembers} adhérents BDE</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
