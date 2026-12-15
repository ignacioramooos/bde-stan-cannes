import type { PublicTicket } from "@/lib/ticketing";
import { WalletButtons } from "@/components/bde/WalletButtons";
import { createFileRoute, Link } from "@tanstack/react-router";
import { classLabel } from "@/lib/afterclass-flow";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { CalendarDays, CheckCircle2, Download, MapPin, Maximize2, ShieldCheck } from "lucide-react";
import { ModuleShell } from "@/components/bde/ModuleShell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { afterclassEndsAt } from "@/lib/afterclass";
import { BDE3_TOKEN_RE } from "@/lib/qr-png";
import { supabase } from "@/lib/supabase";
import { formatEventDate, formatPrice } from "@/lib/ticketing";

export const Route = createFileRoute("/billet/$token")({
  staticData: { sitemap: false },
  ssr: false,
  head: () => ({
    meta: [{ title: "Mon billet · BDE Stan Cannes" }, { name: "robots", content: "noindex" }],
  }),
  component: PublicTicketPage,
});

const db = supabase;
const PUBLIC_TICKET_CACHE_PREFIX = "bde_pub_ticket_v1:";

function readCachedTicket(token: string): PublicTicket | null {
  try {
    const raw = localStorage.getItem(PUBLIC_TICKET_CACHE_PREFIX + token);
    return raw ? (JSON.parse(raw) as PublicTicket) : null;
  } catch {
    return null;
  }
}

function writeCachedTicket(token: string, ticket: PublicTicket): void {
  try {
    localStorage.setItem(PUBLIC_TICKET_CACHE_PREFIX + token, JSON.stringify(ticket));
  } catch {
    // Ignore storage quota errors
  }
}

function PublicTicketPage() {
  const { token } = Route.useParams();
  const cleanToken = token.trim();
  const isSyntacticallyValid = BDE3_TOKEN_RE.test(cleanToken);
  const [qrSrc, setQrSrc] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  // Render the QR immediately from the signed token so weak cellular reception at the door never blocks entry.
  useEffect(() => {
    if (!isSyntacticallyValid) {
      setQrSrc(null);
      return;
    }
    let alive = true;
    QRCode.toDataURL(cleanToken, {
      margin: 3,
      width: 520,
      errorCorrectionLevel: "H",
      color: { dark: "#000000", light: "#ffffff" },
    })
      .then((url) => {
        if (alive) setQrSrc(url);
      })
      .catch(() => {
        if (alive) setQrSrc(`/api/qr?t=${encodeURIComponent(cleanToken)}&v=2`);
      });
    return () => {
      alive = false;
    };
  }, [cleanToken, isSyntacticallyValid]);

  const {
    data: ticket,
    isLoading,
    isError,
    refetch,
  } = useQuery<PublicTicket | null>({
    queryKey: ["public_ticket", cleanToken],
    enabled: isSyntacticallyValid,
    initialData: () => (isSyntacticallyValid ? (readCachedTicket(cleanToken) ?? undefined) : null),
    queryFn: async () => {
      const { data, error } = await db.rpc("public_ticket_by_token", { _token: cleanToken });
      if (error) throw error;
      const resolved = (data as PublicTicket | null) ?? null;
      if (resolved) writeCachedTicket(cleanToken, resolved);
      return resolved;
    },
    refetchInterval: 10_000,
    retry: 2,
  });

  function downloadQr() {
    if (!qrSrc) return;
    const slug = (ticket?.event_title ?? "bde-stan")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const a = document.createElement("a");
    a.href = qrSrc;
    a.download = `billet-${slug || "bde-stan"}.png`;
    a.click();
  }

  const holderLabel = [ticket?.holder_name, classLabel(ticket?.class_track)]
    .filter(Boolean)
    .join(" · ");
  const definitelyInvalid = !isSyntacticallyValid || (!isLoading && !isError && ticket === null);

  return (
    <ModuleShell
      title="Mon billet"
      intro="Présente ce QR code à l'entrée (luminosité au maximum). Aucune connexion requise."
      aside={
        <Button asChild variant="outline" className="press rounded-full bg-card">
          <Link to="/evenements">Voir les soirées</Link>
        </Button>
      }
    >
      {isError && (
        <p role="alert" className="text-center text-sm">
          Vérification indisponible.{" "}
          <button className="underline" onClick={() => void refetch()}>
            Réessayer
          </button>
        </p>
      )}
      {definitelyInvalid ? (
        <div className="mx-auto max-w-lg rounded-2xl border border-border/80 bg-card p-6 text-center text-sm text-muted-foreground">
          <p className="font-medium text-foreground">Billet introuvable</p>
          <p className="mt-1">
            Ce lien de billet est invalide ou la réservation a été annulée. Connecte-toi sur{" "}
            <Link to="/billets" className="font-medium text-primary underline">
              Mes billets
            </Link>{" "}
            pour vérifier ta place.
          </p>
        </div>
      ) : (
        <article className="mx-auto max-w-lg overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
          <div className="bg-foreground text-background px-6 py-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-background/80">BDE Stanislas Cannes · Billet officiel</p>
                <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight">
                  {ticket?.event_title ?? "Billet d'entrée BDE"}
                </h2>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  ticket?.status === "used"
                    ? "bg-white/15 text-background/80"
                    : "bg-background text-foreground"
                }`}
              >
                {ticket?.status === "used"
                  ? "Déjà scanné"
                  : ticket?.status === "paid"
                    ? "Payé"
                    : "À vérifier"}
              </span>
            </div>

            {ticket ? (
              <div className="mt-4 space-y-1.5 text-xs text-background/80">
                <p className="flex items-center gap-1.5">
                  <CalendarDays className="size-3.5 shrink-0 text-background/70" />
                  <span>
                    {formatEventDate(
                      ticket.event_starts_at,
                      afterclassEndsAt({
                        title: ticket.event_title,
                        starts_at: ticket.event_starts_at,
                      }),
                    )}
                  </span>
                </p>
                {ticket.event_location ? (
                  <p className="flex items-center gap-1.5">
                    <MapPin className="size-3.5 shrink-0 text-background/70" />
                    <span>{ticket.event_location}</span>
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          {ticket ? (
            <div className="grid grid-cols-2 gap-3 border-b border-dashed border-border bg-muted/30 px-6 py-3.5 text-xs">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Participant
                </p>
                <p className="mt-0.5 font-semibold text-foreground">
                  {holderLabel || "Élève Stanislas"}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Tarif
                </p>
                <p className="mt-0.5 font-medium text-foreground">
                  {ticket.tier_name} ·{" "}
                  <span className="font-mono-meta tabular-nums">
                    {formatPrice(ticket.price_cents)}
                  </span>
                </p>
              </div>
            </div>
          ) : null}

          <div className="p-6">
            {ticket?.status === "used" ? (
              <div className="flex items-center gap-2.5 rounded-xl bg-emerald-500/10 p-4 text-xs text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                <span>
                  Entrée validée
                  {ticket.used_at
                    ? ` le ${new Date(ticket.used_at).toLocaleString("fr-FR", {
                        day: "numeric",
                        month: "long",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}`
                    : ""}
                  . Bonne soirée !
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4">
                <button
                  type="button"
                  onClick={() => qrSrc && setFullscreen(true)}
                  className="rounded-2xl border-2 border-slate-200 bg-white p-3.5 shadow-xs transition-transform active:scale-[0.99]"
                  aria-label="Agrandir le QR code en plein écran"
                >
                  {qrSrc ? (
                    <img
                      src={qrSrc}
                      alt="QR code du billet"
                      className="aspect-square h-auto w-full max-w-60 [image-rendering:pixelated]"
                    />
                  ) : (
                    <div className="size-60 animate-pulse rounded-xl bg-slate-100" />
                  )}
                </button>

                <div className="flex w-full max-w-[268px] flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1 font-mono-meta">
                    <ShieldCheck className="size-3.5 text-emerald-600" />
                    Billet nominatif · #
                    {(ticket?.ticket_id ?? cleanToken.slice(5, 13)).slice(0, 8).toUpperCase()}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFullscreen(true)}
                    disabled={!qrSrc}
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline disabled:opacity-40"
                  >
                    <Maximize2 className="size-3" /> Plein écran
                  </button>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full max-w-[268px] rounded-full"
                  disabled={!qrSrc}
                  onClick={downloadQr}
                >
                  <Download className="mr-1.5 size-4" />
                  Enregistrer le QR en image
                </Button>
              </div>
            )}
          </div>
          {ticket ? (
            <div className="flex justify-center px-6 pb-6">
              <WalletButtons token={cleanToken} />
            </div>
          ) : null}
        </article>
      )}

      <Dialog open={fullscreen} onOpenChange={setFullscreen}>
        <DialogContent aria-describedby={undefined} className="max-w-sm bg-white text-slate-950">
          <DialogHeader>
            <DialogTitle className="text-center text-base font-semibold text-slate-950">
              {ticket?.event_title ?? "Mon billet BDE"}
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center py-3">
            {qrSrc ? (
              <img
                src={qrSrc}
                alt="QR code plein écran"
                className="aspect-square h-auto w-full max-w-72 [image-rendering:pixelated]"
              />
            ) : null}
            {holderLabel ? (
              <p className="mt-3 text-center text-sm font-semibold text-slate-900">{holderLabel}</p>
            ) : null}
            {ticket?.tier_name ? (
              <p className="text-center text-xs text-slate-600">{ticket.tier_name}</p>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </ModuleShell>
  );
}
