import {
  EXTERNES_RANGE,
  parseExternesTab,
  parseRosterTab,
  ROSTER_CLASS_TABS,
  ROSTER_SHEET_ID,
  type RosterSheetRow,
} from "./roster-sheet";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_sheets/v4";

export async function readRosterSheet(): Promise<{ rows: RosterSheetRow[] } | { error: string }> {
  const lk = process.env["LOVABLE_API_KEY"];
  const sk = process.env["GOOGLE_SHEETS_API_KEY"];
  if (!lk || !sk) return { error: "Google Sheet non connecté" };
  const qs =
    ROSTER_CLASS_TABS.map((t) => `ranges=${t}!B2:G300`).join("&") +
    `&ranges=${EXTERNES_RANGE}!B2:F300`;
  const res = await fetch(`${GATEWAY_URL}/spreadsheets/${ROSTER_SHEET_ID}/values:batchGet?${qs}`, {
    headers: { Authorization: `Bearer ${lk}`, "X-Connection-Api-Key": sk },
  });
  if (!res.ok) {
    const body = await res.text();
    console.error(`Roster sheet read failed [${res.status}]: ${body}`);
    return { error: `Lecture du Sheet impossible (${res.status})` };
  }
  const json = (await res.json()) as { valueRanges?: { values?: string[][] }[] };
  const rows: RosterSheetRow[] = [];
  ROSTER_CLASS_TABS.forEach((tab, i) =>
    rows.push(...parseRosterTab(tab, json.valueRanges?.[i]?.values ?? [])),
  );
  rows.push(...parseExternesTab(json.valueRanges?.[ROSTER_CLASS_TABS.length]?.values ?? []));
  if (rows.length < 50) return { error: `Seulement ${rows.length} élèves lus — synchro annulée` };
  return { rows };
}

const normCell = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const safeCell = (v: string) => (/^[=+\-@]/.test(v) ? `'${v}` : v);

/**
 * Mirrors a newly added Non-Stan guest to the "Non-Stan" tab of the BDE Google Sheet.
 * Inserts cleanly above any "Total" summary row and updates its COUNTA formula.
 */
export async function appendExterneToSheet(
  firstName: string,
  lastName: string,
): Promise<{ ok: true; alreadyPresent?: boolean } | { ok: false; error: string }> {
  const lk = process.env["LOVABLE_API_KEY"];
  const sk = process.env["GOOGLE_SHEETS_API_KEY"];
  if (!lk || !sk) return { ok: false, error: "Google Sheet non connecté" };

  const headers = {
    Authorization: `Bearer ${lk}`,
    "X-Connection-Api-Key": sk,
    "Content-Type": "application/json",
  };
  const readRes = await fetch(
    `${GATEWAY_URL}/spreadsheets/${ROSTER_SHEET_ID}/values/${EXTERNES_RANGE}!B2:D300`,
    {
      headers: { Authorization: `Bearer ${lk}`, "X-Connection-Api-Key": sk },
    },
  );
  if (!readRes.ok) return { ok: false, error: `Lecture Sheet ${readRes.status}` };

  const readJson = (await readRes.json()) as { values?: string[][] };
  const values = readJson.values ?? [];

  const targetFirst = normCell(firstName);
  const targetLast = normCell(lastName);

  let maxNum = 0;
  let lastStudentRow = 1; // 1-based sheet row (row 1 is header, B2 is index 0 -> row 2)
  let totalRow: number | null = null;
  let totalLabel = "Total Non-Stan";

  for (let i = 0; i < values.length; i++) {
    const sheetRow = i + 2;
    const [rawNum = "", rawLast = "", rawFirst = ""] = values[i] ?? [];
    const numStr = rawNum.trim();
    const lastStr = rawLast.trim();
    const firstStr = rawFirst.trim();

    if (/^total\b/i.test(lastStr)) {
      totalRow = sheetRow;
      totalLabel = lastStr;
      break;
    }
    if (!firstStr && !lastStr && !numStr) continue;

    if (normCell(firstStr) === targetFirst && normCell(lastStr) === targetLast) {
      return { ok: true, alreadyPresent: true };
    }
    if (/^\d+$/.test(numStr)) maxNum = Math.max(maxNum, Number(numStr));
    if (firstStr) lastStudentRow = sheetRow;
  }

  const nextNum = maxNum + 1;
  const writeRow = lastStudentRow + 1;
  const newRow = [String(nextNum), safeCell(lastName.trim()), safeCell(firstName.trim())];

  const updates: { range: string; values: string[][] }[] = [
    { range: `${EXTERNES_RANGE}!B${writeRow}:D${writeRow}`, values: [newRow] },
  ];

  if (totalRow !== null) {
    const nextTotalRow = totalRow === writeRow ? writeRow + 1 : totalRow;
    const formula = `=COUNTA('Non-Stan'!D2:D${writeRow})`;
    if (totalRow === writeRow) {
      updates.push({
        range: `${EXTERNES_RANGE}!B${nextTotalRow}:D${nextTotalRow}`,
        values: [["", totalLabel, formula]],
      });
    } else {
      updates.push({
        range: `${EXTERNES_RANGE}!D${nextTotalRow}`,
        values: [[formula]],
      });
    }
  }

  const writeRes = await fetch(
    `${GATEWAY_URL}/spreadsheets/${ROSTER_SHEET_ID}/values:batchUpdate`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({ valueInputOption: "USER_ENTERED", data: updates }),
    },
  );
  if (!writeRes.ok) {
    const body = await writeRes.text();
    console.error(`Externe Sheet mirror failed [${writeRes.status}]: ${body}`);
    return { ok: false, error: `Écriture Sheet ${writeRes.status}` };
  }
  return { ok: true };
}
