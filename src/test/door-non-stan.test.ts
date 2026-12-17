import { describe, expect, it } from "vitest";
import { isNonStanRefused } from "@/lib/door";

describe("Non-Stan refused at the door", () => {
  it("flags a scan the database blocked as Non-Stan", () => {
    expect(isNonStanRefused({ blocked: "non_stan" })).toBe(true);
  });
  it("leaves ordinary scans alone", () => {
    expect(isNonStanRefused({})).toBe(false);
    expect(isNonStanRefused({ blocked: null })).toBe(false);
  });
});
