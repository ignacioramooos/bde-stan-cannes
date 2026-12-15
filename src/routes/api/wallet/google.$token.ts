import { createFileRoute } from "@tanstack/react-router";
import { buildGoogleSaveUrl, loadWalletTicket, walletAvailability } from "@/lib/wallet.server";

export const Route = createFileRoute("/api/wallet/google/$token")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        if (!walletAvailability().google)
          return new Response("Google Wallet non configuré", { status: 503 });
        const t = await loadWalletTicket(params.token.trim());
        if (!t) return new Response("Billet introuvable", { status: 404 });
        try {
          return Response.redirect(buildGoogleSaveUrl(t, new URL(request.url).origin), 302);
        } catch (e) {
          console.error("google wallet failed", e);
          return new Response("Impossible de créer la carte Wallet", { status: 500 });
        }
      },
    },
  },
});
