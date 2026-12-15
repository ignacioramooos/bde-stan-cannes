import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const levels = [
  { score: 1, label: "Très difficile" },
  { score: 2, label: "Difficile" },
  { score: 3, label: "Ça va" },
  { score: 4, label: "Bien" },
  { score: 5, label: "Au top !" },
];

export function RadarModal({
  onSubmit,
}: {
  onSubmit?: (score: number) => Promise<boolean> | boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Mon radar de la semaine</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Comment se passe ta semaine ?</DialogTitle>
          <DialogDescription>Réponse anonyme, quelques secondes suffisent.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-5 gap-2">
          {levels.map((l) => (
            <button
              key={l.score}
              type="button"
              onClick={async () => {
                const ok = onSubmit ? await onSubmit(l.score) : true;
                setOpen(false);
                if (ok) toast("Merci pour ton retour, courage !");
              }}
              className="flex flex-col items-center gap-1 rounded-xl border border-border/80 bg-card/60 p-3 text-center transition-all hover:border-foreground hover:bg-muted/40 hover:shadow-2xs active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="font-display text-2xl font-semibold">{l.score}</span>
              <span className="text-[11px] leading-tight text-muted-foreground">{l.label}</span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
