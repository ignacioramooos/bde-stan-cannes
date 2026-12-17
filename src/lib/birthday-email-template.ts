import { classLabel } from "./afterclass-flow";
import { CANNES_TZ } from "./cannes";
import { escapeHtml, resolvePublicOrigin } from "./ticket-email-template";

export interface BirthdayEmailPayload {
  first_name: string | null;
  last_name: string | null;
  class_track: string | null;
  custom_message?: string | null | undefined;
}

/** Returns current { year, month, day } in Europe/Paris timezone. */
export function cannesTodayParts(refDate: Date = new Date()): {
  year: number;
  month: number;
  day: number;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CANNES_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(refDate);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { year: get("year"), month: get("month"), day: get("day") };
}

/** True during the 12h hour (noon) in Cannes, when the automatic birthday send runs. */
export function isCannesNoon(refDate: Date = new Date()): boolean {
  const hour = new Intl.DateTimeFormat("en-GB", {
    timeZone: CANNES_TZ,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(refDate);
  return Number(hour) === 12;
}

/** True when an ISO YYYY-MM-DD birthdate matches today's month & day in Cannes/Paris timezone. */
export function isBirthdayToday(
  birthdate: string | null | undefined,
  refDate: Date = new Date(),
): boolean {
  if (!birthdate) return false;
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(birthdate.trim());
  if (!m) return false;
  const { month, day } = cannesTodayParts(refDate);
  return Number(m[1]) === month && Number(m[2]) === day;
}

export function buildBirthdayEmailSubject(p: BirthdayEmailPayload): string {
  const first = p.first_name?.trim();
  return first
    ? `Joyeux anniversaire ${first} ! — BDE Stanislas Cannes`
    : "Joyeux anniversaire ! — BDE Stanislas Cannes";
}

export function buildBirthdayEmailText(p: BirthdayEmailPayload, origin?: string): string {
  const publicOrigin = resolvePublicOrigin(origin);
  const first = p.first_name?.trim();
  const fullName = [p.first_name, p.last_name].filter(Boolean).join(" ").trim();
  const cls = classLabel(p.class_track);
  const custom = p.custom_message?.trim();

  return [
    first ? `Bonjour ${first},` : "Bonjour,",
    "",
    "Toute l'équipe du BDE Stanislas Cannes te souhaite un très joyeux anniversaire !",
    fullName ? `Belle journée à toi${cls ? ` (${cls})` : ""}.` : "",
    ...(custom ? ["", custom] : []),
    "",
    `À très vite sur le campus ou aux prochains événements : ${publicOrigin}`,
    "",
    "— Le BDE Stanislas Cannes",
  ]
    .filter((l, i, arr) => !(l === "" && arr[i - 1] === ""))
    .join("\n");
}

export function buildBirthdayEmailHtml(p: BirthdayEmailPayload, origin?: string): string {
  const publicOrigin = resolvePublicOrigin(origin);
  const logoUrl = `${publicOrigin}/bde-stan-logo-inverse.png`;
  const first = p.first_name?.trim() || "";
  const fullName =
    [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || "Élève Stanislas";
  const cls = classLabel(p.class_track);
  const custom = p.custom_message?.trim() ?? "";

  const heading = first ? `Joyeux anniversaire, ${escapeHtml(first)} !` : "Joyeux anniversaire !";
  const preheader = first
    ? `${first}, toute l'équipe du BDE Stanislas Cannes te souhaite un très joyeux anniversaire !`
    : "Toute l'équipe du BDE Stanislas Cannes te souhaite un très joyeux anniversaire !";

  const customHtml = custom
    ? `<div style="margin:18px 0 0;padding:12px 14px;background-color:#eff6ff;border-left:3px solid #2563eb;border-radius:8px;font-size:13px;line-height:1.5;color:#1e3a8a;">
        <p style="margin:0 0 4px;font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#1d4ed8;">Mot du BDE</p>
        <p style="margin:0;white-space:pre-line;">${escapeHtml(custom)}</p>
      </div>`
    : "";

  return `<!DOCTYPE html>
<html lang="fr" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light only" />
  <title>${escapeHtml(buildBirthdayEmailSubject(p))}</title>
  <style type="text/css">
    body, table, td, p, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; }
    @media only screen and (max-width: 560px) {
      .outer-pad { padding: 14px 8px !important; }
      .card-pad { padding-left: 20px !important; padding-right: 20px !important; }
      .hero-title { font-size: 22px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#eef2f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <div style="display:none;font-size:1px;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;mso-hide:all;">
    ${escapeHtml(preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#eef2f6;">
    <tr>
      <td align="center" class="outer-pad" style="padding:28px 14px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;width:100%;background-color:#ffffff;border:1px solid #d8e0ea;border-radius:20px;overflow:hidden;box-shadow:0 8px 28px rgba(15,23,42,0.06);">
          <tr>
            <td class="card-pad" style="background-color:#1c2533;padding:24px 28px 22px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <img src="${logoUrl}" alt="BDE Stanislas Cannes" width="44" height="44" style="display:block;width:44px;height:44px;border-radius:10px;" />
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:5px 11px;border-radius:999px;background-color:#fef3c7;color:#92400e;font-size:11px;font-weight:700;letter-spacing:0.06em;">
                      ANNIVERSAIRE
                    </span>
                  </td>
                </tr>
              </table>
              <h1 class="hero-title" style="margin:18px 0 6px;font-size:25px;line-height:1.2;font-weight:800;color:#ffffff;letter-spacing:-0.01em;">
                ${heading}
              </h1>
              <p style="margin:0;font-size:13px;color:#cbd5e1;">
                ${escapeHtml(fullName)}${cls ? ` · ${escapeHtml(cls)}` : ""}
              </p>
            </td>
          </tr>

          <tr>
            <td class="card-pad" style="padding:26px 28px 22px;">
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">
                Toute l'équipe du <strong style="color:#0f172a;">BDE Stanislas Cannes</strong> te souhaite une excellente journée et une très belle année à venir !
              </p>
              <p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">
                Profite bien de ta journée, et à très vite sur le campus ou lors de nos prochains événements.
              </p>
              ${customHtml}
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;">
                <tr>
                  <td align="center" bgcolor="#1c2533" style="border-radius:12px;background-color:#1c2533;">
                    <a href="${publicOrigin}" target="_blank" style="display:inline-block;padding:11px 22px;font-size:13px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">
                      Voir les prochains événements
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td class="card-pad" style="padding:16px 28px 22px;border-top:1px solid #e2e8f0;background-color:#f8fafc;">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">
                BDE Stanislas Cannes · <a href="${publicOrigin}" target="_blank" style="color:#475569;text-decoration:underline;">bdestancannes.com</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
