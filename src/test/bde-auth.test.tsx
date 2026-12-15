import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { voteAccess } from "@/lib/auth";
import { PollCard } from "@/components/bde/polls/PollCard";
import { mockPolls } from "@/lib/bde-modules-mock";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

describe("accès au vote", () => {
  it("non connecté → anonyme", () => expect(voteAccess(false, "approved")).toBe("anonymous"));
  it("connecté mais en attente → bloqué", () =>
    expect(voteAccess(true, "pending")).toBe("pending"));
  it("compte sans profil → en attente", () => expect(voteAccess(true, null)).toBe("pending"));
  it("validé → peut voter", () => expect(voteAccess(true, "approved")).toBe("approved"));

  const activePoll = { ...mockPolls[0]!, isClosed: false };

  it("pas de bouton Voter sans connexion", () => {
    render(<PollCard poll={activePoll} access="anonymous" />);
    expect(screen.queryByRole("button", { name: "Voter" })).toBeNull();
    expect(screen.getByText("Connecte-toi pour voter")).toBeTruthy();
  });

  it("pas de bouton Voter pour un compte en attente", () => {
    render(<PollCard poll={activePoll} access="pending" />);
    expect(screen.queryByRole("button", { name: "Voter" })).toBeNull();
  });
});
