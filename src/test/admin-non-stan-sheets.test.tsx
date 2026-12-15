import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountsManager } from "@/components/bde/admin/AccountsManager";
import { QuickRosterBar } from "@/components/bde/admin/QuickRosterBar";

const mocks = vi.hoisted(() => ({
  addExterne: vi.fn(),
  syncSheet: vi.fn(),
  rpc: vi.fn(),
  profilesOrder: vi.fn(),
  getSession: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => ({
    validator: () => ({ handler: (h: unknown) => h }),
    handler: (h: unknown) => h,
  }),
}));

vi.mock("@/lib/roster-sheet.functions", () => ({
  addExterneToRoster: mocks.addExterne,
  syncRosterFromSheet: mocks.syncSheet,
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: { getSession: mocks.getSession },
    rpc: mocks.rpc,
    from: () => ({
      select: () => ({ order: mocks.profilesOrder }),
    }),
  },
}));

afterEach(() => vi.resetAllMocks());

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("Non-Stan externe quick-add & Google Sheet linking", () => {
  it("adds a Non-Stan guest (even without last name) and mirrors to Google Sheets", async () => {
    mocks.getSession.mockResolvedValue({ data: { session: { access_token: "tok_admin_12345" } } });
    mocks.addExterne.mockResolvedValue({
      ok: true,
      firstName: "Tim",
      lastName: "",
      relinked: 1,
      sheetSynced: true,
    });

    wrap(<QuickRosterBar />);

    fireEvent.change(screen.getByLabelText("Prénom de l'invité Non-Stan"), {
      target: { value: "Tim" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter Non-Stan" }));

    await waitFor(() =>
      expect(mocks.addExterne).toHaveBeenCalledWith({
        data: { accessToken: "tok_admin_12345", firstName: "Tim", lastName: "" },
      }),
    );
  });

  it("shows Lier au Sheet on auto-approved unlinked accounts and filters unlinked rows", async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } });
    mocks.profilesOrder.mockResolvedValue({
      data: [
        {
          id: "u-linked",
          email: "linked@stan.fr",
          first_name: "Romain",
          last_name: "Barazna",
          class_track: "BL1",
          age: 18,
          status: "approved",
          adhesion_status: true,
          onboarded: true,
        },
        {
          id: "u-unlinked",
          email: "typo@stan.fr",
          first_name: "Camile",
          last_name: "Dupond",
          class_track: "MPSI",
          age: 18,
          status: "approved",
          adhesion_status: false,
          onboarded: true,
        },
      ],
      error: null,
    });
    mocks.rpc.mockImplementation((name: string) => {
      if (name === "admin_roster_links") {
        return Promise.resolve({
          data: [
            {
              roster_id: 1,
              profile_id: "u-linked",
              first_name: "Romain",
              last_name: "BARAZNA",
              class_track: "BL1",
            },
          ],
          error: null,
        });
      }
      if (name === "admin_roster_candidates") {
        return Promise.resolve({
          data: [
            {
              id: 42,
              first_name: "Camille",
              last_name: "DUPONT",
              class_track: "MPSI",
              score: 0.91,
              taken: false,
            },
          ],
          error: null,
        });
      }
      if (name === "admin_link_roster") {
        return Promise.resolve({ data: { matched: true }, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    });

    wrap(<AccountsManager />);

    expect(await screen.findByText("Camile Dupond")).toBeTruthy();
    // Approved but unlinked account STILL gets the "Lier au Sheet" action!
    const linkBtn = await screen.findByRole("button", { name: "Lier au Sheet" });
    expect(linkBtn).toBeTruthy();

    // Filter to unlinked accounts only
    fireEvent.click(screen.getByRole("button", { name: /Non liés au Sheet \(1\)/ }));
    expect(screen.queryByText("Romain Barazna")).toBeNull();
    expect(screen.getByText("Camile Dupond")).toBeTruthy();

    // Open candidates and link to Sheet row
    fireEvent.click(screen.getByRole("button", { name: "Lier au Sheet" }));
    const candidateBtn = await screen.findByRole("button", { name: /Camille DUPONT · MPSI/ });
    fireEvent.click(candidateBtn);

    await waitFor(() =>
      expect(mocks.rpc).toHaveBeenCalledWith("admin_link_roster", {
        _profile: "u-unlinked",
        _roster: 42,
      }),
    );
  });
});
