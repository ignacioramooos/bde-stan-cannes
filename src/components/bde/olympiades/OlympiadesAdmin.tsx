import React, { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { useOlympiadesState, useOlympiadesSubmissions } from "@/hooks/use-bde-data";
import { downloadCsv, downloadWorkbook } from "@/lib/admin-exports";
import {
  computeGeneralStandings,
  computePoolStandings,
  createInitialOlympiadesState,
  FILIERES_2A,
  saveOlympiadesState,
  type Filiere2ACode,
  type MatchStatus,
  type OlympiadesLiveState,
  type OlympiadesSportCode,
} from "@/lib/olympiades";

type AdminSection = "scores" | "piste" | "submissions";

export function OlympiadesAdmin() {
  const { profile, session } = useAuth();
  const queryClient = useQueryClient();
  const { data: remoteState } = useOlympiadesState();
  const { data: submissions, refetch: refetchSubmissions } = useOlympiadesSubmissions();

  const [draft, setDraft] = useState<OlympiadesLiveState>(
    () => remoteState ?? createInitialOlympiadesState(),
  );
  const [activeSection, setActiveSection] = useState<AdminSection>("scores");
  const [selectedSport, setSelectedSport] = useState<OlympiadesSportCode>("basketball");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (remoteState) {
      setDraft(remoteState);
    }
  }, [remoteState]);

  const generalStandings = useMemo(() => computeGeneralStandings(draft), [draft]);
  const poolStandings = useMemo(
    () => computePoolStandings(draft.matches, selectedSport),
    [draft.matches, selectedSport],
  );
  const sportMatches = useMemo(
    () => draft.matches.filter((m) => m.sport === selectedSport),
    [draft.matches, selectedSport],
  );

  const updateMatch = (
    matchId: string,
    patch: Partial<{
      teamA: Filiere2ACode;
      teamB: Filiere2ACode;
      finalistsConfirmed: boolean;
      scoreA: number;
      scoreB: number;
      mixiteA: boolean;
      mixiteB: boolean;
      status: MatchStatus;
    }>,
  ) => {
    setDraft((prev) => ({
      ...prev,
      matches: prev.matches.map((m) => (m.id === matchId ? { ...m, ...patch } : m)),
    }));
  };

  const qualifyTopTwoForFinal = (sport: OlympiadesSportCode) => {
    const standings = computePoolStandings(draft.matches, sport);
    const first = standings[0]?.team;
    const second = standings[1]?.team;
    if (!first || !second) return;
    setDraft((prev) => ({
      ...prev,
      matches: prev.matches.map((m) =>
        m.sport === sport && m.phase === "final"
          ? { ...m, teamA: first, teamB: second, finalistsConfirmed: true }
          : m,
      ),
    }));
    toast.success(`Finale mise à jour : ${first} vs ${second}`);
  };

  const updateTrackBonus = (
    team: Filiere2ACode,
    field: "relais" | "corde" | "kop",
    value: number,
  ) => {
    setDraft((prev) => ({
      ...prev,
      trackAndBonusPoints: {
        ...prev.trackAndBonusPoints,
        [team]: {
          ...prev.trackAndBonusPoints[team],
          [field]: Math.max(0, value),
        },
      },
    }));
  };

  const updateManualSport = (team: Filiere2ACode, sport: OlympiadesSportCode, value: number) => {
    setDraft((prev) => ({
      ...prev,
      manualSportPoints: {
        ...prev.manualSportPoints,
        [team]: {
          ...prev.manualSportPoints[team],
          [sport]: Math.max(0, value),
        },
      },
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const author =
        [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") ||
        session?.user.email ||
        "Admin BDE";
      const saved = await saveOlympiadesState(draft, author);
      setDraft(saved);
      await queryClient.invalidateQueries({ queryKey: ["olympiades_state"] });
      toast.success("Scores et classements Olympiades 2A publiés en direct.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de la sauvegarde.");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    const fresh = createInitialOlympiadesState();
    setDraft(fresh);
    const saved = await saveOlympiadesState(fresh, "Reset Admin");
    setDraft(saved);
    await queryClient.invalidateQueries({ queryKey: ["olympiades_state"] });
    toast.success("Scores réinitialisés à zéro.");
  };

  const handleExportVolunteersCsv = () => {
    const rows = (submissions?.volunteers ?? []).map((v) => ({
      Date: v.createdAt,
      Prenom: v.firstName,
      Nom: v.lastName,
      Classe: v.classTrack,
      Telephone: v.phone,
      Poste_1: v.choice1,
      Poste_2: v.choice2,
      Creneau: v.shift,
      Remarque: v.notes,
    }));
    downloadCsv("olympiades-2a-benevoles.csv", rows);
    toast.success("CSV Bénévoles téléchargé.");
  };

  const handleExportCaptainsCsv = () => {
    const rows = (submissions?.captains ?? []).map((c) => ({
      Date: c.createdAt,
      Classe: c.filiere,
      Capitaine: c.captainName,
      Telephone: c.captainPhone,
      Foot_5v5: c.footRef,
      Volley: c.volleyRef,
      Basket_Provisoire: c.basketRef,
      Relais_2F2G: c.relaisRunners,
      Tir_a_la_corde_4F4G: c.cordeSquad,
    }));
    downloadCsv("olympiades-2a-capitaines.csv", rows);
    toast.success("CSV Capitaines téléchargé.");
  };

  const handleExportLiveXlsx = () => {
    downloadWorkbook("olympiades-2a-live-export.xlsx", [
      {
        name: "Classement_General",
        rows: generalStandings.map((r) => ({
          Rang: r.rank,
          Filiere: `${r.meta.label} (${r.team})`,
          Effectif: r.meta.studentsCount,
          Pts_Relais: r.relaisPts,
          Pts_Volley: r.volleyballPts,
          Pts_Basket: r.basketballPts,
          Pts_Foot: r.footballPts,
          Pts_Tir_Corde: r.cordePts,
          Pts_Finales_Bonus: r.finalesPts,
          Total_Points: r.totalPts,
        })),
      },
      {
        name: "Matchs_Poules",
        rows: draft.matches.map((m) => ({
          ID: m.id,
          Sport: m.sport,
          Round: m.round,
          Horaire: m.slot,
          Terrain: m.court,
          Equipe_A: m.teamA,
          Score_A: m.scoreA,
          Score_B: m.scoreB,
          Equipe_B: m.teamB,
          Mixite_A: m.mixiteA ? "1" : "0",
          Mixite_B: m.mixiteB ? "1" : "0",
          Statut: m.status,
        })),
      },
      {
        name: "Benevoles_Staff",
        rows: (submissions?.volunteers ?? []).map((v) => ({
          Date: v.createdAt,
          Prenom: v.firstName,
          Nom: v.lastName,
          Classe: v.classTrack,
          Telephone: v.phone,
          Poste_1: v.choice1,
          Poste_2: v.choice2,
          Creneau: v.shift,
          Notes: v.notes,
        })),
      },
      {
        name: "Capitaines_2A",
        rows: (submissions?.captains ?? []).map((c) => ({
          Date: c.createdAt,
          Classe: c.filiere,
          Capitaine: c.captainName,
          Telephone: c.captainPhone,
          Foot: c.footRef,
          Volley: c.volleyRef,
          Basket: c.basketRef,
          Relais_2F2G: c.relaisRunners,
          Tir_Corde: c.cordeSquad,
        })),
      },
    ]);
  };

  const copyFormLink = (slug: string) => {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/formulaires/${slug}`
        : `/formulaires/${slug}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url);
    }
    toast.success(`Lien copié : ${url}`);
  };

  return (
    <div className="rounded-lg border border-border bg-card p-5 space-y-5">
      {/* Header & Global Save Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <h3 className="font-display text-lg font-bold text-foreground">
            Gestion Live Olympiades 2A & Formulaires
          </h3>
          <p className="text-xs text-muted-foreground">
            13h30 – 19h00 · 4 filières (BL, MPSI, PCSI, ECG) · Relais (13h45), Basket (14h00), Foot
            (15h45), Volley (16h45), Tir à la corde (17h45) · Barème 3/1/0 + Finales +3 · Relais
            6/4/3/2 · Corde 1 pt/duel
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportVolunteersCsv}
            className="rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.98]"
          >
            Télécharger CSV Bénévoles
          </button>
          <button
            type="button"
            onClick={handleExportCaptainsCsv}
            className="rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.98]"
          >
            Télécharger CSV Capitaines
          </button>
          <button
            type="button"
            onClick={handleExportLiveXlsx}
            className="rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.98]"
          >
            Exporter Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground active:scale-[0.98]"
          >
            Réinitialiser à 0
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-md bg-foreground px-4 py-1.5 text-xs font-semibold text-background transition-opacity hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
          >
            {saving ? "Publication..." : "Publier les scores en direct"}
          </button>
        </div>
      </div>

      {/* Live Announcement Banner Input */}
      <div className="grid gap-3 sm:grid-cols-12 items-center">
        <div className="sm:col-span-9">
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Message / Annonce en direct (affiché sur l'accueil et Événements)
          </label>
          <input
            type="text"
            value={draft.announcement}
            onChange={(e) => setDraft((prev) => ({ ...prev, announcement: e.target.value }))}
            className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs"
            placeholder="Annonce en direct..."
          />
        </div>
        <div className="sm:col-span-3 flex items-center gap-2 pt-4">
          <input
            id="auto-pool-toggle"
            type="checkbox"
            checked={draft.autoComputeFromPools}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                autoComputeFromPools: e.target.checked,
              }))
            }
            className="h-4 w-4 rounded border-border"
          />
          <label htmlFor="auto-pool-toggle" className="text-xs font-medium">
            Calcul auto depuis les poules
          </label>
        </div>
      </div>

      {/* Live Standings Summary Strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {generalStandings.map((r) => (
          <div
            key={r.team}
            className="flex items-center justify-between rounded border border-border bg-muted/20 px-3 py-2 text-xs tabular-nums"
          >
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-muted-foreground">#{r.rank}</span>
              <span className="text-sm font-semibold">{r.team}</span>
            </div>
            <span className="text-sm font-bold text-primary">{r.totalPts} pts</span>
          </div>
        ))}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setActiveSection("scores")}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
            activeSection === "scores"
              ? "bg-foreground text-background"
              : "bg-secondary text-muted-foreground hover:text-foreground"
          }`}
        >
          1. Saisie des Matchs (Foot / Volley / Basket / Corde)
        </button>
        <button
          type="button"
          onClick={() => setActiveSection("piste")}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
            activeSection === "piste"
              ? "bg-foreground text-background"
              : "bg-secondary text-muted-foreground hover:text-foreground"
          }`}
        >
          2. Relais (13h45) & Ajustements Points
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveSection("submissions");
            refetchSubmissions();
          }}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
            activeSection === "submissions"
              ? "bg-foreground text-background"
              : "bg-secondary text-muted-foreground hover:text-foreground"
          }`}
        >
          3. Réponses Formulaires & CSV (
          {(submissions?.volunteers.length ?? 0) + (submissions?.captains.length ?? 0)})
        </button>
      </div>

      {/* SECTION 1: MATCH SCORES */}
      {activeSection === "scores" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { code: "basketball", label: "Basket (14h00 · Finale 15h30)" },
                  { code: "football", label: "Foot (15h45 · 5v5)" },
                  { code: "volleyball", label: "Volley (16h45 · 5v5)" },
                  { code: "corde", label: "Tir à la corde (17h45 · 12 duels)" },
                ] as const
              ).map((sp) => (
                <button
                  key={sp.code}
                  type="button"
                  onClick={() => setSelectedSport(sp.code)}
                  className={`rounded-md border px-3 py-1 text-xs font-semibold transition-colors ${
                    selectedSport === sp.code
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums text-muted-foreground">
              {poolStandings.map((p) => (
                <span key={p.team}>
                  {p.rank}. {p.team} ({p.poolPoints}p)
                </span>
              ))}
              {selectedSport !== "corde" && (
                <button
                  type="button"
                  onClick={() => qualifyTopTwoForFinal(selectedSport)}
                  className="ml-2 rounded border border-border bg-secondary px-2 py-0.5 text-[11px] font-semibold text-foreground hover:bg-muted"
                >
                  Qualifier 1er & 2e en finale
                </button>
              )}
            </div>
          </div>

          {selectedSport === "corde" && (
            <p className="rounded border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              Tir à la corde : 6 affiches / 12 duels (Filles puis Garçons), pas de finale. Saisissez{" "}
              <strong>1 - 0</strong> ou <strong>0 - 1</strong> (1 pt par duel gagné, max 6 pts).
            </p>
          )}

          <div className="overflow-x-auto rounded border border-border">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="border-b border-border bg-muted/30 text-[11px] font-medium text-muted-foreground">
                <tr>
                  <th className="px-2.5 py-2">Match</th>
                  <th className="px-2.5 py-2">Horaire / Terrain</th>
                  <th className="px-2.5 py-2 text-right">Équipe A</th>
                  <th className="px-2 py-2 text-center">Score A</th>
                  <th className="px-2 py-2 text-center">Score B</th>
                  <th className="px-2.5 py-2">Équipe B</th>
                  <th className="px-2 py-2 text-center">Mixité A/B</th>
                  <th className="px-2.5 py-2">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sportMatches.map((m) => (
                  <tr key={m.id} className="hover:bg-muted/15">
                    <td className="px-2.5 py-2 text-[11px] text-muted-foreground">
                      {m.id} ({m.round})
                    </td>
                    <td className="px-2.5 py-2 text-[11px]">
                      {m.slot} · {m.court}
                    </td>
                    <td className="px-2.5 py-2 text-right font-bold">
                      {m.phase === "final" ? (
                        <select
                          aria-label={`Finaliste A ${m.id}`}
                          value={m.teamA}
                          onChange={(e) =>
                            updateMatch(m.id, {
                              teamA: e.target.value as Filiere2ACode,
                              finalistsConfirmed: true,
                            })
                          }
                          className="rounded border border-border bg-background px-1.5 py-1 text-xs font-bold"
                        >
                          {FILIERES_2A.map((f) => (
                            <option key={f.code} value={f.code}>
                              {f.label} ({f.code})
                            </option>
                          ))}
                        </select>
                      ) : (
                        m.teamA
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <input
                        type="number"
                        min={0}
                        aria-label={`Score ${m.teamA} ${m.id}`}
                        value={m.scoreA}
                        onChange={(e) =>
                          updateMatch(m.id, {
                            scoreA: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-14 rounded border border-border bg-background px-2 py-1 text-center text-xs font-bold tabular-nums"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <input
                        type="number"
                        min={0}
                        aria-label={`Score ${m.teamB} ${m.id}`}
                        value={m.scoreB}
                        onChange={(e) =>
                          updateMatch(m.id, {
                            scoreB: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-14 rounded border border-border bg-background px-2 py-1 text-center text-xs font-bold tabular-nums"
                      />
                    </td>
                    <td className="px-2.5 py-2 font-bold">
                      {m.phase === "final" ? (
                        <select
                          aria-label={`Finaliste B ${m.id}`}
                          value={m.teamB}
                          onChange={(e) =>
                            updateMatch(m.id, {
                              teamB: e.target.value as Filiere2ACode,
                              finalistsConfirmed: true,
                            })
                          }
                          className="rounded border border-border bg-background px-1.5 py-1 text-xs font-bold"
                        >
                          {FILIERES_2A.map((f) => (
                            <option key={f.code} value={f.code}>
                              {f.label} ({f.code})
                            </option>
                          ))}
                        </select>
                      ) : (
                        m.teamB
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <div className="inline-flex items-center gap-2 text-[11px]">
                        <label className="inline-flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={m.mixiteA}
                            onChange={(e) => updateMatch(m.id, { mixiteA: e.target.checked })}
                          />
                          {m.teamA}
                        </label>
                        <label className="inline-flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={m.mixiteB}
                            onChange={(e) => updateMatch(m.id, { mixiteB: e.target.checked })}
                          />
                          {m.teamB}
                        </label>
                      </div>
                    </td>
                    <td className="px-2.5 py-1.5">
                      <select
                        aria-label={`Statut ${m.id}`}
                        value={m.status}
                        onChange={(e) =>
                          updateMatch(m.id, {
                            status: e.target.value as MatchStatus,
                          })
                        }
                        className="rounded border border-border bg-background px-2 py-1 text-xs"
                      >
                        <option value="upcoming">À jouer</option>
                        <option value="live">En cours</option>
                        <option value="completed">Terminé</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 2: TRACK, TUG OF WAR & MANUAL OVERRIDES */}
      {activeSection === "piste" && (
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            <strong>Relais (13h45) :</strong> 1 course à 4 équipes (Arbitre et chrono : Tout le
            BDE). Barème officiel : <strong>6 / 4 / 3 / 2 pts</strong> (l'ordre d'arrivée départage
            aussi les égalités au classement final). Les bonus de finales (+3 pts) s'ajoutent
            automatiquement depuis les matchs <code>*-FINAL</code> terminés.
          </p>
          <div className="overflow-x-auto rounded border border-border">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="border-b border-border bg-muted/30 text-[11px] font-medium text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Filière</th>
                  <th className="px-2.5 py-2">Relais 13h45 (6/4/3/2)</th>
                  <th className="px-2.5 py-2">Tir à la corde (Manuel)</th>
                  <th className="px-2.5 py-2">Foot Manuel</th>
                  <th className="px-2.5 py-2">Volley Manuel</th>
                  <th className="px-2.5 py-2">Basket Manuel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {FILIERES_2A.map((f) => {
                  const tb = draft.trackAndBonusPoints[f.code];
                  const mp = draft.manualSportPoints[f.code];
                  return (
                    <tr key={f.code}>
                      <td className="px-3 py-2 font-bold">
                        {f.label}{" "}
                        <span className="text-muted-foreground font-normal">({f.code})</span>
                      </td>
                      <td className="px-2.5 py-1.5">
                        <select
                          aria-label={`Relais ${f.code}`}
                          value={tb.relais}
                          onChange={(e) =>
                            updateTrackBonus(f.code, "relais", Number(e.target.value))
                          }
                          className="rounded border border-border bg-background px-2 py-1 text-xs"
                        >
                          <option value={0}>0 pt (Non couru)</option>
                          <option value={6}>1er : 6 pts</option>
                          <option value={4}>2e : 4 pts</option>
                          <option value={3}>3e : 3 pts</option>
                          <option value={2}>4e : 2 pts</option>
                        </select>
                      </td>
                      <td className="px-2.5 py-1.5">
                        <input
                          type="number"
                          min={0}
                          aria-label={`Corde ${f.code}`}
                          value={tb.corde}
                          onChange={(e) =>
                            updateTrackBonus(f.code, "corde", Number(e.target.value) || 0)
                          }
                          className="w-16 rounded border border-border bg-background px-2 py-1 text-xs tabular-nums"
                        />
                      </td>
                      <td className="px-2.5 py-1.5">
                        <input
                          type="number"
                          min={0}
                          value={mp.football}
                          onChange={(e) =>
                            updateManualSport(f.code, "football", Number(e.target.value) || 0)
                          }
                          className="w-16 rounded border border-border bg-background px-2 py-1 text-xs tabular-nums"
                        />
                      </td>
                      <td className="px-2.5 py-1.5">
                        <input
                          type="number"
                          min={0}
                          value={mp.volleyball}
                          onChange={(e) =>
                            updateManualSport(f.code, "volleyball", Number(e.target.value) || 0)
                          }
                          className="w-16 rounded border border-border bg-background px-2 py-1 text-xs tabular-nums"
                        />
                      </td>
                      <td className="px-2.5 py-1.5">
                        <input
                          type="number"
                          min={0}
                          value={mp.basketball}
                          onChange={(e) =>
                            updateManualSport(f.code, "basketball", Number(e.target.value) || 0)
                          }
                          className="w-16 rounded border border-border bg-background px-2 py-1 text-xs tabular-nums"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 3: FORM SUBMISSIONS & DIRECT LINKS */}
      {activeSection === "submissions" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/20 p-3 text-xs">
            <span className="font-medium text-foreground">
              Liens directs à partager (sans connexion requise) :
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => copyFormLink("benevoles")}
                className="rounded border border-border bg-background px-2.5 py-1 font-semibold hover:bg-muted"
              >
                Copier /formulaires/benevoles
              </button>
              <button
                type="button"
                onClick={() => copyFormLink("capitaines")}
                className="rounded border border-border bg-background px-2.5 py-1 font-semibold hover:bg-muted"
              >
                Copier /formulaires/capitaines
              </button>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-xs font-semibold text-foreground">
                Bénévoles & Arbitres inscrits ({submissions?.volunteers.length ?? 0})
              </h4>
              <button
                type="button"
                onClick={handleExportVolunteersCsv}
                className="rounded border border-border bg-background px-2.5 py-1 text-xs font-semibold hover:bg-muted"
              >
                Exporter CSV
              </button>
            </div>
            {(submissions?.volunteers.length ?? 0) === 0 ? (
              <p className="rounded border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
                Aucune réponse bénévole pour le moment. Partagez /formulaires/benevoles !
              </p>
            ) : (
              <div className="overflow-x-auto rounded border border-border">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="border-b border-border bg-muted/30 text-[11px] font-medium text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Nom</th>
                      <th className="px-3 py-2">Classe</th>
                      <th className="px-3 py-2">Tél</th>
                      <th className="px-3 py-2">Poste 1</th>
                      <th className="px-3 py-2">Poste 2</th>
                      <th className="px-3 py-2">Créneau</th>
                      <th className="px-3 py-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {submissions?.volunteers.map((v, i) => (
                      <tr key={v.id ?? i}>
                        <td className="px-3 py-2 font-semibold">
                          {v.firstName} {v.lastName}
                        </td>
                        <td className="px-3 py-2">{v.classTrack}</td>
                        <td className="px-3 py-2">{v.phone}</td>
                        <td className="px-3 py-2">{v.choice1}</td>
                        <td className="px-3 py-2 text-muted-foreground">{v.choice2}</td>
                        <td className="px-3 py-2">{v.shift}</td>
                        <td className="px-3 py-2 text-muted-foreground">{v.notes || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-xs font-semibold text-foreground">
                Délégations Capitaines 2A ({submissions?.captains.length ?? 0})
              </h4>
              <button
                type="button"
                onClick={handleExportCaptainsCsv}
                className="rounded border border-border bg-background px-2.5 py-1 text-xs font-semibold hover:bg-muted"
              >
                Exporter CSV
              </button>
            </div>
            {(submissions?.captains.length ?? 0) === 0 ? (
              <p className="rounded border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
                Aucune feuille capitaine 2A soumise pour le moment. Partagez /formulaires/capitaines
                !
              </p>
            ) : (
              <div className="overflow-x-auto rounded border border-border">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="border-b border-border bg-muted/30 text-[11px] font-medium text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Classe</th>
                      <th className="px-3 py-2">Capitaine</th>
                      <th className="px-3 py-2">Tél</th>
                      <th className="px-3 py-2">Foot / Volley / Basket</th>
                      <th className="px-3 py-2">Relais / Corde</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {submissions?.captains.map((c, i) => (
                      <tr key={c.id ?? i}>
                        <td className="px-3 py-2 font-bold">{c.filiere}</td>
                        <td className="px-3 py-2 font-semibold">{c.captainName}</td>
                        <td className="px-3 py-2">{c.captainPhone}</td>
                        <td className="px-3 py-2 text-[11px] text-muted-foreground">
                          Foot: {c.footRef || "-"} | Volley: {c.volleyRef || "-"} | Basket:{" "}
                          {c.basketRef || "-"}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-muted-foreground">
                          Relais: {c.relaisRunners || "-"} | Corde: {c.cordeSquad || "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
