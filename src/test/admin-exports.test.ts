import { it, expect } from "vitest";
import { participantRows, rosterRows, rowsToCsv, rowsToXlsx, allRows } from "@/lib/admin-exports";
import type { CheckinRow } from "@/lib/door";
const sample = {
  name: "Éva",
  status: "paid",
  age: 17,
  class_track: "ECG1",
  adherent: true,
  tier: "Adhérent",
} as CheckinRow;
const rows = [
  sample,
  { ...sample, age: 18, name: "Ana", status: "used", class_track: "EXT" },
  { ...sample, name: "Réservé", status: "reserved" },
  { ...sample, name: "Annulé", status: "cancelled" },
];
it("exporte les entrées payées et utilisées, et distingue les mineurs", async () => {
  const list = participantRows(rows, false);
  expect(list).toHaveLength(2);
  expect(list[0]).toMatchObject({ Classe: "Non-Stan", Mineur: "Non", Adhérent: "Non" });
  expect(list[1]).toMatchObject({ Classe: "ECG 1", Mineur: "OUI" });
  const columns = participantRows(rows, true);
  expect(Object.keys(columns[0]!)).toEqual([
    "MPSI",
    "PCSI",
    "MP",
    "PSI",
    "ECG 1",
    "ECG 2",
    "BL 1",
    "BL 2",
    "BTS 1",
    "BTS 2",
    "L3",
    "Non-Stan",
  ]);
  expect(columns[0]).toMatchObject({ "ECG 1": "[MINEUR] Éva", "Non-Stan": "Ana" });
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await rowsToXlsx(columns));
  expect(XLSX.utils.sheet_to_json(wb.Sheets["Export BDE"]!)).toEqual(columns);
});
it("garde les anciens libellés non reconnus et signale les âges inconnus", () => {
  expect(
    participantRows([{ ...sample, class_track: null, age: null }], true)[0]?.["Classe à vérifier"],
  ).toContain("Éva");
  expect(participantRows([{ ...sample, age: null }], false)[0]?.["Mineur"]).toBe("À vérifier");
});
it("sépare les listes d'adhésion", () => {
  const base = {
    first_name: "Test",
    last_name: "Étudiant",
    age: 17,
    class_track: "STS2",
    adhesion_status: true,
  };
  const students = [base, { ...base, class_track: "EXT" }];
  expect(rosterRows(students, "all")).toHaveLength(2);
  expect(rosterRows(students, "members")).toMatchObject([{ Classe: "BTS 2", Mineur: "Oui" }]);
  expect(rosterRows(students, "others")).toMatchObject([
    { Classe: "Non-Stan", "Adhérent BDE": "Non" },
  ]);
  expect(rowsToCsv([{ Name: "=1+1" }])).toContain("'=1+1");
});
it("récupère toutes les pages du roster", async () => {
  const items = Array.from({ length: 1001 }, (_, i) => i);
  expect(await allRows(async (a, b) => ({ data: items.slice(a, b + 1), error: null }))).toEqual(
    items,
  );
});
