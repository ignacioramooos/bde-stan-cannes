import { describe, expect, it } from "vitest";
import { parseBirthdate, parseExternesTab, parseRosterTab } from "@/lib/roster-sheet";

describe("parseBirthdate", () => {
  it("normalizes French and ISO date formats and rejects invalid dates", () => {
    expect(parseBirthdate("16/12/2006")).toBe("2006-12-16");
    expect(parseBirthdate("6/1/2007")).toBe("2007-01-06");
    expect(parseBirthdate("2005-03-21")).toBe("2005-03-21");
    expect(parseBirthdate("04.11.2006")).toBe("2006-11-04");
    expect(parseBirthdate("31/02/2006")).toBe("");
    expect(parseBirthdate("lena bl2")).toBe("");
    expect(parseBirthdate("")).toBe("");
  });
});

describe("parseRosterTab", () => {
  it("reads students and skips headers and summary lines", () => {
    const rows = parseRosterTab("BL1", [
      ["Num.", "Nom", "Prénom", "Adhère ?", "Âge", "Genre", "Date de naissance"],
      ["1", "BARAZNA", "Romain", "Oui", "17", "M", "16/12/2008"],
      ["2", "BESSE", "Martin", "Non", "18", "M"],
      ["", "DUPONT", "Camille", "Oui", "19", "F", "2007-05-03"],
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
      birthdate: "2008-12-16",
    });
    expect(rows[1]?.adherent).toBe(false);
    expect(rows[1]?.birthdate).toBe("");
    expect(rows[2]).toEqual({
      class: "BL1",
      last: "DUPONT",
      first: "Camille",
      adherent: true,
      gender: "F",
      age: "19",
      birthdate: "2007-05-03",
    });
  });

  it("supports L3 tab with the same columns", () => {
    const rows = parseRosterTab("L3", [
      ["Num.", "Nom", "Prénom", "Adhère ?", "Âge", "Genre", "Date de naissance"],
      ["1", "MARTIN", "Lucas", "Oui", "20", "M", "14/07/2006"],
    ]);
    expect(rows).toEqual([
      {
        class: "L3",
        last: "MARTIN",
        first: "Lucas",
        adherent: true,
        gender: "M",
        age: "20",
        birthdate: "2006-07-14",
      },
    ]);
  });
});

describe("parseExternesTab", () => {
  it("reads guests as non-adherents without class, allowing blank last name or blank row number", () => {
    const rows = parseExternesTab([
      ["Num.", "Nom", "Prénom", "Âge", "Genre", "Date de naissance"],
      ["1", "PEDRO", "Thomas"],
      ["4", "", "Tim"],
      ["6", "PERRO", "Salomé", "", "", "", "lena bl2"],
      ["13", "Guenego Billot", "Noé"],
      ["", "MARTIN", "Alex", "20", "M", "02/03/2006"],
      ["", "", "Léo"],
      [],
      ["", "Total Non-Stan", "13"],
      ["", "Total Externes", "12"],
    ]);
    expect(rows).toHaveLength(6);
    expect(rows.every((r) => r.class === "EXT" && !r.adherent)).toBe(true);
    expect(rows[1]).toMatchObject({ first: "Tim", last: "" });
    expect(rows[2]?.age).toBe("");
    expect(rows[2]?.birthdate).toBe("");
    expect(rows[3]).toEqual({
      class: "EXT",
      last: "Guenego Billot",
      first: "Noé",
      adherent: false,
      gender: "",
      age: "",
      birthdate: "",
    });
    expect(rows[4]).toEqual({
      class: "EXT",
      last: "MARTIN",
      first: "Alex",
      adherent: false,
      gender: "M",
      age: "20",
      birthdate: "2006-03-02",
    });
    expect(rows[5]).toEqual({
      class: "EXT",
      last: "",
      first: "Léo",
      adherent: false,
      gender: "",
      age: "",
      birthdate: "",
    });
  });
});
