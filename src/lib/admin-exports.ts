import { classLabel, CLASS_OPTIONS, toClassOption } from "./afterclass-flow";
import { isMinor } from "./minor";
import { normalizeNameToken } from "./name-matching";
import type { CheckinRow } from "./door";
import type { HoodieOrder } from "./bde-modules-mock";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "./database.types";

type Client = SupabaseClient<Database>;
export type ExportRow = Record<string, string | number | boolean | null>;

export function ticketAgeColumns(age: number | null | undefined): ExportRow {
  return {
    Âge: age ?? "",
    Mineur: age == null ? "À vérifier" : isMinor(age) ? "Oui" : "Non",
  };
}

function assertNoError<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`Export impossible : ${result.error.message}`);
  return result.data;
}

function flatten(value: Json): string | number | boolean | null {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  )
    return value;
  return JSON.stringify(value);
}

export async function fetchAdminExportRows(client: Client): Promise<ExportRow[]> {
  const [submissions, responses, profiles] = await Promise.all([
    client.from("form_submissions").select("id,form_id,user_id,answers,created_at"),
    client.from("poll_responses").select("id,poll_id,option_id,user_id,created_at"),
    client.from("profiles").select("id,email,class_track,adhesion_status"),
  ]);
  const submissionRows = assertNoError(
    submissions.data ? submissions : { data: [], error: submissions.error },
  ) as Array<Database["public"]["Tables"]["form_submissions"]["Row"]>;
  const responseRows = assertNoError(
    responses.data ? responses : { data: [], error: responses.error },
  ) as Array<Database["public"]["Tables"]["poll_responses"]["Row"]>;
  const profileRows = assertNoError(
    profiles.data ? profiles : { data: [], error: profiles.error },
  ) as Array<Database["public"]["Tables"]["profiles"]["Row"]>;
  const profileById = new Map(profileRows.map((profile) => [profile.id, profile]));

  return [
    ...submissionRows.map((row) => ({
      type: "formulaire",
      id: row.id,
      form_id: row.form_id,
      poll_id: null,
      option_id: null,
      user_id: row.user_id,
      email: profileById.get(row.user_id ?? "")?.email ?? null,
      adhesion_status: profileById.get(row.user_id ?? "")?.adhesion_status ?? null,
      answers: flatten(row.answers),
      created_at: row.created_at,
    })),
    ...responseRows.map((row) => ({
      type: "vote",
      id: row.id,
      form_id: null,
      poll_id: row.poll_id,
      option_id: row.option_id,
      user_id: row.user_id,
      email: profileById.get(row.user_id ?? "")?.email ?? null,
      adhesion_status: profileById.get(row.user_id ?? "")?.adhesion_status ?? null,
      answers: null,
      created_at: row.created_at,
    })),
  ];
}

export function rowsToCsv(rows: ExportRow[]): string {
  if (!rows.length) return "\ufeff";
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const escape = (raw: ExportRow[string]) => {
    const value = typeof raw === "string" && /^[\s]*[=+@-]/.test(raw) ? "'" + raw : raw;
    return `"${String(value ?? "").replaceAll('"', '""')}"`;
  };
  return `\ufeff${[columns, ...rows.map((row) => columns.map((column) => row[column] ?? null))]
    .map((line) => line.map(escape).join(";"))
    .join("\r\n")}`;
}

export function downloadCsv(filename: string, rows: ExportRow[]): void {
  const csvContent = rowsToCsv(rows.length > 0 ? rows : [{ Info: "Aucune donnee" }]);
  if (typeof window !== "undefined" && typeof URL.createObjectURL === "function") {
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
}

export async function rowsToXlsx(rows: ExportRow[]): Promise<Uint8Array> {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Export BDE");
  sheet["!cols"] = Object.keys(rows[0] ?? {}).map((key) => ({
    wch: Math.min(
      48,
      Math.max(key.length, ...rows.map((row) => String(row[key] ?? "").length)) + 3,
    ),
  }));
  return new Uint8Array(XLSX.write(workbook, { bookType: "xlsx", type: "array" }) as ArrayBuffer);
}

export async function downloadWorkbook(
  filename: string,
  sheets: { name: string; rows: ExportRow[] }[],
): Promise<void> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  for (const s of sheets) {
    const safeName = s.name.slice(0, 31) || "Feuille";
    const ws = XLSX.utils.json_to_sheet(s.rows.length > 0 ? s.rows : [{ Info: "Aucune donnee" }]);
    XLSX.utils.book_append_sheet(workbook, ws, safeName);
  }
  const bytes = XLSX.write(workbook, {
    bookType: "xlsx",
    type: "array",
  }) as Uint8Array;
  if (typeof window !== "undefined" && typeof URL.createObjectURL === "function") {
    const blob = new Blob([bytes as BlobPart], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
}

type Student = {
  first_name: string | null;
  last_name: string | null;
  class_track: string | null;
  age?: number | null;
  gender?: string | null;
  adhesion_status: boolean;
};

export function rosterRows(students: Student[], filter: "all" | "members" | "others"): ExportRow[] {
  const member = (s: Student) => toClassOption(s.class_track) !== "EXT" && s.adhesion_status;
  return students
    .filter((s) => filter === "all" || member(s) === (filter === "members"))
    .map((s) => ({
      Nom: s.last_name ?? "",
      Prénom: s.first_name ?? "",
      Classe: classLabel(s.class_track),
      Âge: s.age ?? "",
      Mineur: s.age == null ? "À vérifier" : isMinor(s.age) ? "Oui" : "Non",
      Genre: s.gender ?? "",
      "Adhérent BDE": member(s) ? "Oui" : "Non",
    }));
}

export function participantRows(checkins: CheckinRow[], byClass: boolean): ExportRow[] {
  const attendees = checkins
    .filter((r) => r.status === "paid" || r.status === "used")
    .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "fr"));
  const name = (r: CheckinRow) => r.name?.trim() || "Nom à vérifier";
  if (!byClass)
    return attendees.map((r) => ({
      Classe: classLabel(r.class_track),
      Nom: name(r),
      Âge: r.age ?? "",
      Mineur: r.age == null ? "À vérifier" : isMinor(r.age) ? "OUI" : "Non",
      Adhérent: toClassOption(r.class_track) !== "EXT" && r.adherent ? "Oui" : "Non",
      Tarif: r.tier ?? "",
      "Statut entrée": r.status === "used" ? "Entré" : "Payé à venir",
    }));
  const groups = new Map<string, string[]>(CLASS_OPTIONS.map((o) => [classLabel(o.value), []]));
  for (const r of attendees) {
    const label = classLabel(toClassOption(r.class_track)) || "Classe à vérifier";
    if (!groups.has(label)) groups.set(label, []);
    const marker = isMinor(r.age) ? "[MINEUR] " : r.age == null ? "[ÂGE À VÉRIFIER] " : "";
    const age = r.age == null ? "" : ` · ${r.age} ans`;
    groups.get(label)!.push(marker + name(r) + age);
  }
  const count = Math.max(...Array.from(groups.values(), (g) => g.length));
  return Array.from({ length: count }, (_, i) =>
    Object.fromEntries(Array.from(groups, ([label, names]) => [label, names[i] ?? ""])),
  );
}

// Keep lists complete even when the API limits a single response to 1,000 rows.
export async function allRows<T>(
  page: (
    start: number,
    end: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const result: T[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await page(offset, offset + 499);
    if (error) throw new Error(error.message);
    result.push(...(data ?? []));
    if (!data || data.length < 500) return result;
  }
}

export async function fetchRoster(
  client: Client,
): Promise<{ students: Student[]; warning?: string }> {
  try {
    const students = await allRows((a, b) =>
      client.rpc("admin_list_roster").order("id").range(a, b),
    );
    if (students.every((s) => "age" in s && "gender" in s)) return { students };
    try {
      const extra = await allRows((a, b) =>
        client.rpc("admin_roster_demographics").order("id").range(a, b),
      );
      const details = new Map(extra.map((r) => [r.id, r]));
      return { students: students.map((s) => ({ ...s, ...details.get(s.id) })) };
    } catch {
      return {
        students,
        warning: "Âges ou genres indisponibles. Vérifie les données avant diffusion.",
      };
    }
  } catch {
    const students = await allRows((a, b) =>
      client
        .from("profiles")
        .select("first_name,last_name,class_track,age,adhesion_status")
        .order("id")
        .range(a, b),
    );
    return {
      students,
      warning:
        "Liste officielle indisponible. Seuls les profils inscrits sont inclus, sans le genre.",
    };
  }
}

export function hoodieOrdersToRows(
  orders: (Omit<HoodieOrder, "track" | "price"> & { track: string; price: number | null })[],
): ExportRow[] {
  return orders.map((o) => ({
    Nom: o.name,
    Filière: classLabel(o.track),
    Adhérent: o.member ? "Oui" : "Non",
    Taille: o.size,
    "Prix (€)": o.price,
  }));
}

export type RosterAgeLookup = {
  byProfileId: Map<string, number>;
  byName: Map<string, number | null>;
};

export function buildRosterAgeLookup(
  roster: Array<{ id: number; first_name: string | null; last_name: string | null }>,
  demographics: Array<{ id: number; age: number | null }>,
  links: Array<{ roster_id: number; profile_id: string }>,
): RosterAgeLookup {
  const ageByRosterId = new Map<number, number>();
  for (const d of demographics) {
    if (d.age != null) ageByRosterId.set(d.id, d.age);
  }
  const byProfileId = new Map<string, number>();
  for (const link of links) {
    const age = ageByRosterId.get(link.roster_id);
    if (age != null) byProfileId.set(link.profile_id, age);
  }
  const byName = new Map<string, number | null>();
  for (const r of roster) {
    const age = ageByRosterId.get(r.id);
    if (age == null) continue;
    const key = `${normalizeNameToken(r.first_name)}|${normalizeNameToken(r.last_name)}`;
    if (key === "|") continue;
    if (!byName.has(key)) byName.set(key, age);
    else if (byName.get(key) !== age) byName.set(key, null);
  }
  return { byProfileId, byName };
}

export function resolveTicketAge(input: {
  ticketId: string;
  userId: string | null;
  profileAge: number | null | undefined;
  guestAge: number | null | undefined;
  firstName: string | null | undefined;
  lastName: string | null | undefined;
  checkinAges?: Map<string, number | null> | undefined;
  rosterAges?: RosterAgeLookup | undefined;
}): number | null {
  const fromCheckin = input.checkinAges?.get(input.ticketId);
  if (fromCheckin != null) return fromCheckin;
  if (input.profileAge != null) return input.profileAge;
  if (input.guestAge != null) return input.guestAge;
  if (input.userId) {
    const fromLink = input.rosterAges?.byProfileId.get(input.userId);
    if (fromLink != null) return fromLink;
  }
  const key = `${normalizeNameToken(input.firstName)}|${normalizeNameToken(input.lastName)}`;
  if (key !== "|") {
    const fromName = input.rosterAges?.byName.get(key);
    if (fromName != null) return fromName;
  }
  return null;
}
