import { sanitizeRedirect } from "@/lib/redirect";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ModuleShell } from "@/components/bde/ModuleShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth";
import { verifyStudentInRoster } from "@/lib/student-roster";
import { reverifyStudentWithSheet } from "@/lib/roster-sheet.functions";
import { supabase } from "@/lib/supabase";
import { CLASS_OPTIONS, classLabel, toClassOption } from "@/lib/afterclass-flow";

export const Route = createFileRoute("/bienvenue")({
  staticData: { sitemap: false },
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => {
    const r = sanitizeRedirect(search["redirect"]);
    return r ? { redirect: r } : {};
  },
  head: () => ({
    meta: [
      { title: "Bienvenue · BDE Stan Cannes" },
      { name: "description", content: "Complète ton profil élève pour rejoindre l'espace du BDE." },
      { property: "og:title", content: "Bienvenue · BDE Stan Cannes" },
      {
        property: "og:description",
        content: "Complète ton profil élève pour rejoindre l'espace du BDE.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Onboarding,
});

function Onboarding() {
  const { session, profile, loading, refresh, access } = useAuth();
  const { redirect: redirectTo } = Route.useSearch();
  const navigate = useNavigate();
  const [f, setF] = useState({ first_name: "", last_name: "", class_track: "MPSI", age: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && !session) void navigate({ to: "/connexion" });
    if (profile)
      setF({
        first_name: profile.first_name ?? "",
        last_name: profile.last_name ?? "",
        class_track: toClassOption(profile.class_track) || "MPSI",
        age: profile.age ? String(profile.age) : "",
      });
  }, [loading, session, profile, navigate]);

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    const next = { ...f, [k]: e.target.value };
    if (k === "first_name" || k === "last_name") {
      const m = verifyStudentInRoster(next.first_name, next.last_name);
      if (m.matched && m.classTrack) {
        if (next.class_track !== "EXT")
          next.class_track = toClassOption(m.classTrack) || next.class_track;
      }
    }
    setF(next);
  };

  const rosterPreview = verifyStudentInRoster(f.first_name, f.last_name);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setBusy(true);
    const db = supabase;

    const finalTrack = f.class_track;

    const { error } = await db
      .from("profiles")
      .update({
        first_name: f.first_name.trim(),
        last_name: f.last_name.trim(),
        class_track: finalTrack,
        age: Number(f.age),
        onboarded: true,
      })
      .eq("id", session.user.id);

    let serverMatched = false;
    let serverAdherent = false;
    let serverTrack = finalTrack;
    if (!error) {
      try {
        const { data: claim } = await db.rpc("claim_student_roster_status", {
          _first_name: f.first_name.trim(),
          _last_name: f.last_name.trim(),
          _class_track: finalTrack,
        });
        if (claim?.matched) {
          serverMatched = true;
          serverAdherent = Boolean(claim.adhesion_status);
          serverTrack = claim.class_track || finalTrack;
        } else {
          // Not in cached DB roster: auto-sync Google Sheet & re-verify once before manual wait.
          const rev = await reverifyStudentWithSheet({
            data: {
              accessToken: session.access_token,
              firstName: f.first_name.trim(),
              lastName: f.last_name.trim(),
              classTrack: finalTrack,
              forceSync: true,
            },
          });
          if (rev.matched) {
            serverMatched = true;
            serverAdherent = Boolean(rev.adhesionStatus);
            serverTrack = rev.classTrack || finalTrack;
          }
        }
      } catch {
        // Fallback: stay pending until verified
      }
    }

    setBusy(false);
    if (error) return void toast.error("Impossible d'enregistrer ton profil.");
    await refresh();
    const isApprovedNow = serverMatched || access === "approved";
    toast.success(
      serverMatched
        ? `Compte reconnu (${classLabel(serverTrack)}${serverTrack !== "EXT" && serverAdherent ? " · Adhérent BDE" : " · Non-adhérent"}) — accès activé !`
        : "Profil enregistré. Ton nom n'apparaît pas sur la liste officielle : le BDE va valider ton compte manuellement.",
    );
    void navigate({
      to: isApprovedNow ? (redirectTo ?? "/evenements") : "/en-attente",
      search: !isApprovedNow && redirectTo ? { redirect: redirectTo } : {},
    });
  }

  return (
    <ModuleShell
      title="Bienvenue"
      intro="Renseigne ton prénom et ton nom officiels : les élèves inscrits sur la liste Stanislas sont acceptés automatiquement."
    >
      <form onSubmit={submit} className="grid max-w-md grid-cols-2 gap-3">
        <div>
          <Label htmlFor="fn">Prénom</Label>
          <Input
            id="fn"
            autoComplete="given-name"
            required
            value={f.first_name}
            onChange={set("first_name")}
          />
        </div>
        <div>
          <Label htmlFor="ln">Nom</Label>
          <Input
            id="ln"
            autoComplete="family-name"
            required
            value={f.last_name}
            onChange={set("last_name")}
          />
        </div>
        <div>
          <Label htmlFor="tr">Classe</Label>
          <select
            id="tr"
            value={f.class_track}
            onChange={set("class_track")}
            className="mt-1 h-9 w-full rounded-sm border border-input bg-background px-2 text-sm"
          >
            {CLASS_OPTIONS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="age">Âge</Label>
          <Input
            id="age"
            type="number"
            min={14}
            max={40}
            required
            value={f.age}
            onChange={set("age")}
          />
        </div>
        {f.class_track !== "EXT" && rosterPreview.matched && (
          <p className="col-span-2 rounded-sm border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-foreground">
            Nom reconnu dans la liste officielle ({classLabel(rosterPreview.classTrack)}
            {rosterPreview.adhesionStatus ? " · Statut Adhérent BDE actif" : ""}) — validation
            automatique immédiate.
          </p>
        )}
        <div className="col-span-2">
          <Button type="submit" disabled={busy}>
            {busy ? "Enregistrement…" : "Continuer"}
          </Button>
        </div>
      </form>
    </ModuleShell>
  );
}
