import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { payForTicket } from "@/lib/pay-ticket";
import { formatPrice } from "@/lib/ticketing";

export type PreCheckoutTarget = {
  ticketId: string;
  backPath?: string;
  eventTitle: string;
  tierName: string;
  priceCents: number;
};

/** Minimalistic pre-checkout notice explaining HelloAsso's optional default contribution. */
export function PreCheckoutDialog({
  target,
  accessToken,
  onClose,
}: {
  target: PreCheckoutTarget | null;
  accessToken: string | undefined;
  onClose: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);

  async function handleContinue() {
    if (!target || !accessToken || submitting) return;
    setSubmitting(true);
    const redirected = await payForTicket(accessToken, target.ticketId, target.backPath);
    if (!redirected) setSubmitting(false);
  }

  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent className="max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            Paiement · {target ? formatPrice(target.priceCents) : ""}
          </DialogTitle>
          {target ? (
            <DialogDescription className="text-xs">
              {target.eventTitle} · {target.tierName}
            </DialogDescription>
          ) : null}
        </DialogHeader>

        <div className="rounded-xl border border-border/80 bg-muted/40 p-3.5 text-sm leading-relaxed text-muted-foreground">
          <p className="font-medium text-foreground">Don HelloAsso facultatif</p>
          <p className="mt-1 text-xs">
            HelloAsso ajoute par défaut une contribution pour sa plateforme. Tu peux cliquer sur{" "}
            <strong className="text-foreground">« Modifier »</strong> sur la page suivante pour la
            passer à <strong className="text-foreground">0 €</strong>.
          </p>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            className="rounded-full"
            disabled={submitting}
            onClick={onClose}
          >
            Plus tard
          </Button>
          <Button
            type="button"
            className="press rounded-full"
            disabled={submitting || !accessToken}
            onClick={handleContinue}
          >
            {submitting ? "Redirection…" : "Continuer vers HelloAsso"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
