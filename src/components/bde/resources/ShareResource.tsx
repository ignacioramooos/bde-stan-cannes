import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth";
import { subjects, tracks } from "@/lib/bde-modules-mock";
import { RESOURCE_FORM_ID, proposal } from "@/lib/resource-proposal";
import { supabase } from "@/lib/supabase";

export function ShareResource() {
  const { session, access } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!session)
    return (
      <Button asChild>
        <Link to="/connexion" search={{ redirect: "/ressources" }}>
          Se connecter pour partager
        </Link>
      </Button>
    );
  if (access !== "approved") return <p>Un compte validé est nécessaire pour partager.</p>;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus />
          Proposer une fiche
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Proposer une fiche</DialogTitle>
          <DialogDescription>
            Envoie un lien en lecture seule. Après vérification par le BDE, il pourra être publié
            ici. Retire les données personnelles du document.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4 text-sm font-semibold"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const answers = proposal(Object.fromEntries(new FormData(e.currentTarget)));
            if (!answers)
              return void toast.error("Vérifie le titre, le lien HTTPS et les deux catégories.");
            setBusy(true);
            const { error } = await supabase
              .from("form_submissions")
              .insert({ form_id: RESOURCE_FORM_ID, user_id: session.user.id, answers });
            setBusy(false);
            if (error)
              return void toast.error("Envoi impossible. Ton lien reste dans le formulaire.");
            void qc.invalidateQueries({ queryKey: ["admin_form_submissions"] });
            setOpen(false);
            toast.success("Fiche envoyée au BDE pour vérification.");
          }}
        >
          <label>
            Titre
            <Input name="title" required maxLength={100} className="mt-2" />
          </label>
          <label>
            Lien du document
            <Input
              name="url"
              type="url"
              required
              maxLength={2048}
              placeholder="https://…"
              className="mt-2"
            />
          </label>
          {(
            [
              ["track", "Filière", tracks],
              ["subject", "Matière", subjects],
            ] as const
          ).map(([name, label, options]) => (
            <label key={name}>
              {label}
              <select
                name={name}
                required
                defaultValue=""
                className="mt-2 w-full bg-background border h-11 px-3 rounded-lg"
              >
                <option value="" disabled>
                  Choisir…
                </option>
                {options.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
          ))}
          <Button disabled={busy}>{busy ? "Envoi…" : "Envoyer au BDE"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
