import { afterclassEndsAt } from "@/lib/afterclass";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Lock, Mail } from "lucide-react";
import { toast } from "sonner";
import { ModuleShell } from "@/components/bde/ModuleShell";
import { RosterSelfMatch } from "@/components/bde/RosterSelfMatch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AFTERCLASS_BAL_MASQUE_EVENT_ID, AFTERCLASS_BAL_MASQUE_META } from "@/lib/afterclass";
import {
  classLabel,
  CLASS_OPTIONS,
  pickTier,
  splitGoogleName,
  toClassOption,
} from "@/lib/afterclass-flow";
import { useAuth } from "@/lib/auth";
import { confirmTicketPayment } from "@/lib/helloasso.functions";
import { PreCheckoutDialog, type PreCheckoutTarget } from "./PreCheckoutDialog";
import { refreshRosterIfStale, reverifyStudentWithSheet } from "@/lib/roster-sheet.functions";
import { ensureMyTicketConfirmationEmail, resendMyTicketEmail } from "@/lib/ticket-email.functions";
import { verifyStudentInRoster } from "@/lib/student-roster";
import { getSupabase, signOut, supabase } from "@/lib/supabase";
import {
  formatEventDate,
  formatPrice,
  ticketError,
  type EventRow,
  type TicketRow,
  publicTier,
  type TierRow,
} from "@/lib/ticketing";

const db = supabase;
const PENDING_ONBOARD_KEY = "bde_direct_onboard_v1";
const selectCls =
  "mt-1 h-11 w-full rounded-xl border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

type PendingOnboard = { first: string; last: string; cls: string };

function savePendingOnboard(data: PendingOnboard) {
  try {
    localStorage.setItem(PENDING_ONBOARD_KEY, JSON.stringify(data));
  } catch {
    /* private browsing */
  }
}

function loadPendingOnboard(): PendingOnboard | null {
  try {
    const raw = localStorage.getItem(PENDING_ONBOARD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingOnboard>;
    if (parsed.first && parsed.last && parsed.cls) {
      return { first: parsed.first, last: parsed.last, cls: parsed.cls };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function clearPendingOnboard() {
  try {
    localStorage.removeItem(PENDING_ONBOARD_KEY);
  } catch {
    /* ignore */
  }
}

async function applyStudentIdentity(
  userId: string,
  accessToken: string | undefined,
  first: string,
  last: string,
  cls: string,
): Promise<boolean> {
  const cleanFirst = first.trim();
  const cleanLast = last.trim();
  const cleanCls = toClassOption(cls) || cls.trim();
  if (!cleanFirst || !cleanLast || !cleanCls) return false;

  const { error } = await db
    .from("profiles")
    .update({
      first_name: cleanFirst,
      last_name: cleanLast,
      class_track: cleanCls,
      onboarded: true,
    })
    .eq("id", userId);
  if (error) return false;

  try {
    const { data: claim } = await db.rpc("claim_student_roster_status", {
      _first_name: cleanFirst,
      _last_name: cleanLast,
      _class_track: cleanCls,
    });
    if (!claim?.matched && accessToken) {
      // Auto-sync live Google Sheet and re-verify once before falling back to manual review
      await reverifyStudentWithSheet({
        data: {
          accessToken,
          firstName: cleanFirst,
          lastName: cleanLast,
          classTrack: cleanCls,
          forceSync: true,
        },
      });
    }
  } catch {
    /* server will re-check on next refresh */
  }
  clearPendingOnboard();
  return true;
}

export function AfterclassDirectPurchase({
  routePath,
}: {
  routePath: "/bal-masque" | "/afterclass";
}) {
  const { session, profile, loading, refresh } = useAuth();
  const [editing, setEditing] = useState(false);
  const [autoFinishing, setAutoFinishing] = useState(false);
  const attemptedAutoRef = useRef<string | null>(null);
  const refreshedSheetRef = useRef<string | null>(null);

  useEffect(() => {
    if (!session || profile?.status !== "approved") return;
    if (refreshedSheetRef.current === session.user.id) return;
    refreshedSheetRef.current = session.user.id;
    void refreshRosterIfStale({ data: { accessToken: session.access_token } })
      .then((r) => {
        if (r.ok && r.updated) void refresh();
      })
      .catch(() => {});
  }, [session, profile?.status, refresh]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search);
    if (q.get("paiement") === "erreur") {
      toast.error("Paiement annulé ou refusé. Tu peux réessayer ci-dessous.");
      window.history.replaceState(null, "", routePath);
    }
  }, [routePath]);

  const {
    data: ev,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["afterclass_direct_bal_masque"],
    queryFn: async () => {
      let event: EventRow | null = null;
      const { data: pinned, error: pinnedError } = await db
        .from("events")
        .select("*")
        .eq("id", AFTERCLASS_BAL_MASQUE_EVENT_ID)
        .eq("test_only", false)
        .eq("published", true)
        .maybeSingle();
      if (pinnedError) throw pinnedError;
      if (pinned) {
        event = pinned as EventRow;
      } else {
        const since = new Date(Date.now() - 6 * 3600e3).toISOString();
        const { data: events, error: eventsError } = await db
          .from("events")
          .select("*")
          .eq("published", true)
          .eq("test_only", false)
          .ilike("title", "After-Class%")
          .gte("starts_at", since)
          .order("starts_at")
          .limit(1);
        if (eventsError) throw eventsError;
        event = (events?.[0] ?? null) as EventRow | null;
      }
      if (!event) return null;
      const { data: tiers, error: tiersError } = await db
        .from("ticket_tiers")
        .select("*")
        .eq("event_id", event.id)
        .order("position");
      if (tiersError) throw tiersError;
      return { event, tiers: (tiers ?? []).filter(publicTier) };
    },
  });

  const needsDetails =
    !!session && !!profile && (!profile.onboarded || !profile.first_name || !profile.last_name);

  // Seamless zero-turn auto-completion after email confirmation or Google sign-in
  useEffect(() => {
    if (!session || !profile || !needsDetails || editing) return;
    if (attemptedAutoRef.current === session.user.id) return;

    const stored = loadPendingOnboard();
    const meta = (session.user.user_metadata ?? {}) as Record<string, unknown>;
    const g = splitGoogleName(meta);
    const metaFirst =
      stored?.first ||
      (typeof meta["first_name"] === "string" ? meta["first_name"] : "") ||
      profile.first_name ||
      g.first;
    const metaLast =
      stored?.last ||
      (typeof meta["last_name"] === "string" ? meta["last_name"] : "") ||
      profile.last_name ||
      g.last;
    const rosterGuess = metaFirst && metaLast ? verifyStudentInRoster(metaFirst, metaLast) : null;
    const metaCls =
      stored?.cls ||
      toClassOption(typeof meta["class_track"] === "string" ? meta["class_track"] : "") ||
      toClassOption(profile.class_track) ||
      (rosterGuess?.matched ? toClassOption(rosterGuess.classTrack) : "");

    if (!metaFirst || !metaLast || !metaCls) return;

    attemptedAutoRef.current = session.user.id;
    setAutoFinishing(true);
    void (async () => {
      await applyStudentIdentity(
        session.user.id,
        session.access_token,
        metaFirst,
        metaLast,
        metaCls,
      );
      await refresh();
      setAutoFinishing(false);
    })();
  }, [session, profile, needsDetails, editing, refresh]);

  let step: "auth" | "details" | "pending" | "buy" | "wait" = "wait";
  if (!loading && !autoFinishing) {
    if (!session) step = "auth";
    else if (!profile) step = "wait";
    else if (editing || needsDetails) step = "details";
    else if (profile.status === "approved") step = "buy";
    else step = "pending";
  }

  const adherentTier = ev?.tiers.find((t) => t.eligibility === "adherent");
  const nonAdherentTier = ev?.tiers.find((t) => t.eligibility === "non_adherent");

  return (
    <ModuleShell title={ev?.event.title ?? AFTERCLASS_BAL_MASQUE_META.title}>
      <div className="mx-auto max-w-md">
        <div className="mb-6 rounded-2xl border border-border/80 bg-card p-4 shadow-2xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
              {AFTERCLASS_BAL_MASQUE_META.themeBadge}
            </span>
            <span className="font-mono-meta text-xs text-muted-foreground">
              {formatEventDate(
                ev?.event.starts_at ?? AFTERCLASS_BAL_MASQUE_META.defaultStartsAt,
                ev ? afterclassEndsAt(ev.event) : AFTERCLASS_BAL_MASQUE_META.defaultEndsAt,
              )}
            </span>
          </div>
          <p className="mt-2 text-sm font-medium text-foreground">
            {ev?.event.location ?? AFTERCLASS_BAL_MASQUE_META.defaultLocation}
          </p>
          {adherentTier || nonAdherentTier ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {adherentTier ? `Adhérent BDE : ${formatPrice(adherentTier.price_cents)}` : ""}
              {adherentTier && nonAdherentTier ? " · " : ""}
              {nonAdherentTier ? `Non-adhérent : ${formatPrice(nonAdherentTier.price_cents)}` : ""}
            </p>
          ) : null}
        </div>

        {step === "wait" || isLoading ? (
          <div className="h-56 animate-pulse rounded-2xl bg-muted" />
        ) : isError ? (
          <p role="alert">
            Billetterie indisponible.{" "}
            <button className="underline" onClick={() => void refetch()}>
              Réessayer
            </button>
          </p>
        ) : !ev ? (
          <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
            La billetterie de cette soirée n'est pas ouverte pour le moment.
          </p>
        ) : step === "auth" ? (
          <AuthStep routePath={routePath} />
        ) : step === "details" ? (
          <DetailsStep onDone={() => setEditing(false)} />
        ) : step === "pending" ? (
          <PendingStep onEdit={() => setEditing(true)} />
        ) : (
          <BuyStep event={ev.event} tiers={ev.tiers} routePath={routePath} />
        )}
      </div>
    </ModuleShell>
  );
}

function AuthStep({ routePath }: { routePath: string }) {
  const { refresh } = useAuth();
  const [mode, setMode] = useState<"up" | "in" | "reset">("up");
  const [busy, setBusy] = useState(false);
  const [confirmEmailSent, setConfirmEmailSent] = useState<string | null>(null);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [cls, setCls] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const backUrl = () => window.location.origin + routePath;

  function onNameChange(nextFirst: string, nextLast: string) {
    setFirst(nextFirst);
    setLast(nextLast);
    const m = verifyStudentInRoster(nextFirst, nextLast);
    if (m.matched && m.classTrack) {
      const mapped = toClassOption(m.classTrack);
      if (mapped && cls !== "EXT") setCls(mapped);
    }
  }

  const rosterPreview =
    mode === "up" && cls !== "EXT" && first.trim() && last.trim()
      ? verifyStudentInRoster(first, last)
      : null;

  async function google() {
    if (mode === "up" && first.trim() && last.trim() && cls) {
      savePendingOnboard({ first: first.trim(), last: last.trim(), cls });
    }
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: backUrl() },
    });
    if (error) toast.error("Connexion Google impossible, réessaie.");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const auth = getSupabase().auth;
    const cleanEmail = email.trim();

    try {
      if (mode === "reset") {
        const { error } = await auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: window.location.origin + "/reset-password",
        });
        if (error) throw error;
        toast.success("Lien de réinitialisation envoyé par e-mail.");
        setMode("in");
        return;
      }

      if (mode === "in") {
        const { error } = await auth.signInWithPassword({ email: cleanEmail, password });
        if (error) throw error;
        return;
      }

      // Mode "up" : inscription directe en une seule étape
      const cleanFirst = first.trim();
      const cleanLast = last.trim();
      savePendingOnboard({ first: cleanFirst, last: cleanLast, cls });

      const { data: upData, error: upError } = await auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: backUrl(),
          data: {
            first_name: cleanFirst,
            last_name: cleanLast,
            class_track: cls,
          },
        },
      });

      if (upError && /already|registered|exists/i.test(upError.message)) {
        const { data: inData, error: inError } = await auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (inError) {
          setMode("in");
          throw new Error("Ce compte existe déjà : entre ton mot de passe pour te connecter.");
        }
        if (inData.session) {
          await applyStudentIdentity(
            inData.session.user.id,
            inData.session.access_token,
            cleanFirst,
            cleanLast,
            cls,
          );
          await refresh();
        }
        return;
      }

      if (upError) throw upError;

      if (upData.session) {
        await applyStudentIdentity(
          upData.session.user.id,
          upData.session.access_token,
          cleanFirst,
          cleanLast,
          cls,
        );
        await refresh();
        return;
      }

      setConfirmEmailSent(cleanEmail);
    } catch (err) {
      const msg = (err as Error).message || "Connexion impossible.";
      toast.error(/invalid login/i.test(msg) ? "Email ou mot de passe incorrect." : msg);
    } finally {
      setBusy(false);
    }
  }

  if (confirmEmailSent) {
    return (
      <div className="space-y-4 rounded-2xl border border-primary/30 bg-card p-6 shadow-2xs">
        <div className="inline-flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Mail className="size-5" />
        </div>
        <h2 className="font-heading text-xl font-semibold">Confirme ton e-mail pour payer</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Un lien vient d'être envoyé à{" "}
          <strong className="text-foreground">{confirmEmailSent}</strong>. Clique dessus : tu
          reviendras automatiquement sur cette page directement au paiement de ton billet.
        </p>
        <Button
          type="button"
          variant="outline"
          className="w-full rounded-full"
          onClick={() => {
            setConfirmEmailSent(null);
            setMode("in");
          }}
        >
          J'ai confirmé mon e-mail · Me connecter
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-2xs">
      {mode !== "reset" ? (
        <>
          <div className="mb-5 grid grid-cols-2 rounded-full bg-muted p-1 text-sm font-medium">
            <button
              type="button"
              onClick={() => setMode("up")}
              className={`rounded-full py-2 transition-colors ${
                mode === "up"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Créer un compte
            </button>
            <button
              type="button"
              onClick={() => setMode("in")}
              className={`rounded-full py-2 transition-colors ${
                mode === "in"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Se connecter
            </button>
          </div>

          <Button
            type="button"
            size="lg"
            variant="outline"
            className="h-12 w-full rounded-full text-base"
            onClick={() => void google()}
          >
            Continuer avec Google
          </Button>

          <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            ou par e-mail
            <span className="h-px flex-1 bg-border" />
          </div>
        </>
      ) : (
        <h2 className="mb-4 font-heading text-xl font-semibold">Réinitialiser mon mot de passe</h2>
      )}

      <form onSubmit={submit} className="space-y-3">
        {mode === "up" ? (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <Label htmlFor="ac-fn">Prénom</Label>
                <Input
                  id="ac-fn"
                  required
                  autoComplete="given-name"
                  className="mt-1 h-11 rounded-xl text-base"
                  value={first}
                  onChange={(e) => onNameChange(e.target.value, last)}
                />
              </div>
              <div>
                <Label htmlFor="ac-ln">Nom</Label>
                <Input
                  id="ac-ln"
                  required
                  autoComplete="family-name"
                  className="mt-1 h-11 rounded-xl text-base"
                  value={last}
                  onChange={(e) => onNameChange(first, e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="ac-cls">Classe</Label>
              <select
                id="ac-cls"
                required
                className={selectCls}
                value={cls}
                onChange={(e) => setCls(e.target.value)}
              >
                <option value="" disabled>
                  Choisis ta classe
                </option>
                {CLASS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            {rosterPreview?.matched ? (
              <p className="rounded-xl border border-primary/25 bg-primary/[0.05] px-3 py-2 text-xs text-foreground">
                Élève reconnu ({classLabel(rosterPreview.classTrack)}
                {rosterPreview.adhesionStatus ? " · Tarif Adhérent BDE" : " · Tarif Non-adhérent"})
              </p>
            ) : null}
          </>
        ) : null}

        <div>
          <Label htmlFor="ac-email">Email</Label>
          <Input
            id="ac-email"
            type="email"
            autoComplete="email"
            required
            className="mt-1 h-11 rounded-xl text-base"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        {mode !== "reset" ? (
          <div>
            <Label htmlFor="ac-pw">Mot de passe</Label>
            <Input
              id="ac-pw"
              type="password"
              minLength={6}
              autoComplete={mode === "in" ? "current-password" : "new-password"}
              required
              className="mt-1 h-11 rounded-xl text-base"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
        ) : null}

        <Button
          type="submit"
          size="lg"
          className="press mt-2 h-12 w-full rounded-full text-base"
          disabled={busy || (mode === "up" && !cls)}
        >
          {busy
            ? "Chargement…"
            : mode === "up"
              ? "Continuer vers le paiement"
              : mode === "in"
                ? "Se connecter et payer"
                : "Envoyer le lien"}
        </Button>
      </form>

      {mode === "in" ? (
        <button
          type="button"
          className="mt-3 block w-full text-center text-xs text-muted-foreground hover:text-foreground"
          onClick={() => setMode("reset")}
        >
          Mot de passe oublié ?
        </button>
      ) : mode === "reset" ? (
        <button
          type="button"
          className="mt-3 block w-full text-center text-xs text-muted-foreground hover:text-foreground"
          onClick={() => setMode("in")}
        >
          Retour à la connexion
        </button>
      ) : null}
    </div>
  );
}

function DetailsStep({ onDone }: { onDone: () => void }) {
  const { session, profile, refresh } = useAuth();
  const [f, setF] = useState({ first: "", last: "", cls: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const g = splitGoogleName(session?.user.user_metadata);
    const initialFirst = profile?.first_name || g.first;
    const initialLast = profile?.last_name || g.last;
    const match =
      initialFirst && initialLast ? verifyStudentInRoster(initialFirst, initialLast) : null;
    setF({
      first: initialFirst,
      last: initialLast,
      cls:
        toClassOption(profile?.class_track) ||
        (match?.matched ? toClassOption(match.classTrack) : ""),
    });
  }, [session, profile]);

  function updateNames(nextFirst: string, nextLast: string) {
    const m = verifyStudentInRoster(nextFirst, nextLast);
    const autoCls = m.matched && m.classTrack ? toClassOption(m.classTrack) : "";
    setF((prev) => ({
      first: nextFirst,
      last: nextLast,
      cls: prev.cls === "EXT" ? "EXT" : autoCls || prev.cls,
    }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setBusy(true);
    const ok = await applyStudentIdentity(
      session.user.id,
      session.access_token,
      f.first,
      f.last,
      f.cls,
    );
    await refresh();
    setBusy(false);
    if (!ok) return void toast.error("Impossible d'enregistrer ton profil, réessaie.");
    onDone();
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-2xl border border-border/80 bg-card p-6 shadow-2xs"
    >
      <h2 className="font-heading text-xl font-semibold">Confirme ton identité élève</h2>
      <p className="text-xs text-muted-foreground">
        Pour appliquer automatiquement ton tarif (Adhérent BDE ou Non-adhérent) et éditer ton billet
        nominatif.
      </p>
      <div>
        <Label htmlFor="ac-d-fn">Prénom</Label>
        <Input
          id="ac-d-fn"
          required
          autoComplete="given-name"
          className="mt-1 h-11 rounded-xl text-base"
          value={f.first}
          onChange={(e) => updateNames(e.target.value, f.last)}
        />
      </div>
      <div>
        <Label htmlFor="ac-d-ln">Nom de famille</Label>
        <Input
          id="ac-d-ln"
          required
          autoComplete="family-name"
          className="mt-1 h-11 rounded-xl text-base"
          value={f.last}
          onChange={(e) => updateNames(f.first, e.target.value)}
        />
      </div>
      <div>
        <Label htmlFor="ac-d-cls">Classe</Label>
        <select
          id="ac-d-cls"
          required
          className={selectCls}
          value={f.cls}
          onChange={(e) => setF({ ...f, cls: e.target.value })}
        >
          <option value="" disabled>
            Choisis ta classe
          </option>
          {CLASS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <Button
        type="submit"
        size="lg"
        className="press h-12 w-full rounded-full text-base"
        disabled={busy || !f.cls}
      >
        {busy ? "Vérification…" : "Accéder au paiement"}
      </Button>
    </form>
  );
}

function PendingStep({ onEdit }: { onEdit: () => void }) {
  const { session, profile, refresh } = useAuth();
  const qc = useQueryClient();
  const [checking, setChecking] = useState(false);

  async function recheck() {
    if (!session) return void refresh();
    setChecking(true);
    try {
      const rev = await reverifyStudentWithSheet({
        data: {
          accessToken: session.access_token,
          firstName: profile?.first_name ?? undefined,
          lastName: profile?.last_name ?? undefined,
          classTrack: profile?.class_track ?? undefined,
          forceSync: true,
        },
      });
      await qc.invalidateQueries({ queryKey: ["my_roster_candidates"] });
      await refresh();
      if (rev.matched || rev.approved) {
        toast.success("Nom trouvé sur la liste ! Accès activé.");
      } else {
        toast.message(
          "Toujours absent de la liste officielle. Le BDE va valider ton compte manuellement.",
        );
      }
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="space-y-4 rounded-2xl border border-border/80 bg-card p-6 shadow-2xs">
      <h2 className="font-heading text-xl font-semibold">Confirme ton nom sur la liste</h2>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Nous n'avons pas reconnu automatiquement{" "}
        <strong className="text-foreground">
          {profile?.first_name} {profile?.last_name}
        </strong>{" "}
        sur la liste officielle Stanislas. Si ton nom apparaît ci-dessous, clique dessus pour
        accéder directement au paiement.
      </p>

      <RosterSelfMatch
        firstName={profile?.first_name}
        lastName={profile?.last_name}
        classTrack={profile?.class_track}
      />

      <div className="flex flex-col gap-2 pt-1">
        <Button variant="outline" className="h-11 w-full rounded-full" onClick={onEdit}>
          Corriger mon prénom, nom ou classe
        </Button>
        <Button
          variant="ghost"
          className="h-10 w-full rounded-full text-xs text-muted-foreground"
          disabled={checking}
          onClick={() => void recheck()}
        >
          {checking ? "Vérification avec la liste…" : "Aucun de ces noms · Vérifier à nouveau"}
        </Button>
      </div>
    </div>
  );
}

function BuyStep({
  event,
  tiers,
  routePath,
}: {
  event: EventRow;
  tiers: TierRow[];
  routePath: string;
}) {
  const { session, profile, isAdherent } = useAuth();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [sendingMail, setSendingMail] = useState(false);
  const autoSyncedRef = useRef<Set<string>>(new Set());
  const [preCheckout, setPreCheckout] = useState<PreCheckoutTarget | null>(null);

  const {
    data: ticket,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["afterclass_ticket", event.id, session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await db
        .from("tickets")
        .select("*")
        .eq("user_id", session!.user.id)
        .eq("event_id", event.id)
        .in("status", ["reserved", "paid", "used"])
        .order("created_at", { ascending: false })
        .limit(1);
      if (error) throw error;
      return (data?.[0] ?? null) as TicketRow | null;
    },
  });

  const tier =
    ticket?.status === "reserved"
      ? tiers.find((t) => t.id === ticket.tier_id)
      : pickTier(tiers, isAdherent);
  // Reconcile HelloAsso payment if the student returned directly to /bal-masque or /afterclass,
  // and ensure paid tickets receive their confirmation email.
  useEffect(() => {
    if (!session || !ticket) return;
    if (ticket.status === "reserved" && ticket.payment_ref) {
      const key = `pay:${ticket.id}:${ticket.payment_ref}`;
      if (autoSyncedRef.current.has(key)) return;
      autoSyncedRef.current.add(key);
      void confirmTicketPayment({
        data: {
          accessToken: session.access_token,
          ticketId: ticket.id,
          origin: window.location.origin,
        },
      })
        .then((r) => {
          if (r.status === "paid") {
            toast.success("Paiement confirmé ! Ton billet a été envoyé par e-mail.");
            void qc.invalidateQueries({ queryKey: ["afterclass_ticket"] });
          }
        })
        .catch(() => {});
    } else if (ticket.status === "paid" && !ticket.confirmation_sent_at) {
      const key = `mail:${ticket.id}`;
      if (autoSyncedRef.current.has(key)) return;
      autoSyncedRef.current.add(key);
      void ensureMyTicketConfirmationEmail({
        data: {
          accessToken: session.access_token,
          ticketId: ticket.id,
          origin: window.location.origin,
        },
      })
        .then((r) => {
          if (r.sent) void qc.invalidateQueries({ queryKey: ["afterclass_ticket"] });
        })
        .catch(() => {});
    }
  }, [session, ticket, qc]);

  async function pay() {
    if (!session || !tier || busy) return;
    setBusy(true);
    let id = ticket?.status === "reserved" ? ticket.id : null;
    if (!id) {
      const { data, error } = await db.rpc("reserve_ticket", {
        _tier: tier.id,
        _payment_method: "online",
      });
      qc.invalidateQueries({ queryKey: ["afterclass_ticket"] });
      if (error) {
        setBusy(false);
        return void toast.error(ticketError(error.message));
      }
      id = data as string;
    }
    setBusy(false);
    if (!id) return void toast.error("Réservation indisponible. Réessaie.");
    if (tier.price_cents === 0) return;
    setPreCheckout({
      ticketId: id,
      eventTitle: event.title,
      tierName: tier.name,
      priceCents: tier.price_cents,
      backPath: routePath,
    });
  }

  const studentLabel = [
    [profile?.first_name, profile?.last_name].filter(Boolean).join(" "),
    classLabel(profile?.class_track),
  ]
    .filter(Boolean)
    .join(" · ");

  async function resendPaidEmail() {
    if (!session || !ticket || sendingMail) return;
    setSendingMail(true);
    try {
      const r = await resendMyTicketEmail({
        data: {
          accessToken: session.access_token,
          ticketId: ticket.id,
          origin: window.location.origin,
        },
      });
      toast.success(r.email ? `Billet envoyé à ${r.email}.` : "Billet envoyé par e-mail.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Impossible d'envoyer l'e-mail.");
    } finally {
      setSendingMail(false);
    }
  }

  if (isLoading) return <div className="h-48 animate-pulse rounded-2xl bg-muted" />;

  if (isError && !ticket)
    return (
      <p role="alert">
        Vérification du billet indisponible.{" "}
        <button className="underline" onClick={() => void refetch()}>
          Réessayer
        </button>
      </p>
    );
  if (ticket && ticket.status !== "reserved") {
    return (
      <div className="space-y-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.04] p-6 shadow-2xs">
        <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="size-5 shrink-0" />
          <h2 className="font-heading text-xl font-semibold">
            {ticket.status === "used" ? "Billet déjà scanné" : "Ton billet est payé !"}
          </h2>
        </div>
        {studentLabel ? (
          <p className="text-sm text-muted-foreground">Billet nominatif · {studentLabel}</p>
        ) : null}
        <div className="flex flex-col gap-2">
          <Button asChild size="lg" className="press h-12 w-full rounded-full text-base">
            <Link to="/billets">Ouvrir mon QR code</Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="press h-10 w-full rounded-full text-xs"
            disabled={sendingMail}
            onClick={() => void resendPaidEmail()}
          >
            <Mail className="mr-1.5 size-3.5" />
            {sendingMail ? "Envoi…" : "Recevoir à nouveau mon billet par e-mail"}
          </Button>
        </div>
      </div>
    );
  }

  if (!tier) {
    return (
      <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
        La billetterie n'est pas encore ouverte.
      </p>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border border-border/80 bg-card p-6 shadow-2xs">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="truncate font-medium text-foreground">
          {studentLabel || profile?.email}
        </span>
        <button
          type="button"
          className="shrink-0 underline underline-offset-2 hover:text-foreground"
          onClick={() => void signOut()}
        >
          Changer de compte
        </button>
      </div>

      <div className="flex items-baseline justify-between rounded-2xl border border-primary/30 bg-primary/[0.04] p-5">
        <div>
          <span className="inline-block rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
            {isAdherent ? "Adhérent BDE" : "Non-adhérent"}
          </span>
          <p className="mt-1.5 text-sm font-medium text-foreground">{tier.name}</p>
        </div>
        <span className="font-heading text-4xl font-bold tabular-nums tracking-tight text-foreground">
          {formatPrice(tier.price_cents)}
        </span>
      </div>

      <Button
        size="lg"
        className="press h-14 w-full rounded-full text-lg font-semibold"
        disabled={busy}
        onClick={() => void pay()}
      >
        <Lock className="mr-2 size-4" />
        {busy
          ? "Réservation…"
          : tier.price_cents === 0
            ? "Réserver ma place"
            : `Payer mon billet · ${formatPrice(tier.price_cents)}`}
      </Button>

      <PreCheckoutDialog
        target={preCheckout}
        accessToken={session?.access_token}
        onClose={() => setPreCheckout(null)}
      />
      <p className="text-center text-xs leading-relaxed text-muted-foreground">
        Ton QR code sera disponible dans « Mes billets » et par e-mail.
      </p>
    </div>
  );
}
