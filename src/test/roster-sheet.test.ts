import { describe, expect, it } from "vitest";
import { parseExternesTab, parseRosterTab } from "@/lib/roster-sheet";

describe("parseRosterTab", () => {
  it("reads students and skips headers and summary lines", () => {
    const rows = parseRosterTab("BL1", [
      ["Num.", "Nom", "Prénom", "Adhère ?", "Âge", "Genre"],
      ["1", "BARAZNA", "Romain", "Oui", "17", "M"],
      ["2", "BESSE", "Martin", "Non", "18", "M"],
      ["", "DUPONT", "Camille", "Oui", "19", "F"],
      [],
      ["", "Total Students", "", "37"],
      ["", "Total Adherents (Oui)", "", "22"],
      ["", "Non-Adherents (Non)", "", "15"],
      ["", "Adhesion Rate (%)", "", "59.5%"],
    ]);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({
      class: "BL1",
      last: "BARAZNA",
      first: "Romain",
      adherent: true,
      gender: "M",
      age: "17",
    });
    expect(rows[1]?.adherent).toBe(false);
    expect(rows[2]).toEqual({
      class: "BL1",
      last: "DUPONT",
      first: "Camille",
      adherent: true,
      gender: "F",
      age: "19",
    });
  });
});

describe("parseExternesTab", () => {
  it("reads guests as non-adherents without class, allowing blank last name or blank row number", () => {
    const rows = parseExternesTab([
      ["Num.", "Nom", "Prénom", "Âge", "Genre"],
      ["1", "PEDRO", "Thomas"],
      ["4", "", "Tim"],
      ["6", "PERRO", "Salomé", "", "", "", "lena bl2"],
      ["13", "Guenego Billot", "Noé"],
      ["", "MARTIN", "Alex", "20", "M"],
      ["", "", "Léo"],
      [],
      ["", "Total Non-Stan", "13"],
      ["", "Total Externes", "12"],
    ]);
    expect(rows).toHaveLength(6);
    expect(rows.every((r) => r.class === "EXT" && !r.adherent)).toBe(true);
    expect(rows[1]).toMatchObject({ first: "Tim", last: "" });
    expect(rows[2]?.age).toBe("");
    expect(rows[3]).toEqual({
      class: "EXT",
      last: "Guenego Billot",
      first: "Noé",
      adherent: false,
      gender: "",
      age: "",
    });
    expect(rows[4]).toEqual({
      class: "EXT",
      last: "MARTIN",
      first: "Alex",
      adherent: false,
      gender: "M",
      age: "20",
    });
    expect(rows[5]).toEqual({
      class: "EXT",
      last: "",
      first: "Léo",
      adherent: false,
      gender: "",
      age: "",
    });
  });
});
