import { classLabel } from "./afterclass-flow";
import { CANNES_TZ, cannesDay } from "./cannes";
import { afterclassEndsAt } from "./afterclass";

export type TicketEmailKind = "confirmation" | "reminder";

export type TicketEmailPayload = {
  ticket_id: string;
  status: string;
  qr_token: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  class_track: string | null;
  event_id: string;
  event_title: string;
  event_starts_at: string;
  event_location: string | null;
  tier_name: string;
  price_cents: number;
  invitation_message?: string | null;
  confirmation_sent_at: string | null;
  reminder_sent_at: string | null;
};

export const DEFAULT_PUBLIC_ORIGIN = "https://bdestancannes.com";

export function resolvePublicOrigin(origin?: string | null): string {
  const clean = (origin ?? "").trim().replace(/\/+$/, "");
  if (/^https:\/\/[a-z0-9.-]+$/i.test(clean)) return clean;
  return DEFAULT_PUBLIC_ORIGIN;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export { isSameCannesDay as isSameParisDay };

export function isSameCannesDay(
  isoA: string | null | undefined,
  refDate: Date = new Date(),
): boolean {
  if (!isoA) return false;
  const keyA = cannesDay(isoA);
  return Boolean(keyA) && keyA === cannesDay(refDate);
}

export function formatCannesEventDate(iso: string, endsAt?: string | null): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const raw = d.toLocaleString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: CANNES_TZ,
  });
  const base = raw.charAt(0).toUpperCase() + raw.slice(1);
  if (!endsAt) return base;
  const endDate = new Date(endsAt);
  if (Number.isNaN(endDate.getTime())) return base;
  const endTime = endDate.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: CANNES_TZ,
  });
  return `${base} – ${endTime}`;
}

export function formatEur(cents: number): string {
  if (cents <= 0) return "Gratuit";
  return (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
}

export function buildTicketEmailSubject(p: TicketEmailPayload, kind: TicketEmailKind): string {
  return kind === "reminder"
    ? `Ce soir · Ton QR code d'entrée — ${p.event_title}`
    : `Billet confirmé · ${p.event_title}`;
}

export function buildTicketAttachmentName(eventTitle: string, ticketId: string): string {
  const slug = eventTitle
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 36);
  const shortRef = ticketId.slice(0, 8).toLowerCase();
  return `billet-${slug || "bde-stan"}-${shortRef}.png`;
}

export function buildTicketEmailText(
  p: TicketEmailPayload,
  kind: TicketEmailKind,
  origin?: string,
): string {
  const publicOrigin = resolvePublicOrigin(origin);
  const ticketUrl = `${publicOrigin}/billet/${encodeURIComponent(p.qr_token)}`;
  const firstName = p.first_name?.trim() || "";
  const fullName =
    [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || "Élève Stanislas";
  const holderLine = [fullName, classLabel(p.class_track)].filter(Boolean).join(" · ");
  const dateStr = formatCannesEventDate(
    p.event_starts_at,
    afterclassEndsAt({ id: p.event_id, title: p.event_title, starts_at: p.event_starts_at }),
  );
  const priceStr = formatEur(p.price_cents);
  const refCode = p.ticket_id.slice(0, 8).toUpperCase();

  const greeting = firstName ? `Bonjour ${firstName},` : "Bonjour,";
  const intro =
    kind === "reminder"
      ? `Rappel pour ce soir : ton billet nominatif pour « ${p.event_title} » est prêt. Présente ton QR code directement à l'entrée (luminosité au maximum).`
      : `Ton inscription pour « ${p.event_title} » est confirmée. Retrouve ton QR code dans cet e-mail (et en pièce jointe hors-ligne) ou ouvre ton billet plein écran via le lien ci-dessous.`;
  const customMsg = p.invitation_message?.trim();

  return [
    `BDE STANISLAS CANNES — ${kind === "reminder" ? "RAPPEL JOUR J" : "BILLET CONFIRMÉ"}`,
    "",
    greeting,
    "",
    intro,
    ...(customMsg ? ["", `Message du BDE : « ${customMsg} »`] : []),
    "",
    `• Événement : ${p.event_title}`,
    `• Date & heure : ${dateStr}`,
    ...(p.event_location ? [`• Lieu : ${p.event_location}`] : []),
    `• Participant : ${holderLine}`,
    `• Tarif : ${p.tier_name} (${priceStr})`,
    `• Référence : #${refCode}`,
    "",
    `Ouvrir mon billet plein écran (sans connexion) :`,
    ticketUrl,
    "",
    "Le QR code est également joint en image PNG à cet e-mail pour rester accessible même sans réseau.",
    "Ce billet est nominatif et valable pour une seule entrée. Une question ? Réponds directement à cet e-mail (bde@bdestancannes.com).",
    "",
    "— Le Bureau des Élèves · Stanislas Cannes",
  ].join("\n");
}

export function buildTicketEmailHtml(
  p: TicketEmailPayload,
  kind: TicketEmailKind,
  origin?: string,
  wallet: { google?: boolean } = {},
): string {
  const publicOrigin = resolvePublicOrigin(origin);
  const ticketUrl = `${publicOrigin}/billet/${encodeURIComponent(p.qr_token)}`;
  const walletBtn = (href: string, label: string) =>
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:10px auto 0;"><tr><td align="center" bgcolor="#000000" style="border-radius:12px;background-color:#000000;"><a href="${href}" target="_blank" style="display:inline-block;padding:11px 22px;font-size:13px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">${label}</a></td></tr></table>`;
  const walletHtml = wallet.google
    ? walletBtn(
        `${publicOrigin}/api/wallet/google/${encodeURIComponent(p.qr_token)}`,
        "Ajouter à Google Wallet",
      )
    : "";
  // v=2 busts any pre-deploy image proxy cache in Brevo / mail clients
  const qrImgUrl = `${publicOrigin}/api/qr?t=${encodeURIComponent(p.qr_token)}&v=2`;
  const logoUrl = `${publicOrigin}/bde-stan-logo-inverse.png`;

  const firstName = p.first_name?.trim() || "";
  const fullName =
    [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || "Élève Stanislas";
  const dateStr = formatCannesEventDate(
    p.event_starts_at,
    afterclassEndsAt({ id: p.event_id, title: p.event_title, starts_at: p.event_starts_at }),
  );
  const priceStr = formatEur(p.price_cents);
  const refCode = p.ticket_id.slice(0, 8).toUpperCase();

  const isReminder = kind === "reminder";
  const badgeBg = isReminder ? "#fef3c7" : "#dcfce7";
  const badgeText = isReminder ? "#92400e" : "#166534";
  const badgeLabel = isReminder ? "CE SOIR · ENTRÉE QR" : "✓ BILLET CONFIRMÉ";

  const heading = isReminder
    ? `C'est ce soir : ${escapeHtml(p.event_title)}`
    : `Ton billet est prêt !`;

  const greeting = firstName ? `Bonjour ${escapeHtml(firstName)}, ` : "Bonjour, ";
  const lead = isReminder
    ? `${greeting}garde cet e-mail à portée de main pour passer le contrôle d'entrée en quelques secondes ce soir.`
    : `${greeting}ton paiement pour <strong style="color:#0f172a;">${escapeHtml(p.event_title)}</strong> est bien validé. Voici ton billet nominatif officiel.`;
  const customMsg = p.invitation_message?.trim() ?? "";
  const customMsgHtml = customMsg
    ? `<div style="margin:0 0 18px;padding:12px 14px;background-color:#eff6ff;border-left:3px solid #2563eb;border-radius:8px;font-size:13px;line-height:1.5;color:#1e3a8a;">
        <p style="margin:0 0 4px;font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#1d4ed8;">Message du BDE</p>
        <p style="margin:0;white-space:pre-line;">${escapeHtml(customMsg)}</p>
      </div>`
    : "";

  const preheader = isReminder
    ? `Ce soir : ton QR code d'entrée pour ${p.event_title} (${dateStr}${p.event_location ? ` · ${p.event_location}` : ""}).`
    : `Billet confirmé pour ${p.event_title} — ${fullName}${p.class_track ? ` (${classLabel(p.class_track)})` : ""} · QR code inclus.`;

  return `<!DOCTYPE html>
<html lang="fr" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light only" />
  <title>${escapeHtml(buildTicketEmailSubject(p, kind))}</title>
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
  <!-- Preheader -->
  <div style="display:none;font-size:1px;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;mso-hide:all;">
    ${escapeHtml(preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#eef2f6;">
    <tr>
      <td align="center" class="outer-pad" style="padding:28px 14px;">
        <!-- Main Ticket Card -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;width:100%;background-color:#ffffff;border:1px solid #d8e0ea;border-radius:20px;overflow:hidden;box-shadow:0 8px 28px rgba(15,23,42,0.06);">

          <!-- Brand Navy Header (#1c2533 matches bde-stan-logo-inverse.png background seamlessly) -->
          <tr>
            <td class="card-pad" style="background-color:#1c2533;padding:24px 28px 22px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle" width="56" style="padding-right:12px;">
                    <img src="${logoUrl}" width="48" height="48" alt="BDE Stan" style="display:block;width:48px;height:48px;border-radius:10px;background-color:#1c2533;" />
                  </td>
                  <td valign="middle">
                    <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:0.09em;text-transform:uppercase;color:#cbd5e1;">
                      BDE Stanislas Cannes
                    </p>
                    <p style="margin:2px 0 0;font-size:13px;font-weight:500;color:#94a3b8;">
                      Billetterie officielle · Réf. #${escapeHtml(refCode)}
                    </p>
                  </td>
                  <td valign="middle" align="right">
                    <span style="display:inline-block;background-color:${badgeBg};color:${badgeText};font-size:11px;font-weight:700;letter-spacing:0.04em;padding:5px 10px;border-radius:999px;white-space:nowrap;">
                      ${badgeLabel}
                    </span>
                  </td>
                </tr>
              </table>

              <h1 class="hero-title" style="margin:18px 0 0;font-size:24px;line-height:1.25;font-weight:800;letter-spacing:-0.02em;color:#ffffff;">
                ${heading}
              </h1>
            </td>
          </tr>

          <!-- Intro & Event Metadata Grid -->
          <tr>
            <td class="card-pad" style="padding:22px 28px 18px;background-color:#ffffff;">
              <p style="margin:0 0 18px;font-size:14px;line-height:1.55;color:#334155;">
                ${lead}
              </p>
              ${customMsgHtml}

              <!-- Metadata Stub -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;">
                <tr>
                  <td style="padding:14px 16px;border-bottom:1px solid #e2e8f0;">
                    <p style="margin:0;font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;">
                      Événement
                    </p>
                    <p style="margin:3px 0 0;font-size:16px;font-weight:700;line-height:1.3;color:#0f172a;">
                      ${escapeHtml(p.event_title)}
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid #e2e8f0;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="top" width="55%" style="padding-right:8px;">
                          <p style="margin:0;font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;">
                            Date &amp; heure
                          </p>
                          <p style="margin:3px 0 0;font-size:13px;font-weight:600;line-height:1.4;color:#0f172a;">
                            ${escapeHtml(dateStr)}
                          </p>
                        </td>
                        <td valign="top" width="45%">
                          <p style="margin:0;font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;">
                            Lieu
                          </p>
                          <p style="margin:3px 0 0;font-size:13px;font-weight:600;line-height:1.4;color:#0f172a;">
                            ${escapeHtml(p.event_location || "Communiqué par le BDE")}
                          </p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="top" width="55%" style="padding-right:8px;">
                          <p style="margin:0;font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;">
                            Participant
                          </p>
                          <p style="margin:3px 0 0;font-size:13px;font-weight:700;line-height:1.4;color:#0f172a;">
                            ${escapeHtml(fullName)}${p.class_track ? ` <span style="font-weight:600;color:#475569;">· ${escapeHtml(classLabel(p.class_track))}</span>` : ""}
                          </p>
                        </td>
                        <td valign="top" width="45%">
                          <p style="margin:0;font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;">
                            Tarif
                          </p>
                          <p style="margin:3px 0 0;font-size:13px;font-weight:600;line-height:1.4;color:#0f172a;">
                            ${escapeHtml(p.tier_name)} · <span style="color:#166534;font-weight:700;">${escapeHtml(priceStr)}</span>
                          </p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Perforated Divider -->
          <tr>
            <td style="padding:4px 28px;background-color:#ffffff;">
              <div style="border-top:2px dashed #cbd5e1;font-size:1px;line-height:1px;">&nbsp;</div>
            </td>
          </tr>

          <!-- QR Code Scan Section (forced white frame so Dark Mode never inverts scan zone) -->
          <tr>
            <td align="center" class="card-pad" style="padding:18px 28px 26px;background-color:#ffffff;">
              <p style="margin:0 0 12px;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#64748b;">
                Contrôle d'entrée · QR personnel
              </p>

              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;background-color:#ffffff;border:2px solid #cbd5e1;border-radius:18px;">
                <tr>
                  <td align="center" style="padding:14px;background-color:#ffffff;border-radius:16px;">
                    <a href="${ticketUrl}" target="_blank" style="text-decoration:none;display:block;">
                      <img src="${qrImgUrl}" width="224" height="224" alt="QR code d'entrée BDE — Réf. #${escapeHtml(refCode)}" style="display:block;width:224px;height:224px;background-color:#ffffff;color:#0f172a;font-size:13px;font-weight:600;text-align:center;" />
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:12px 0 0;font-size:12px;line-height:1.5;color:#475569;">
                Monte la <strong style="color:#0f172a;">luminosité au maximum</strong> devant l'entrée.<br />
                <span style="color:#64748b;">Le QR code est aussi joint en PNG pour un accès 100 % hors-ligne.</span>
              </p>

              <!-- Primary CTA Button -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:18px auto 0;">
                <tr>
                  <td align="center" bgcolor="#1c2533" style="border-radius:999px;background-color:#1c2533;">
                    <a href="${ticketUrl}" target="_blank" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px;letter-spacing:-0.01em;">
                      Ouvrir mon billet plein écran &rarr;
                    </a>
                  </td>
                </tr>
              </table>
              ${walletHtml}

              <p style="margin:12px 0 0;font-size:11px;line-height:1.5;color:#64748b;">
                Aucune connexion requise · Billet nominatif à usage unique
              </p>
            </td>
          </tr>

          <!-- Subtle Footer inside Card -->
          <tr>
            <td class="card-pad" style="padding:16px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;">
              <p style="margin:0;font-size:11px;line-height:1.55;color:#64748b;">
                Si le bouton ne s'ouvre pas, copie ce lien direct dans ton navigateur :<br />
                <a href="${ticketUrl}" style="color:#1d4ed8;text-decoration:underline;word-break:break-all;">${escapeHtml(ticketUrl)}</a>
              </p>
            </td>
          </tr>
        </table>

        <!-- Outer Footer -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;width:100%;">
          <tr>
            <td align="center" style="padding:16px 16px 4px;">
              <p style="margin:0;font-size:11px;line-height:1.6;color:#64748b;">
                <strong>BDE Stanislas Cannes</strong> · Une question ? Réponds directement à cet e-mail (<a href="mailto:bde@bdestancannes.com" style="color:#475569;text-decoration:underline;">bde@bdestancannes.com</a>).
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
