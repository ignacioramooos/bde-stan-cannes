import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { apiBase, haToken } from "@/lib/helloasso.functions";
import { sendTicketEmailById } from "@/lib/ticket-email.functions";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const supabaseUrl = () =>
  (process.env["VITE_SUPABASE_URL"] as string | undefined) ??
  "https://pxabjrkyzmtcwbbbvmvo.supabase.co";
const anonKey = () =>
  (process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined) ??
  "sb_publishable_1QWe1HbCD4M3fiWnpEqQLw_t8B5nERq";

type HelloAssoWebhookBody = {
  eventType?: string;
  metadata?: { ticketId?: string };
  data?: {
    id?: number;
    state?: string;
    order?: { id?: number };
    payments?: { state?: string }[];
    metadata?: { ticketId?: string };
    checkoutIntentId?: number;
  };
};

type OrderDetails = {
  id?: number;
  payments?: { state?: string }[];
  metadata?: { ticketId?: string };
};

export const Route = createFileRoute("/api/helloasso-webhook")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["TICKET_PAYMENT_SECRET"];
        if (!secret) return new Response("Not configured", { status: 503 });

        let body: HelloAssoWebhookBody;
        try {
          body = (await request.json()) as HelloAssoWebhookBody;
        } catch {
          return new Response("Invalid JSON", { status: 400 });
        }

        const eventType = body.eventType ?? "";
        if (eventType !== "Order" && eventType !== "Payment") {
          return new Response("Ignored", { status: 200 });
        }

        const orderId = eventType === "Order" ? body.data?.id : body.data?.order?.id;
        if (!orderId) return new Response("No order id", { status: 200 });

        // Always verify back against HelloAsso API so webhook payloads cannot be spoofed.
        let order: OrderDetails;
        try {
          const token = await haToken();
          const res = await fetch(`${apiBase()}/v5/orders/${orderId}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!res.ok) {
            console.error(`HelloAsso webhook verify failed [${res.status}] for order ${orderId}`);
            return new Response("Verify failed", { status: 202 });
          }
          order = (await res.json()) as OrderDetails;
        } catch (e) {
          console.error("HelloAsso webhook verify error:", e);
          return new Response("Verify error", { status: 500 });
        }

        const paid = !!order.payments?.some(
          (p) => p.state === "Authorized" || p.state === "Registered",
        );
        if (!paid) return new Response("Not paid", { status: 200 });

        const sb = createClient(supabaseUrl(), anonKey(), { auth: { persistSession: false } });
        let ticketId =
          order.metadata?.ticketId ??
          body.metadata?.ticketId ??
          body.data?.metadata?.ticketId ??
          null;

        if (!ticketId && body.data?.checkoutIntentId) {
          const { data: foundId } = await sb.rpc("ticket_find_by_payment_ref", {
            _ref: String(body.data.checkoutIntentId),
            _secret: secret,
          });
          if (typeof foundId === "string") ticketId = foundId;
        }

        if (!ticketId || !UUID_RE.test(ticketId)) {
          return new Response("No ticketId", { status: 200 });
        }

        const { error } = await sb.rpc("ticket_mark_paid", {
          _ticket: ticketId,
          _ref: String(orderId),
          _secret: secret,
        });
        if (error) {
          console.error(`Webhook ticket_mark_paid ${ticketId}: ${error.message}`);
          return new Response("Mark paid error", { status: 200 });
        }

        try {
          // Brief delay lets the buyer's browser redirect (confirmTicketPayment) send first,
          // avoiding duplicate sends across edge isolates while still guaranteeing delivery if the tab was closed.
          await new Promise((resolve) => setTimeout(resolve, 3000));
          const origin = new URL(request.url).origin;
          await sendTicketEmailById(ticketId, "confirmation", { origin });
        } catch (e) {
          console.error("Webhook email error:", e);
        }

        return new Response("OK", { status: 200 });
      },
    },
  },
});
