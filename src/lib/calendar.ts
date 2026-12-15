import { eventPath, type AgendaItem } from "./programme";

function utc(date: Date) {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function escape(value: string) {
  return value.replace(/[\\,;]/g, "\\$&").replace(/\r\n?|\n/g, "\\n");
}

// RFC 5545 limits each physical line to 75 octets. Never split an accented letter.
function fold(line: string) {
  const enc = new TextEncoder();
  let bytes = 0,
    result = "";
  for (const char of line) {
    const width = enc.encode(char).length;
    if (bytes + width > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += char;
    bytes += width;
  }
  return result;
}

export function calendarFile(items: AgendaItem[], origin: string, now = new Date()) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BDE Stanislas Cannes//Agenda//FR",
    "CALSCALE:GREGORIAN",
    ...items.flatMap((item) => [
      "BEGIN:VEVENT",
      "UID:" + encodeURIComponent(item.planId ?? item.id) + "@bdestancannes.com",
      "DTSTAMP:" + utc(now),
      item.tentative
        ? "DTSTART;VALUE=DATE:" + item.start.replaceAll("-", "")
        : "DTSTART:" + utc(new Date(item.start)),
      ...(item.end ? ["DTEND:" + utc(new Date(item.end))] : []),
      "SUMMARY:" + escape(item.title + (item.tentative ? " (à confirmer)" : "")),
      ...(item.location ? ["LOCATION:" + escape(item.location)] : []),
      ...(item.description ? ["DESCRIPTION:" + escape(item.description)] : []),
      "URL:" + new URL(eventPath(item), origin).href,
      ...(item.tentative ? ["STATUS:TENTATIVE", "TRANSP:TRANSPARENT"] : []),
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}

export function downloadCalendar(items: AgendaItem[]) {
  const file = new Blob([calendarFile(items, window.location.origin)], {
    type: "text/calendar;charset=utf-8",
  });
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = "bde-stan-cannes.ics";
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
