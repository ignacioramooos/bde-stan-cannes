import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";
import { isCannesNoon } from "@/lib/birthday-email-template";
import { sendScheduledBirthdayEmails } from "@/lib/birthday-email.server";

/** Called by the database scheduler (docs/sql/birthday-auto.sql). */
export const Route = createFileRoute("/api/public/birthday-cron")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["TICKET_PAYMENT_SECRET"]?.trim();
        if (!secret) return new Response("Not configured", { status: 503 });
        const given = Buffer.from(request.headers.get("x-cron-secret") ?? "");
        const expected = Buffer.from(secret);
        if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
          return new Response("Unauthorized", { status: 401 });
        }
        // The scheduler fires in UTC for both winter and summer offsets; only the noon run sends.
        if (!isCannesNoon()) return Response.json({ ok: true, skipped: true });
        const result = await sendScheduledBirthdayEmails(secret);
        return Response.json(result, { status: result.ok ? 200 : 502 });
      },
    },
  },
});
