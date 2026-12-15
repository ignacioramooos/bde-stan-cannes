import { describe, expect, it } from "vitest";
import { proposal, publicLink } from "@/lib/resource-proposal";
it.each([
  "https:example.org",
  "https:///example.org",
  "http://example.org",
  "https://@example.org",
  "https://test:pwd@example.org",
  "https://host name",
])("rejette %s", (url) => expect(publicLink(url)).toBeNull());
describe("Propositions de ressources", () => {
  const example = {
    title: " Fiche ",
    url: "https://example.org/td",
    track: "MP",
    subject: "Physique",
  };
  it("vérifie aussi les données reçues par le bureau", () => {
    expect(proposal(example)?.title).toBe("Fiche");
    expect(proposal({ ...example, subject: "Interne" })).toBeNull();
    expect(proposal({ ...example, url: "javascript:alert(1)" })).toBeNull();
    expect(proposal({ ...example, url: "https://test:pwd@example.org" })).toBeNull();
    expect(proposal(null)).toBeNull();
  });
});
