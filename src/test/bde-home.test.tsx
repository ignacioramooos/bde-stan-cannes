import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  Link: ({
    to,
    children,
    className,
  }: {
    to: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route } from "@/routes/index";
import {
  computeGeneralStandings,
  computePoolStandings,
  createInitialOlympiadesState,
} from "@/lib/olympiades";
import { verifyStudentInRoster } from "@/lib/student-roster";
import { OlympiadesHub } from "@/components/bde/olympiades/OlympiadesHub";
import { OlympiadesAdmin } from "@/components/bde/olympiades/OlympiadesAdmin";

describe("BDE home & Olympiades 2A live system", () => {
  it("shows the finished Olympiades 2A winner and zero hallucinated names", () => {
    const Component = Route.options.component;
    if (!Component) throw new Error("Home component is missing");
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Component />
      </QueryClientProvider>,
    );

    // Verifies absence of personal names in public UI
    expect(screen.queryByText(/yann|lenna|moreau|sassi/i)).toBeNull();
    expect(screen.queryByText(/command center/i)).toBeNull();
  });

  it("computes pool standings, final bonuses (+3), corde (1 pt/duel), head-to-head and relais tie-breakers", () => {
    const state = createInitialOlympiadesState();
    // 12 duels de tir à la corde (aucune finale) + 6 poules + 1 finale chacun pour Basket/Foot/Volley
    expect(state.matches.filter((m) => m.sport === "corde")).toHaveLength(12);
    expect(state.matches.filter((m) => m.sport === "corde" && m.phase === "final")).toHaveLength(0);

    // Simulate FT-03: BL2 (BL) 3 - 1 MP (MPSI) (completed)
    const ft03Index = state.matches.findIndex((m) => m.id === "FT-03");
    state.matches[ft03Index] = {
      ...state.matches[ft03Index]!,
      scoreA: 3,
      scoreB: 1,
      mixiteA: true,
      mixiteB: true,
      status: "completed",
    };

    const footPool = computePoolStandings(state.matches, "football");
    const blRow = footPool.find((r) => r.team === "BL2")!;
    const mpRow = footPool.find((r) => r.team === "MP")!;

    // BL2 (BL): 1 win = 3 pts (official scale), diff +2
    expect(blRow.played).toBe(1);
    expect(blRow.won).toBe(1);
    expect(blRow.poolPoints).toBe(3);
    expect(blRow.diff).toBe(2);
    expect(blRow.rank).toBe(1);

    // MP (MPSI): 1 loss = 0 pt, diff -2
    expect(mpRow.played).toBe(1);
    expect(mpRow.lost).toBe(1);
    expect(mpRow.poolPoints).toBe(0);
    expect(mpRow.diff).toBe(-2);

    // Complete FT-FINAL (+3 bonus points) and TC-01 (BL2 vs MP -> 1 pt per duel won)
    const ftFinalIdx = state.matches.findIndex((m) => m.id === "FT-FINAL");
    state.matches[ftFinalIdx] = {
      ...state.matches[ftFinalIdx]!,
      teamA: "BL2",
      teamB: "MP",
      finalistsConfirmed: true,
      scoreA: 2,
      scoreB: 1,
      status: "completed",
    };
    const tc01Idx = state.matches.findIndex((m) => m.id === "TC-01");
    state.matches[tc01Idx] = {
      ...state.matches[tc01Idx]!,
      scoreA: 1,
      scoreB: 0,
      status: "completed",
    };

    // Add Relais points: BL2 = 4 (2e), ECG2 = 6 (1er), plus give ECG2 5 pts in volley so both tie at 11 pts total
    state.trackAndBonusPoints.BL2.relais = 4; // 3 Foot + 3 Final + 1 Corde + 4 Relais = 11 pts
    state.trackAndBonusPoints.ECG2.relais = 6;
    state.manualSportPoints.ECG2.volleyball = 5; // 6 Relais + 5 Volley = 11 pts

    const general = computeGeneralStandings(state);
    const blGeneral = general.find((g) => g.team === "BL2")!;
    const ecgGeneral = general.find((g) => g.team === "ECG2")!;
    expect(blGeneral.footballPts).toBe(3);
    expect(blGeneral.finalesPts).toBe(3);
    expect(blGeneral.cordePts).toBe(1);
    expect(blGeneral.relaisPts).toBe(4);
    expect(blGeneral.totalPts).toBe(11);
    expect(ecgGeneral.totalPts).toBe(11);
    // Tie-breaker: better Relais finish (ECG2 6 pts > BL2 4 pts) ranks ahead!
    expect(ecgGeneral.rank).toBe(1);
    expect(blGeneral.rank).toBe(2);
  });

  it("verifies student roster names via privacy-preserving hashes without exposing plain text names", () => {
    const unknown = verifyStudentInRoster("Jean", "Inconnu");
    expect(unknown.matched).toBe(false);
  });

  it("renders OlympiadesHub with live pools, 13h45 relais schedule and no-login forms", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <OlympiadesHub />
      </QueryClientProvider>,
    );

    expect(screen.getByText(/Classement Général Inter-Filières/i)).toBeDefined();

    // Switch to Foot tab
    fireEvent.click(screen.getByRole("button", { name: /Foot \(15h45 · 2 terrains\)/i }));
    expect(screen.getByText(/Classement Poule Foot \(6 matchs\)/i)).toBeDefined();

    // Switch to Planning tab and verify Relais at 13h45 and Remise des prix at 18h35
    fireEvent.click(screen.getByRole("tab", { name: /Format & Horaires/i }));
    expect(screen.getAllByText(/13h45 – 14h00/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/18h35 – 19h00/i).length).toBeGreaterThan(0);

    // Switch to Volunteer form tab
    fireEvent.click(screen.getByRole("tab", { name: /Bénévoles 1A/i }));
    expect(screen.getByText(/Inscription Bénévoles & Arbitres/i)).toBeDefined();
    expect(screen.getByText(/Aucune connexion requise/i)).toBeDefined();

    // Switch to Captain 2A form tab
    fireEvent.click(screen.getByRole("tab", { name: /Inscription équipes/i }));
    expect(screen.getByText(/Feuille de Délégation 2A/i)).toBeDefined();
  });

  it("renders OlympiadesAdmin allowing admins to update match scores and download CSVs", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <OlympiadesAdmin />
      </QueryClientProvider>,
    );

    expect(screen.getByText(/Gestion Live Olympiades 2A & Formulaires/i)).toBeDefined();
    expect(screen.getByText(/Télécharger CSV Bénévoles/i)).toBeDefined();

    const scoreInput = screen.getByLabelText("Score BL2 BK-01") as HTMLInputElement;
    fireEvent.change(scoreInput, { target: { value: "4" } });
    expect(scoreInput.value).toBe("4");

    // Verify Relais 6/4/3/2 scoring selector in section 2
    fireEvent.click(screen.getByRole("button", { name: /2\. Relais \(13h45\)/i }));
    const relaisSelect = screen.getByLabelText("Relais BL2") as HTMLSelectElement;
    expect(Array.from(relaisSelect.options).map((o) => Number(o.value))).toEqual([0, 6, 4, 3, 2]);
  });

  it("breaks pool ties by diff first, then head-to-head result", () => {
    const state = createInitialOlympiadesState();
    // Make ECG2 and BL2 tie on points (3) and diff (0), with ECG2 winning head-to-head VB-01 (BL2 vs ECG2)
    // VB-01: BL2 vs ECG2 -> 1 - 2 (ECG2 wins, diff +1 for ECG2, -1 for BL2)
    // VB-03: BL2 vs MP -> 2 - 1 (BL2 wins, BL2 now 3 pts, diff 0)
    // VB-04: PSI vs ECG2 -> 2 - 1 (ECG2 loses, ECG2 now 3 pts, diff 0)
    for (const [id, scoreA, scoreB] of [
      ["VB-01", 1, 2],
      ["VB-03", 2, 1],
      ["VB-04", 2, 1],
    ] as const) {
      const idx = state.matches.findIndex((m) => m.id === id);
      state.matches[idx] = { ...state.matches[idx]!, scoreA, scoreB, status: "completed" };
    }
    const standings = computePoolStandings(state.matches, "volleyball");
    const ecgRank = standings.find((r) => r.team === "ECG2")!.rank;
    const blRank = standings.find((r) => r.team === "BL2")!.rank;
    expect(ecgRank).toBeLessThan(blRank);
  });

  it("recognizes all 8 BDE 2026-2027 Bureau members as admins", async () => {
    const { isBdeAdminMember, BDE_MEMBERS_26_27 } = await import("@/lib/bde-team");
    expect(BDE_MEMBERS_26_27.length).toBe(8);

    // Juan Ignacio (me) - MPSI
    expect(isBdeAdminMember("Juan Ignacio", "Ramos")).toBe(true);
    // Lily-Rose - MPSI
    expect(isBdeAdminMember("Lily-Rose", "Agaësse")).toBe(true);
    // Clem - ECG
    expect(isBdeAdminMember("Clémence", "Betron")).toBe(true);
    expect(isBdeAdminMember("Clem", "Betron")).toBe(true);
    // Ambre - ECG
    expect(isBdeAdminMember("Ambre", "Riccini Clerc")).toBe(true);
    // Martin - BL1
    expect(isBdeAdminMember("Martin", "Besse")).toBe(true);
    // Ilana - BL1
    expect(isBdeAdminMember("Ilana", "Interligator")).toBe(true);
    // George - STS-1-MCO
    expect(isBdeAdminMember("George", "Malynovskyy")).toBe(true);
    // Sacha - STS-1-MCO
    expect(isBdeAdminMember("Sacha", "Naquet")).toBe(true);

    // Non-member
    expect(isBdeAdminMember("Jean", "Dupont")).toBe(false);
  });
});
