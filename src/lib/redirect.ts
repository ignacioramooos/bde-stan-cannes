export function sanitizeRedirect(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.startsWith("/")) return;
  try {
    const path = decodeURIComponent(raw);
    if (
      path.includes("\\") ||
      path.includes("//") ||
      path.startsWith("/connexion") ||
      /[\r\n\t]/.test(path)
    )
      return;
    return raw;
  } catch {
    return;
  }
}
