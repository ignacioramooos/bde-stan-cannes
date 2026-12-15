import { classLabel } from "@/lib/afterclass-flow";
import { WalletButtons } from "@/components/bde/WalletButtons";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { playClick } from "@/lib/minor";
import { toast } from "sonner";
import {
  CheckCircle2,
  Download,
  Loader2,
  Mail,
  Maximize2,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import { ModuleShell } from "@/components/bde/ModuleShell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { afterclassEndsAt } from "@/lib/afterclass";
import { useAuth } from "@/lib/auth";
import {
  clearQrBundle,
  clearStaticQrToken,
  loadStaticQrToken,
  saveStaticQrToken,
} from "@/lib/qr-crypto";
import { supabase } from "@/lib/supabase";
import { PreCheckoutDialog, type PreCheckoutTarget } from "@/components/bde/PreCheckoutDialog";
import { confirmTicketPayment } from "@/lib/helloasso.functions";
import { ensureMyTicketConfirmationEmail, resendMyTicketEmail } from "@/lib/ticket-email.functions";
import {
  formatEventDate,
  formatPrice,
  TICKET_STATUS_LABEL,
  type EventRow,
  type TicketRow,
  type TierRow,
} from "@/lib/ticketing";

export const Route = createFileRoute("/billets")({
  staticData: { sitemap: false },
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/connexion", search: { redirect: "/billets" } });
  },
  head: () => ({
    meta: [
      { title: "Mes billets · BDE Stan Cannes" },
      { name: "description", content: "Tes billets QR pour les événements du BDE Stan Cannes." },
      { property: "og:title", content: "Mes billets · BDE Stan Cannes" },
      {
        property: "og:description",
        content: "Tes billets QR pour les événements du BDE Stan Cannes.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TicketsPage,
});

const db = supabase;
type Full = TicketRow & { events: EventRow; ticket_tiers: TierRow };

const STATUS_BADGE: Record<TicketRow["status"], string> = {
  paid: "bg-emerald-100 text-emerald-900",
  reserved: "bg-amber-100 text-amber-900",
  used: "bg-muted text-muted-foreground",
  cancelled: "bg-destructive/12 text-destructive",
};

function TicketsPage() {
  const { session, profile } = useAuth();
  const qc = useQueryClient();
  const {
    data = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<Full[]>({
    queryKey: ["my_tickets_full", session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await db
        .from("tickets")
        .select("*, events(*), ticket_tiers(*)")
        .eq("user_id", session!.user.id)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 5_000,
  });

  // Live "scanned" confirmation: realtime push, with the 5s poll as fallback.
  const [scannedAt, setScannedAt] = useState<string | null>(null);
  const [preCheckout, setPreCheckout] = useState<PreCheckoutTarget | null>(null);
  const [confirming, setConfirming] = useState(false);
  const prevStatus = useRef<Map<string, string>>(new Map());
  const autoCheckedTickets = useRef<Set<string>>(new Set());

  // Background safety net: reconcile reserved tickets that already opened HelloAsso,
  // and ensure paid tickets without confirmation_sent_at receive their confirmation email.
  useEffect(() => {
    if (!session || !data.length) return;
    for (const t of data) {
      if (t.status === "reserved" && t.payment_ref) {
        const key = `reconcile:${t.id}:${t.payment_ref}`;
        if (autoCheckedTickets.current.has(key)) continue;
        autoCheckedTickets.current.add(key);
        void confirmTicketPayment({
          data: {
            accessToken: session.access_token,
            ticketId: t.id,
            origin: window.location.origin,
          },
        })
          .then((r) => {
            if (r.status === "paid") {
              void qc.invalidateQueries({ queryKey: ["my_tickets_full"] });
            }
          })
          .catch(() => {});
      } else if (t.status === "paid" && !t.confirmation_sent_at) {
        const key = `mail:${t.id}`;
        if (autoCheckedTickets.current.has(key)) continue;
        autoCheckedTickets.current.add(key);
        void ensureMyTicketConfirmationEmail({
          data: {
            accessToken: session.access_token,
            ticketId: t.id,
            origin: window.location.origin,
          },
        })
          .then((r) => {
            if (r.sent) void qc.invalidateQueries({ queryKey: ["my_tickets_full"] });
          })
          .catch(() => {});
      }
    }
  }, [data, session, qc]);
  useEffect(() => {
    for (const t of data) {
      const before = prevStatus.current.get(t.id);
      if (before && before !== "used" && t.status === "used") {
        setScannedAt(t.used_at ?? new Date().toISOString());
        playClick();
        navigator.vibrate?.([60, 40, 120]);
      }
      prevStatus.current.set(t.id, t.status);
    }
  }, [data]);
  useEffect(() => {
    if (!session) return;
    const ch = db
      .channel(`my-tickets-${session.user.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "tickets",
          filter: `user_id=eq.${session.user.id}`,
        },
        () => void qc.invalidateQueries({ queryKey: ["my_tickets_full"] }),
      )
      .subscribe();
    return () => void db.removeChannel(ch);
  }, [session, qc]);

  // Retour de HelloAsso : on vérifie le paiement auprès d'eux (quelques essais, le temps que ça se confirme).
  useEffect(() => {
    if (!session) return;
    const q = new URLSearchParams(window.location.search);
    const ticket = q.get("ticket");
    if (q.get("paiement") === "erreur")
      toast.error("Paiement annulé ou refusé. Ton billet reste bloqué quelques minutes.");
    if (q.get("paiement") !== "ok" || !ticket) return;
    window.history.replaceState(null, "", "/billets");
    setConfirming(true);
    let tries = 0;
    const check = async () => {
      tries++;
      try {
        const r = await confirmTicketPayment({
          data: {
            accessToken: session.access_token,
            ticketId: ticket,
            origin: window.location.origin,
          },
        });
        if (r.status === "paid") {
          setConfirming(false);
          toast.success(
            session.user.email
              ? `Billet confirmé ! Envoyé par mail à ${session.user.email}.`
              : "Paiement confirmé, ton billet est prêt !",
          );
          qc.invalidateQueries({ queryKey: ["my_tickets_full"] });
          return;
        }
        if (r.status === "refund") {
          setConfirming(false);
          return void toast.error(
            "Paiement reçu mais place indisponible : contacte le BDE pour un remboursement.",
          );
        }
      } catch {
        /* on réessaie */
      }
      if (tries < 6) setTimeout(check, 2500);
      else {
        setConfirming(false);
        toast.message("Paiement en cours de validation, la page se mettra à jour toute seule.");
      }
    };
    void check();
  }, [session, qc]);

  async function cancel(id: string) {
    const { error } = await db.from("tickets").update({ status: "cancelled" }).eq("id", id);
    if (error) return void toast.error("Annulation impossible.");
    clearQrBundle(id);
    clearStaticQrToken(id);
    toast.success("Réservation annulée.");
    qc.invalidateQueries({ queryKey: ["my_tickets_full"] });
    qc.invalidateQueries({ queryKey: ["my_tickets"] });
    qc.invalidateQueries({ queryKey: ["events"] });
  }

  const holderLabel = [
    [profile?.first_name, profile?.last_name].filter(Boolean).join(" "),
    classLabel(profile?.class_track),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <ModuleShell
      title="Mes billets"
      aside={
        data.length ? (
          <span className="text-sm text-muted-foreground">Touche ton QR pour l’agrandir.</span>
        ) : undefined
      }
    >
      {confirming ? (
        <div className="mb-6 flex items-center gap-2.5 rounded-2xl border border-primary/30 bg-primary/[0.06] px-4 py-3 text-sm font-medium text-foreground">
          <Loader2 className="size-4 animate-spin text-primary" />
          <span>Validation du paiement HelloAsso en cours… Ton QR code va apparaître ici.</span>
        </div>
      ) : null}
      {scannedAt ? (
        <button
          type="button"
          onClick={() => setScannedAt(null)}
          className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-emerald-500 p-6 text-center text-white"
          aria-label="Fermer"
        >
          <ShieldCheck className="size-20" />
          <span className="font-display text-4xl font-bold">Billet scanné avec succès</span>
          <span className="font-mono-meta text-lg">
            {new Date(scannedAt).toLocaleTimeString("fr-FR")}
          </span>
          <span className="text-sm opacity-90">Bonne soirée !</span>
        </button>
      ) : null}
      {isLoading ? (
        <div className="grid gap-5 md:grid-cols-2">
          <div className="h-80 animate-pulse rounded-2xl bg-muted" />
        </div>
      ) : null}
      {isError && (
        <p role="alert">
          Billets indisponibles.{" "}
          <button className="underline" onClick={() => void refetch()}>
            Réessayer
          </button>
        </p>
      )}
      {session && !isError && !isLoading && !data.length ? (
        <div className="rounded-2xl border border-border/80 bg-card px-6 py-10 text-sm text-muted-foreground">
          Aucun billet pour le moment.{" "}
          <Link to="/evenements" className="font-medium text-primary hover:underline">
            Réserver une place →
          </Link>
        </div>
      ) : null}
      <div className={data.length === 1 ? "mx-auto max-w-lg" : "grid gap-6 md:grid-cols-2"}>
        {data.map((t) => (
          <article
            key={t.id}
            className="overflow-hidden rounded-2xl border border-border bg-card shadow-2xs"
          >
            <div className="bg-foreground text-background p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono-meta text-xs tabular-nums text-background/80">
                    {formatEventDate(t.events.starts_at, afterclassEndsAt(t.events))}
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-background">
                    {t.events.title}
                  </h2>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE[t.status]}`}
                >
                  {t.status === "reserved" && t.payment_method === "cash"
                    ? "Espèces en attente"
                    : t.status === "used"
                      ? "Déjà scanné"
                      : TICKET_STATUS_LABEL[t.status]}
                </span>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-background/80">
                {holderLabel ? (
                  <>
                    <span className="font-semibold text-background">{holderLabel}</span>
                    <span>·</span>
                  </>
                ) : null}
                <span className="font-medium text-background">{t.ticket_tiers.name}</span>
                <span>·</span>
                <span className="font-mono-meta tabular-nums">
                  {formatPrice(t.ticket_tiers.price_cents)}
                </span>
                {t.events.location ? (
                  <>
                    <span>·</span>
                    <span>{t.events.location}</span>
                  </>
                ) : null}
              </div>
            </div>

            <div className="relative border-t border-dashed border-border">
              <span
                className="absolute -left-2.5 -top-2.5 size-5 rounded-full border border-border/80 bg-background"
                aria-hidden="true"
              />
              <span
                className="absolute -right-2.5 -top-2.5 size-5 rounded-full border border-border/80 bg-background"
                aria-hidden="true"
              />
            </div>

            <div className="p-6">
              {t.status === "paid" ? (
                <StaticQr
                  ticketId={t.id}
                  eventTitle={t.events.title}
                  holderLabel={holderLabel}
                  tierLabel={t.ticket_tiers.name}
                  accessToken={session?.access_token}
                />
              ) : null}
              {t.status === "reserved" ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-2.5 rounded-xl bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
                    <p>
                      {t.payment_method === "cash"
                        ? `Place réservée (paiement en espèces). Règle ${formatPrice(t.ticket_tiers.price_cents)} auprès d'un membre du BDE pour activer ton QR code. Tu peux aussi payer en ligne ci-dessous.`
                        : "Place bloquée 30 minutes. Paie en ligne : ton QR apparaît ici dès que le paiement est validé."}
                    </p>
                  </div>
                  <Button
                    size="lg"
                    className="press w-full rounded-full"
                    onClick={() =>
                      setPreCheckout({
                        ticketId: t.id,
                        eventTitle: t.events.title,
                        tierName: t.ticket_tiers.name,
                        priceCents: t.ticket_tiers.price_cents,
                      })
                    }
                  >
                    {t.payment_method === "cash"
                      ? `Finalement payer en ligne (${formatPrice(t.ticket_tiers.price_cents)})`
                      : `Payer ${formatPrice(t.ticket_tiers.price_cents)}`}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="press rounded-full"
                    onClick={() => cancel(t.id)}
                  >
                    Annuler la réservation
                  </Button>
                </div>
              ) : null}
              {t.status === "used" ? (
                <div className="flex items-center gap-2.5 rounded-xl bg-muted/60 p-3.5 text-xs text-muted-foreground">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                  <span>
                    Entrée validée
                    {t.used_at ? ` le ${new Date(t.used_at).toLocaleString("fr-FR")}` : ""}.
                  </span>
                </div>
              ) : null}
            </div>
          </article>
        ))}
      </div>
      {!!data.length && (
        <div className="text-center">
          <Link to="/evenements" className="inline-flex p-3 font-bold underline underline-offset-4">
            Voir les prochaines soirées
          </Link>
        </div>
      )}
      <PreCheckoutDialog
        target={preCheckout}
        accessToken={session?.access_token}
        onClose={() => setPreCheckout(null)}
      />
    </ModuleShell>
  );
}

function StaticQr({
  ticketId,
  eventTitle,
  holderLabel,
  tierLabel,
  accessToken,
}: {
  ticketId: string;
  eventTitle: string;
  holderLabel: string;
  tierLabel: string;
  accessToken: string | undefined;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [sendingMail, setSendingMail] = useState(false);
  const [qrToken, setQrToken] = useState<string | null>(null);

  const renderTokenImage = useCallback(async (token: string) => {
    const dataUrl = await QRCode.toDataURL(token, {
      margin: 2,
      width: 480,
      errorCorrectionLevel: "M",
      color: { dark: "#000000", light: "#ffffff" },
    });
    setSrc(dataUrl);
    setQrToken(token);
  }, []);

  const loadToken = useCallback(async () => {
    const cached = loadStaticQrToken(ticketId);
    if (cached) {
      setFailed(false);
      await renderTokenImage(cached);
    }
    const { data, error } = await db.rpc("ticket_static_qr", { _ticket: ticketId });
    if (!error && typeof data === "string") {
      saveStaticQrToken(ticketId, data);
      setFailed(false);
      await renderTokenImage(data);
      return;
    }
    if (!cached) setFailed(true);
  }, [ticketId, renderTokenImage]);

  useEffect(() => {
    void loadToken();
  }, [loadToken]);

  function downloadQr() {
    if (!src) return;
    const a = document.createElement("a");
    a.href = src;
    a.download = `billet-${eventTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
    a.click();
  }

  async function resendEmail() {
    if (!accessToken || sendingMail) return;
    setSendingMail(true);
    try {
      const r = await resendMyTicketEmail({
        data: { accessToken, ticketId, origin: window.location.origin },
      });
      toast.success(r.email ? `Billet renvoyé à ${r.email}.` : "Billet renvoyé par e-mail.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Impossible d'envoyer l'e-mail.");
    } finally {
      setSendingMail(false);
    }
  }

  return (
    <>
      <div className="flex flex-col items-center gap-4">
        <button
          type="button"
          onClick={() => src && setFullscreen(true)}
          className="group relative rounded-2xl border border-border bg-white p-3.5 shadow-xs transition-transform active:scale-[0.99]"
          aria-label="Agrandir le QR code en plein écran"
        >
          {src ? (
            <img
              src={src}
              alt="QR code du billet"
              className="size-56 [image-rendering:pixelated]"
            />
          ) : (
            <div className="size-56 animate-pulse rounded-xl bg-slate-100" />
          )}
        </button>

        <WalletButtons token={qrToken} />

        <div className="w-full max-w-[260px] space-y-2.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1 font-mono-meta">
              {failed && !src ? (
                <>
                  <WifiOff className="size-3.5 text-destructive" />
                  Connexion requise
                </>
              ) : (
                <>
                  <ShieldCheck className="size-3.5 text-emerald-600" />
                  Billet nominatif
                </>
              )}
            </span>
            <button
              type="button"
              onClick={() => setFullscreen(true)}
              disabled={!src}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline disabled:opacity-40"
            >
              <Maximize2 className="size-3" /> Plein écran
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              size="sm"
              variant="outline"
              className="rounded-full text-xs"
              disabled={!src}
              onClick={downloadQr}
            >
              <Download className="mr-1 size-3.5" />
              Enregistrer
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="rounded-full text-xs"
              disabled={!accessToken || sendingMail}
              onClick={() => void resendEmail()}
            >
              <Mail className="mr-1 size-3.5" />
              {sendingMail ? "Envoi…" : "Par mail"}
            </Button>
          </div>

          {failed && !src ? (
            <Button size="sm" variant="outline" className="w-full" onClick={() => void loadToken()}>
              Réessayer le chargement
            </Button>
          ) : null}
        </div>
      </div>

      <Dialog open={fullscreen} onOpenChange={setFullscreen}>
        <DialogContent aria-describedby={undefined} className="max-w-sm bg-white text-slate-950">
          <DialogHeader>
            <DialogTitle className="text-center text-base font-semibold text-slate-950">
              {eventTitle}
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center py-3">
            {src ? (
              <img
                src={src}
                alt="QR code plein écran"
                className="aspect-square h-auto w-full max-w-72 [image-rendering:pixelated]"
              />
            ) : null}
            {holderLabel ? (
              <p className="mt-3 text-center text-sm font-semibold text-slate-900">{holderLabel}</p>
            ) : null}
            <p className="text-center text-xs text-slate-600">{tierLabel}</p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
