import { tracks, subjects } from "./bde-modules-mock";

export const RESOURCE_FORM_ID = "proposition-ressource";
export function publicLink(url: string) {
  if (
    !/^https:\/\/[^/\\\s?#]+(?:[/?#]|$)/i.test(url) ||
    /[\s\\]/.test(url) ||
    /^https:\/\/[^/?#]*@/i.test(url)
  )
    return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

// Submissions are untrusted, even when they come through the BDE form.
export function proposal(answers: Record<string, unknown> | null) {
  const title = typeof answers?.["title"] === "string" ? answers["title"].trim() : "";
  const url = typeof answers?.["url"] === "string" ? publicLink(answers["url"]) : null;
  const track = tracks.find((t) => t === answers?.["track"]);
  const subject = subjects.find((s) => s === answers?.["subject"]);
  if (!title || title.length > 100 || !url || url.length > 2048 || !track || !subject) return null;
  return { title, url, track, subject };
}
