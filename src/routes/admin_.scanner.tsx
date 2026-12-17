import { isNonStanRefused, type ScanResult } from "@/lib/door";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { classLabel } from "@/lib/afterclass-flow";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  QrCode,
  RefreshCw,
  Search,
  UserCheck,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { isMinor, playClick } from "@/lib/minor";
import { SiteFooter, SiteHeader } from "@/components/bde/SiteHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizeNameToken } from "@/lib/name-matching";
import { extractQrToken, parseScannedTicketId } from "@/lib/qr-crypto";
import { supabase } from "@/lib/supabase";
import { TICKET_STATUS_LABEL, type EventRow, type TicketRow, type TierRow } from "@/lib/ticketing";

export const Route = createFileRoute("/admin_/scanner")({
  staticData: { sitemap: false },
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/connexion", search: { redirect: "/admin/scanner" } });
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: data.user.id,
      _role: "admin",
    });
    if (isAdmin !== true) throw redirect({ to: "/" });
  },
  head: () => ({
    meta: [
      { title: "Scanner de billets · BDE Stan Cannes" },
      { name: "description", content: "Contrôle des billets QR à l'entrée des événements du BDE." },
      { property: "og:title", content: "Scanner de billets · BDE Stan Cannes" },
      {
        property: "og:description",
        content: "Contrôle des billets QR à l'entrée des événements du BDE.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ScannerPage,
});

const db = supabase;

type RecentScan = ScanResult & { id: string; at: string };

type ProfileSummary = {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  class_track: string | null;
  age: number | null;
};

const VIEW: Record<ScanResult["result"], { title: string; tone: string; badge: string }> = {
  valid: {
    title: "Entrée validée",
    tone: "border-emerald-500/50 bg-emerald-500/20 text-emerald-50",
    badge: "bg-emerald-400 text-slate-950",
  },
  used: {
    title: "Déjà scanné",
    tone: "border-rose-500/50 bg-rose-500/20 text-rose-50",
    badge: "bg-rose-500 text-white",
  },
  unpaid: {
    title: "Billet non payé",
    tone: "border-rose-500/50 bg-rose-500/20 text-rose-50",
    badge: "bg-rose-500 text-white",
  },
  invalid: {
    title: "QR invalide",
    tone: "border-rose-500/50 bg-rose-500/20 text-rose-50",
    badge: "bg-rose-500 text-white",
  },
  expired: {
    title: "QR expiré",
    tone: "border-amber-500/50 bg-amber-500/20 text-amber-50",
    badge: "bg-amber-400 text-slate-950",
  },
  error: {
    title: "Erreur réseau",
    tone: "border-amber-500/50 bg-amber-500/20 text-amber-50",
    badge: "bg-amber-400 text-slate-950",
  },
};

function titleFor(r: ScanResult) {
  return isNonStanRefused(r) ? "Non-Stan · Refusé" : VIEW[r.result].title;
}

function ResultIcon({ type }: { type: ScanResult["result"] }) {
  if (type === "valid") return <CheckCircle2 className="size-8 text-emerald-400" />;
  if (type === "expired") return <RefreshCw className="size-8 text-amber-400" />;
  if (type === "error") return <AlertTriangle className="size-8 text-amber-400" />;
  return <XCircle className="size-8 text-rose-400" />;
}

function playFeedbackTone(kind: ScanResult["result"], enabled: boolean) {
  if (!enabled || typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === "valid") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(880, now + 0.08);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.25);
    } else {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.setValueAtTime(160, now + 0.12);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.31);
    }
    setTimeout(() => void ctx.close().catch(() => {}), 450);
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

function ScannerPage() {
  const qc = useQueryClient();
  const [result, setResult] = useState<ScanResult | null>(null);
  const [overlay, setOverlay] = useState<ScanResult | null>(null);
  const overlayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [history, setHistory] = useState<RecentScan[]>([]);
  const [sessionCount, setSessionCount] = useState(0);
  const [soundOn, setSoundOn] = useState(true);
  const [camError, setCamError] = useState<string | null>(null);
  const [manualQuery, setManualQuery] = useState("");
  const [checkingInId, setCheckingInId] = useState<string | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string>("all");

  const busyRef = useRef(false);
  const recentTicketScansRef = useRef<Map<string, number>>(new Map());
  const soundOnRef = useRef(soundOn);
  soundOnRef.current = soundOn;

  const { data: doorData } = useQuery({
    queryKey: ["scanner_door_list"],
    queryFn: async () => {
      const [evRes, tierRes, tkRes, profRes] = await Promise.all([
        db.from("events").select("*").order("starts_at", { ascending: false }),
        db.from("ticket_tiers").select("*"),
        db.from("tickets").select("*").neq("status", "cancelled"),
        db.from("profiles").select("id,email,first_name,last_name,class_track,age"),
      ]);
      if (evRes.error || tierRes.error || tkRes.error || profRes.error) {
        throw evRes.error ?? tierRes.error ?? tkRes.error ?? profRes.error;
      }
      const events = (evRes.data ?? []) as EventRow[];
      const tiers = new Map<string, TierRow>((tierRes.data ?? []).map((t: TierRow) => [t.id, t]));
      const profiles = new Map<string, ProfileSummary>(
        (profRes.data ?? []).map((p: ProfileSummary) => [p.id, p]),
      );
      const tickets = (tkRes.data ?? []) as TicketRow[];
      return { events, tiers, profiles, tickets };
    },
    refetchInterval: 10_000,
  });

  useEffect(() => {
    if (selectedEventId === "all" && doorData?.events.length) {
      const upcoming = doorData.events.find(
        (e) => new Date(e.starts_at).getTime() >= Date.now() - 24 * 3600 * 1000,
      );
      if (upcoming) setSelectedEventId(upcoming.id);
    }
  }, [doorData?.events, selectedEventId]);

  const recordOutcome = (r: ScanResult) => {
    setResult(r);
    setOverlay(r);
    if (overlayTimer.current) clearTimeout(overlayTimer.current);
    overlayTimer.current = setTimeout(() => setOverlay(null), isMinor(r.age) ? 4500 : 2500);
    if (soundOnRef.current) playClick();
    setHistory((prev) => [
      {
        ...r,
        id: `${Date.now()}-${Math.random()}`,
        at: new Date().toLocaleTimeString("fr-FR", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      },
      ...prev.slice(0, 7),
    ]);
    if (r.result === "valid") {
      setSessionCount((c) => c + 1);
      void qc.invalidateQueries({ queryKey: ["scanner_door_list"] });
    }
    playFeedbackTone(r.result, soundOnRef.current);
    navigator.vibrate?.(r.result === "valid" ? 70 : [90, 50, 90]);
  };
  const recordOutcomeRef = useRef(recordOutcome);
  recordOutcomeRef.current = recordOutcome;

  useEffect(() => {
    let scanner: import("html5-qrcode").Html5Qrcode | undefined;
    let stopped = false;
    (async () => {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (stopped) return;
      scanner = new Html5Qrcode("qr-reader");
      try {
        await scanner.start(
          { facingMode: "environment" },
          { fps: 12, qrbox: { width: 250, height: 250 } },
          async (raw: string) => {
            const text = extractQrToken(raw);
            if (busyRef.current) return;
            const nowMs = Date.now();
            const parsedId = parseScannedTicketId(text);

            // Prevent holding the camera over the SAME phone from triggering a false "Déjà scanné"
            if (parsedId) {
              const prevAt = recentTicketScansRef.current.get(parsedId);
              if (prevAt && nowMs - prevAt < 8000) return;
            } else {
              const prevRawAt = recentTicketScansRef.current.get(text);
              if (prevRawAt && nowMs - prevRawAt < 3000) return;
            }

            busyRef.current = true;
            const { data, error } = await db.rpc("scan_ticket", { _token: text });
            const r: ScanResult = error ? { result: "error" } : (data as ScanResult);

            const keyToSuppress = r.ticket_id ?? parsedId ?? text;
            recentTicketScansRef.current.set(keyToSuppress, Date.now());

            recordOutcomeRef.current(r);
            // Fast 600ms unlock so the next student in the 300-person queue scans immediately
            setTimeout(() => {
              busyRef.current = false;
            }, 600);
          },
          () => {},
        );
      } catch {
        setCamError("Caméra bloquée — autorise-la ou cherche par nom.");
      }
    })();
    return () => {
      stopped = true;
      if (scanner?.isScanning) void scanner.stop().catch(() => {});
    };
  }, []);

  const scopedTickets = useMemo(() => {
    if (!doorData) return [];
    return selectedEventId === "all"
      ? doorData.tickets
      : doorData.tickets.filter((t) => t.event_id === selectedEventId);
  }, [doorData, selectedEventId]);

  const stats = useMemo(() => {
    const paidOrUsed = scopedTickets.filter(
      (t) => t.status === "paid" || t.status === "used",
    ).length;
    const used = scopedTickets.filter((t) => t.status === "used").length;
    const reserved = scopedTickets.filter((t) => t.status === "reserved").length;
    return { paidOrUsed, used, reserved };
  }, [scopedTickets]);

  const { data: ageMap } = useQuery({
    queryKey: ["scanner_ages", selectedEventId],
    enabled: selectedEventId !== "all",
    queryFn: async () => {
      const { data, error } = await db.rpc("admin_event_checkins", { _event: selectedEventId });
      if (error) throw error;
      return new Map<string, number | null>(
        ((data ?? []) as { ticket_id: string; age: number | null }[]).map((r) => [
          r.ticket_id,
          r.age,
        ]),
      );
    },
  });

  const manualMatches = useMemo(() => {
    const q = normalizeNameToken(manualQuery);
    if (!doorData || q.length < 2) return [];
    return scopedTickets
      .map((tk) => {
        const p = tk.user_id ? doorData.profiles.get(tk.user_id) : undefined;
        const first = p?.first_name ?? tk.guest_first_name ?? "";
        const last = p?.last_name ?? tk.guest_last_name ?? "";
        const mail = p?.email ?? tk.guest_email ?? "";
        const tier = doorData.tiers.get(tk.tier_id);
        const full = [first, last].filter(Boolean).join(" ") || mail || "Élève";
        const normFull = normalizeNameToken(`${first}${last}${mail}`);
        const normSwap = normalizeNameToken(`${last}${first}`);
        const age = ageMap?.get(tk.id) ?? p?.age ?? tk.guest_age ?? null;
        return { tk, p, tier, full, age, hit: normFull.includes(q) || normSwap.includes(q) };
      })
      .filter((x) => x.hit)
      .slice(0, 12);
  }, [doorData, scopedTickets, manualQuery, ageMap]);

  async function manualCheckIn(ticketId: string) {
    setCheckingInId(ticketId);
    const { data, error } = await db.rpc("manual_check_in_ticket", { _ticket: ticketId });
    setCheckingInId(null);
    if (error || !data) {
      toast.error("Impossible de valider manuellement ce billet.");
      return;
    }
    const r = data as ScanResult;
    recentTicketScansRef.current.set(ticketId, Date.now());
    recordOutcome(r);
    if (r.result === "valid") {
      toast.success(`Entrée validée pour ${r.name ?? "l'élève"}.`);
      setManualQuery("");
    }
  }

  const v = result ? VIEW[result.result] : null;

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-50">
      <SiteHeader />

      <main className="flex-1">
        <div className="border-b border-white/10 bg-slate-900/80">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <Link
                to="/admin"
                search={{ tab: "billetterie" }}
                className="press inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                <ArrowLeft className="size-3.5" /> Billetterie
              </Link>
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                <QrCode className="size-4 text-sky-400" /> Contrôle Entrée
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {doorData?.events.length ? (
                <select
                  aria-label="Filtrer par événement"
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="h-8 rounded-full border border-white/15 bg-slate-950 px-3 text-xs text-slate-200"
                >
                  <option value="all">Tous les événements</option>
                  {doorData.events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
              ) : null}

              <span className="font-mono-meta rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold tabular-nums text-emerald-300">
                Entrés : {stats.used} / {stats.paidOrUsed} payés
              </span>

              <button
                type="button"
                onClick={() => setSoundOn((s) => !s)}
                className="inline-flex size-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                aria-label={soundOn ? "Couper le son du scanner" : "Activer le son du scanner"}
                title={soundOn ? "Son activé" : "Son coupé"}
              >
                {soundOn ? (
                  <Volume2 className="size-4" />
                ) : (
                  <VolumeX className="size-4 text-slate-400" />
                )}
              </button>
            </div>
          </div>
        </div>

        <div className="mx-auto grid max-w-5xl gap-5 px-4 py-5 md:grid-cols-12">
          <div className="space-y-4 md:col-span-6">
            <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-slate-900">
              <div id="qr-reader" className="min-h-[280px] w-full" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="size-52 rounded-2xl border-2 border-white/25" />
              </div>
              {overlay
                ? (() => {
                    const minor = isMinor(overlay.age);
                    const ok = overlay.result === "valid";
                    const tone = ok
                      ? minor
                        ? "bg-yellow-400/95 text-slate-950"
                        : "bg-emerald-500/95 text-white"
                      : overlay.result === "expired" || overlay.result === "error"
                        ? "bg-amber-500/95 text-slate-950"
                        : "bg-rose-600/95 text-white";
                    return (
                      <button
                        type="button"
                        onClick={() => setOverlay(null)}
                        aria-label="Fermer le résultat"
                        className={`absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 p-5 text-center ${tone}`}
                      >
                        {minor ? (
                          <span className="rounded-md bg-slate-950 px-3 py-1 font-mono-meta text-sm font-bold uppercase tracking-wider text-yellow-300">
                            Mineur · {overlay.age} ans
                          </span>
                        ) : null}
                        <span className="font-display text-3xl font-bold tracking-tight">
                          {titleFor(overlay)}
                        </span>
                        {overlay.name ? (
                          <span
                            className={`text-2xl font-bold ${minor ? "rounded bg-yellow-200 px-2" : ""}`}
                          >
                            {overlay.name}
                          </span>
                        ) : null}
                        <span className="text-sm font-medium opacity-90">
                          {[
                            classLabel(overlay.class_track),
                            overlay.age != null ? `${overlay.age} ans` : null,
                            overlay.tier,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        {overlay.result === "used" && overlay.used_at ? (
                          <span className="font-mono-meta text-xs">
                            Déjà entré à {new Date(overlay.used_at).toLocaleTimeString("fr-FR")}
                          </span>
                        ) : null}
                      </button>
                    );
                  })()
                : null}
            </div>

            {camError ? (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
                {camError}
              </p>
            ) : null}

            <p className="text-xs text-slate-400">
              {sessionCount} scan(s) validé(s) sur cet appareil · Anti-double-scan actif (8s sur le
              même billet, instantané pour l'élève suivant).
            </p>
          </div>

          <div className="space-y-4 md:col-span-6" aria-live="assertive">
            {v && result ? (
              <div className={`rounded-2xl border p-6 transition-colors ${v.tone}`}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <ResultIcon type={result.result} />
                    <p className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                      {titleFor(result)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono-meta text-[11px] font-bold uppercase ${v.badge}`}
                  >
                    {isNonStanRefused(result) ? "non-stan" : result.result}
                  </span>
                </div>
                {result.name ? (
                  <p
                    className={`mt-4 text-2xl font-bold ${isMinor(result.age) ? "text-yellow-300" : "text-white"}`}
                  >
                    {result.name}
                    {isMinor(result.age) ? ` · MINEUR (${result.age} ans)` : ""}
                  </p>
                ) : null}
                {[result.class_track, result.tier, result.event].filter(Boolean).length ? (
                  <p className="mt-1 text-sm font-medium text-white/85">
                    {[classLabel(result.class_track), result.tier, result.event]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                ) : null}
                {result.result === "used" && result.used_at ? (
                  <p className="mt-2 font-mono-meta text-xs text-rose-200">
                    Déjà entré à {new Date(result.used_at).toLocaleTimeString("fr-FR")}
                  </p>
                ) : null}
                {result.result === "expired" ? (
                  <p className="mt-2 text-xs text-amber-200">Ancien QR — ouvrir « Mes billets ».</p>
                ) : null}
              </div>
            ) : (
              <div className="flex min-h-[160px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-white/[0.03] px-6 py-8 text-center">
                <QrCode className="size-8 text-slate-500" />
                <p className="mt-3 text-sm text-slate-300">Vise le QR du billet avec la caméra</p>
              </div>
            )}

            {/* Secours : Recherche et validation manuelle par nom (batterie vide / écran fissuré) */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Secours entrée · Recherche par nom
                </p>
                {stats.reserved > 0 ? (
                  <span className="text-[11px] text-amber-300">{stats.reserved} non payé(s)</span>
                ) : null}
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={manualQuery}
                  onChange={(e) => setManualQuery(e.target.value)}
                  placeholder="Nom ou prénom"
                  className="border-white/15 bg-slate-900 pl-9 text-sm text-white placeholder:text-slate-500"
                />
              </div>

              {manualQuery.trim().length >= 2 ? (
                <ul className="mt-3 max-h-60 divide-y divide-white/10 overflow-y-auto">
                  {manualMatches.length === 0 ? (
                    <li className="py-3 text-xs text-slate-400">
                      Aucun billet trouvé pour « {manualQuery} ».
                    </li>
                  ) : (
                    manualMatches.map(({ tk, p, tier, full, age }) => (
                      <li
                        key={tk.id}
                        className="flex items-center justify-between gap-3 py-2.5 text-xs"
                      >
                        <div>
                          <p
                            className={`font-semibold ${isMinor(age) ? "text-yellow-300" : "text-white"}`}
                          >
                            {full}
                            {isMinor(age) ? (
                              <span className="ml-1.5 rounded bg-yellow-400 px-1.5 text-[10px] font-bold text-slate-950">
                                MINEUR {age}
                              </span>
                            ) : age != null ? (
                              <span className="text-slate-400"> · {age} ans</span>
                            ) : null}{" "}
                            {p?.class_track ? (
                              <span className="text-slate-400">· {classLabel(p.class_track)}</span>
                            ) : null}
                          </p>
                          <p className="text-slate-400">
                            {tier?.name ?? "Billet"} · {TICKET_STATUS_LABEL[tk.status]}
                            {tk.status === "used" && tk.used_at
                              ? ` (${new Date(tk.used_at).toLocaleTimeString("fr-FR")})`
                              : ""}
                          </p>
                        </div>
                        {tk.status === "paid" ? (
                          <Button
                            size="sm"
                            disabled={checkingInId === tk.id}
                            onClick={() => void manualCheckIn(tk.id)}
                            className="shrink-0 bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                          >
                            <UserCheck className="mr-1 size-3.5" />
                            Valider l'entrée
                          </Button>
                        ) : (
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                              tk.status === "used"
                                ? "bg-white/10 text-slate-300"
                                : "bg-rose-500/20 text-rose-300"
                            }`}
                          >
                            {tk.status === "used" ? "Déjà entré" : "Non payé"}
                          </span>
                        )}
                      </li>
                    ))
                  )}
                </ul>
              ) : null}
            </div>

            {history.length ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <p className="workspace-kicker mb-2.5 text-slate-400">Derniers passages</p>
                <ul className="divide-y divide-white/10">
                  {history.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-slate-200">
                        {item.name || titleFor(item)}
                        {item.class_track ? ` · ${classLabel(item.class_track)}` : ""}
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            item.result === "valid"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : item.result === "expired"
                                ? "bg-amber-500/20 text-amber-300"
                                : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {item.result === "valid" ? "OK" : titleFor(item)}
                        </span>
                        <span className="font-mono-meta tabular-nums text-slate-500">
                          {item.at}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
