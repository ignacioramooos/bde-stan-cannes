import { CANNES_TZ } from "./cannes";
import { createServerFn } from "@tanstack/react-start";
import { PULL_PROMO_SHEET_ID, validatePullOrder, type PullPromoOrder } from "./pull-promo";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_sheets/v4";
const clip = (s: unknown, n: number) =>
  String(s ?? "")
    .trim()
    .slice(0, n);

/** Appends one pull order to the Google Sheet. The DB row is the source of truth; this is a mirror. */
export const appendPullToSheet = createServerFn({ method: "POST" })
  .validator((d: PullPromoOrder) => {
    const o: PullPromoOrder = {
      classTrack: clip(d?.classTrack, 20),
      lastName: clip(d?.lastName, 80),
      firstName: clip(d?.firstName, 80),
      size: clip(d?.size, 5),
      word: clip(d?.word, 200),
    };
    if (Object.keys(validatePullOrder(o)).length) throw new Error("Commande invalide");
    return o;
  })
  .handler(async ({ data }) => {
    const lk = process.env["LOVABLE_API_KEY"];
    const sk = process.env["GOOGLE_SHEETS_API_KEY"];
    if (!lk || !sk) return { ok: false as const, error: "Sheet non configuré" };
    // Leading apostrophe keeps user text from being read as a formula.
    const safe = (v: string) => (/^[=+\-@]/.test(v) ? `'${v}` : v);
    const date = new Date().toLocaleString("fr-FR", { timeZone: CANNES_TZ });
    const res = await fetch(
      `${GATEWAY_URL}/spreadsheets/${PULL_PROMO_SHEET_ID}/values/Reponses!A:F:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${lk}`,
          "X-Connection-Api-Key": sk,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          values: [
            [date, data.classTrack, data.lastName, data.firstName, data.size, data.word].map(safe),
          ],
        }),
      },
    );
    if (!res.ok) {
      console.error(`Sheets append failed [${res.status}]: ${await res.text()}`);
      return { ok: false as const, error: `Sheets ${res.status}` };
    }
    return { ok: true as const };
  });
