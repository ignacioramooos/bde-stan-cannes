import { describe, expect, it } from "vitest";
import {
  buildBirthdayEmailHtml,
  buildBirthdayEmailSubject,
  buildBirthdayEmailText,
  isBirthdayToday,
  isCannesNoon,
} from "@/lib/birthday-email-template";

describe("birthday email & matching", () => {
  it("sends automatically at 12h (noon) in Cannes, winter and summer, never at midnight", () => {
    expect(isCannesNoon(new Date("2026-12-17T11:00:00Z"))).toBe(true);
    expect(isCannesNoon(new Date("2026-12-17T11:30:00Z"))).toBe(true);
    expect(isCannesNoon(new Date("2026-12-17T10:00:00Z"))).toBe(false);
    expect(isCannesNoon(new Date("2026-07-01T10:00:00Z"))).toBe(true);
    expect(isCannesNoon(new Date("2026-07-01T11:00:00Z"))).toBe(false);
    expect(isCannesNoon(new Date("2026-12-16T23:00:00Z"))).toBe(false);
  });

  it("matches month and day in Cannes/Paris timezone", () => {
    const ref = new Date("2026-12-16T10:00:00+01:00");
    expect(isBirthdayToday("2006-12-16", ref)).toBe(true);
    expect(isBirthdayToday("2006-12-17", ref)).toBe(false);
    expect(isBirthdayToday(null, ref)).toBe(false);
    expect(isBirthdayToday("", ref)).toBe(false);
  });

  it("personalizes subject, text, and HTML with escaping", () => {
    const payload = {
      first_name: "Camille",
      last_name: "Dupont",
      class_track: "L3",
      custom_message: "Passe au local <BDE> & profite !",
    };
    expect(buildBirthdayEmailSubject(payload)).toBe(
      "Joyeux anniversaire Camille ! — BDE Stanislas Cannes",
    );
    const html = buildBirthdayEmailHtml(payload, "https://bdestancannes.com");
    expect(html).toContain("Joyeux anniversaire, Camille !");
    expect(html).toContain("Camille Dupont · L3");
    expect(html).toContain("Passe au local &lt;BDE&gt; &amp; profite !");

    const text = buildBirthdayEmailText(payload, "https://bdestancannes.com");
    expect(text).toContain("Bonjour Camille,");
    expect(text).toContain("Passe au local <BDE> & profite !");
  });
});
