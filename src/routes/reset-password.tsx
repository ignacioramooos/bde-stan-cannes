import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModuleShell } from "@/components/bde/ModuleShell";
import { getSupabase } from "@/lib/supabase";

export const Route = createFileRoute("/reset-password")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Nouveau mot de passe · BDE Stan Cannes" },
      { name: "description", content: "Choisis un nouveau mot de passe pour ton compte élève." },
      { property: "og:title", content: "Nouveau mot de passe · BDE Stan Cannes" },
      {
        property: "og:description",
        content: "Choisis un nouveau mot de passe pour ton compte élève.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Reset,
});

function Reset() {
  const [pw, setPw] = useState("");
  const navigate = useNavigate();
  return (
    <ModuleShell title="Nouveau mot de passe">
      <form
        className="workspace-panel max-w-md space-y-4 border border-border bg-card p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          const { error } = await getSupabase().auth.updateUser({ password: pw });
          if (error) return void toast.error(error.message);
          toast.success("Mot de passe mis à jour.");
          navigate({ to: "/connexion" });
        }}
      >
        <div>
          <Label htmlFor="np">Nouveau mot de passe</Label>
          <Input
            id="np"
            type="password"
            minLength={8}
            required
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
        </div>
        <Button type="submit">Enregistrer</Button>
      </form>
    </ModuleShell>
  );
}
