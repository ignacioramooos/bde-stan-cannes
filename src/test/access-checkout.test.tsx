import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { loadAccount } from "@/lib/auth";
import { sanitizeRedirect } from "@/lib/redirect";
import { PreCheckoutDialog } from "@/components/bde/PreCheckoutDialog";

const mock = vi.hoisted(() => ({
  rpc: vi.fn(),
  getProfile: vi.fn(),
  reverify: vi.fn(),
  pay: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: mock.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mock.getProfile }) }) }),
  },
}));
vi.mock("@/lib/roster-sheet.functions", () => ({ reverifyStudentWithSheet: mock.reverify }));
vi.mock("@/lib/pay-ticket", () => ({ payForTicket: mock.pay }));

afterEach(() => vi.resetAllMocks());

it("ne déduit jamais les droits d’administration du nom du titulaire", async () => {
  const profile = { first_name: "Juan Ignacio", last_name: "Ramos", status: "approved" };
  mock.getProfile.mockResolvedValue({ data: profile });
  mock.rpc.mockResolvedValueOnce({ data: false }).mockResolvedValueOnce({ data: true });
  expect((await loadAccount("account")).isAdmin).toBe(false);
  expect(mock.rpc).toHaveBeenCalledWith("has_role", { _user_id: "account", _role: "admin" });
  expect((await loadAccount("account")).isAdmin).toBe(true);
});

it("relit le profil après rapprochement avec la feuille à jour", async () => {
  const profile = {
    first_name: "Ana",
    last_name: "Exemple",
    class_track: "EXT",
    status: "pending",
  };
  mock.getProfile
    .mockResolvedValueOnce({ data: profile })
    .mockResolvedValueOnce({ data: { ...profile, status: "approved" } });
  mock.rpc
    .mockResolvedValueOnce({ data: false })
    .mockResolvedValueOnce({ data: { matched: false } });
  mock.reverify.mockResolvedValue({ matched: true });
  const account = await loadAccount("account", "session");
  expect(mock.reverify).toHaveBeenCalledWith({
    data: { accessToken: "session", firstName: "Ana", lastName: "Exemple", classTrack: "EXT" },
  });
  expect(account.profile?.status).toBe("approved");
  expect(account.isAdmin).toBe(false);
});

it.each(["/bal-masque", "/afterclass", undefined])(
  "préserve le retour de paiement vers %s et permet de réessayer",
  async (backPath) => {
    mock.pay.mockResolvedValue(false);
    render(
      <PreCheckoutDialog
        target={{
          ticketId: "reserved",
          ...(backPath ? { backPath } : {}),
          eventTitle: "Bal Masqué",
          tierName: "Non-adhérent",
          priceCents: 2300,
        }}
        accessToken="session"
        onClose={() => {}}
      />,
    );
    const button = screen.getByRole("button", { name: "Continuer vers HelloAsso" });
    expect(mock.pay).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(mock.pay).toHaveBeenCalledWith("session", "reserved", backPath);
    await waitFor(() => expect(button).toBeEnabled());
  },
);

it("conserve les liens locaux et refuse les redirections externes", () => {
  expect(sanitizeRedirect("/forum")).toBe("/forum");
  for (const raw of [
    "//host",
    "/\\host",
    "/%5Chost",
    "/%2Fhost",
    "https://host",
    "/%0D/host",
    "/connexion",
    "/%zz",
  ]) {
    expect(sanitizeRedirect(raw)).toBeUndefined();
  }
});
