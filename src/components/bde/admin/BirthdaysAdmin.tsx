import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Cake, Mail, RefreshCw, Search, Send } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { classLabel } from "@/lib/afterclass-flow";
import { cannesTodayParts, isBirthdayToday } from "@/lib/birthday-email-template";
import {
  listBirthdaysAdmin,
  sendBirthdayEmail,
  sendTodaysBirthdayEmails,
  type BirthdayRosterRow,
} from "@/lib/birthday-email.functions";
import { isMinor } from "@/lib/minor";
import { syncRosterFromSheet } from "@/lib/roster-sheet.functions";
import { supabase } from "@/lib/supabase";

function formatFrDate(iso: string | null): string {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function daysUntilNextBirthday(iso: string | null, refDate: Date = new Date()): number | null {
  if (!iso) return null;
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const { year, month, day } = cannesTodayParts(refDate);
  const bMonth = Number(m[1]);
  const bDay = Number(m[2]);
  const todayUtc = Date.UTC(year, month - 1, day);
  let targetUtc = Date.UTC(year, bMonth - 1, bDay);
  if (targetUtc < todayUtc) {
    targetUtc = Date.UTC(year + 1, bMonth - 1, bDay);
  }
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export function BirthdaysAdmin() {
  const qc = useQueryClient();
  const listFn = useServerFn(listBirthdaysAdmin);
  const sendOneFn = useServerFn(sendBirthdayEmail);
  const sendTodayFn = useServerFn(sendTodaysBirthdayEmails);
  const syncSheetFn = useServerFn(syncRosterFromSheet);

  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "with_date" | "missing_date">("all");
  const [customMessage, setCustomMessage] = useState("");
  const [sendingId, setSendingId] = useState<number | null>(null);
  const [sendingAll, setSendingAll] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const { year: currentYear } = cannesTodayParts();

  const { data: rows = [], isLoading } = useQuery<BirthdayRosterRow[]>({
    queryKey: ["admin_birthdays"],
    queryFn: async () => {
      if (!supabase) return [];
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) return [];
      const res = await listFn({ data: { accessToken: token } });
      if (!res.ok) {
        toast.error(res.error);
        return [];
      }
      return res.rows;
    },
  });

  const todaysBirthdays = useMemo(
    () => rows.filter((r) => isBirthdayToday(r.birthdate)),
    [rows],
  );

  const upcomingBirthdays = useMemo(
    () =>
      rows
        .map((r) => ({ row: r, days: daysUntilNextBirthday(r.birthdate) }))
        .filter((x): x is { row: BirthdayRosterRow; days: number } => x.days !== null && x.days >= 1 && x.days <= 7)
        .sort((a, b) => a.days - b.days),
    [rows],
  );

  const withBirthdateCount = useMemo(() => rows.filter((r) => Boolean(r.birthdate)).length, [rows]);
  const unsentTodayCount = useMemo(
    () =>
      todaysBirthdays.filter(
        (r) => Boolean(r.email?.trim()) && r.birthday_email_sent_year !== currentYear,
      ).length,
    [todaysBirthdays, currentYear],
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "with_date" && !r.birthdate) return false;
      if (filter === "missing_date" && r.birthdate) return false;
      if (!needle) return true;
      return `${r.first_name} ${r.last_name} ${r.class_track} ${classLabel(r.class_track)} ${r.email ?? ""}`
        .toLowerCase()
        .includes(needle);
    });
  }, [rows, q, filter]);

  async function handleSync() {
    if (!supabase) return;
    const { data: sess } = await supabase.auth.getSession();
    const token = sess.session?.access_token;
    if (!token) {
      toast.error("Session expirée");
      return;
    }
    setSyncing(true);
    try {
      const res = await syncSheetFn({ data: { accessToken: token } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Sheet synchronisé : ${res.total} élèves lus, ${res.profilesMatched} profils mis à jour`);
      await qc.invalidateQueries({ queryKey: ["admin_birthdays"] });
    } finally {
      setSyncing(false);
    }
  }

  async function handleSendOne(row: BirthdayRosterRow) {
    if (!supabase) return;
    const { data: sess } = await supabase.auth.getSession();
    const token = sess.session?.access_token;
    if (!token) {
      toast.error("Session expirée");
      return;
    }
    setSendingId(row.id);
    try {
      const res = await sendOneFn({
        data: {
          accessToken: token,
          rosterId: row.id,
          customMessage: customMessage.trim() || undefined,
          origin: typeof window !== "undefined" ? window.location.origin : undefined,
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`E-mail d'anniversaire envoyé à ${row.first_name} ${row.last_name}`);
      await qc.invalidateQueries({ queryKey: ["admin_birthdays"] });
    } finally {
      setSendingId(null);
    }
  }

  async function handleSendAllToday() {
    if (!supabase) return;
    const { data: sess } = await supabase.auth.getSession();
    const token = sess.session?.access_token;
    if (!token) {
      toast.error("Session expirée");
      return;
    }
    setSendingAll(true);
    try {
      const res = await sendTodayFn({
        data: {
          accessToken: token,
          customMessage: customMessage.trim() || undefined,
          origin: typeof window !== "undefined" ? window.location.origin : undefined,
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.errors.length > 0) {
        toast.warning(`${res.sent}/${res.totalTargets} envoyé(s). Erreurs : ${res.errors.join(", ")}`);
      } else {
        toast.success(`${res.sent} e-mail(s) d'anniversaire envoyé(s) !`);
      }
      await qc.invalidateQueries({ queryKey: ["admin_birthdays"] });
    } finally {
      setSendingAll(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Anniversaires</h2>
          <p className="text-sm text-muted-foreground">
            {withBirthdateCount} / {rows.length} dates de naissance renseignées · {todaysBirthdays.length}{" "}
            anniversaire(s) aujourd&apos;hui
          </p>
          <p className="text-sm text-muted-foreground">Envoi automatique chaque jour à 12h00.</p>
        </div>
        <Button variant="outline" size="sm" onClick={handleSync} disabled={syncing}>
          <RefreshCw className={`mr-2 size-4 ${syncing ? "animate-spin" : ""}`} />
          Synchro Google Sheet
        </Button>
      </div>

      {/* Custom message optional */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-2">
        <label htmlFor="birthday-custom-msg" className="text-sm font-medium">
          Mot personnalisé du BDE (optionnel, ajouté dans l&apos;e-mail)
        </label>
        <Input
          id="birthday-custom-msg"
          value={customMessage}
          onChange={(e) => setCustomMessage(e.target.value)}
          placeholder="Ex : Passe au bureau du BDE aujourd'hui pour récupérer une petite surprise !"
          maxLength={600}
        />
      </div>

      {/* Today's birthdays */}
      <section className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cake className="size-5 text-primary" />
            <h3 className="text-base font-semibold">Anniversaires du jour</h3>
            <Badge variant="secondary">{todaysBirthdays.length}</Badge>
          </div>
          {unsentTodayCount > 0 && (
            <Button size="sm" onClick={handleSendAllToday} disabled={sendingAll}>
              <Send className="mr-2 size-4" />
              {sendingAll
                ? "Envoi en cours…"
                : `Envoyer à tous (${unsentTodayCount})`}
            </Button>
          )}
        </div>

        {todaysBirthdays.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun anniversaire aujourd&apos;hui.</p>
        ) : (
          <div className="divide-y divide-border">
            {todaysBirthdays.map((r) => {
              const sentThisYear = r.birthday_email_sent_year === currentYear;
              return (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 font-medium">
                      <span>
                        {r.first_name} {r.last_name}
                      </span>
                      <Badge variant="outline">{classLabel(r.class_track) || r.class_track}</Badge>
                      {r.age != null && (
                        <span className="text-xs text-muted-foreground">
                          {r.age} ans{isMinor(r.age) ? " · Mineur" : ""}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {r.email ? r.email : "Aucun compte / e-mail renseigné sur le site"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {sentThisYear && <Badge variant="secondary">Envoyé ({currentYear})</Badge>}
                    {r.email && (
                      <Button
                        size="sm"
                        variant={sentThisYear ? "outline" : "default"}
                        disabled={sendingId === r.id}
                        onClick={() => void handleSendOne(r)}
                      >
                        <Mail className="mr-1.5 size-3.5" />
                        {sendingId === r.id
                          ? "Envoi…"
                          : sentThisYear
                            ? "Renvoyer"
                            : "Envoyer l'e-mail"}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Upcoming 7 days */}
      {upcomingBirthdays.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-5 space-y-3">
          <h3 className="text-base font-semibold">Dans les 7 prochains jours</h3>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {upcomingBirthdays.map(({ row: r, days }) => (
              <div
                key={r.id}
                className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"
              >
                <div className="min-w-0 truncate">
                  <span className="font-medium">
                    {r.first_name} {r.last_name}
                  </span>{" "}
                  <span className="text-xs text-muted-foreground">
                    · {classLabel(r.class_track) || r.class_track}
                  </span>
                </div>
                <Badge variant="outline" className="ml-2 shrink-0">
                  J-{days} ({formatFrDate(r.birthdate).slice(0, 5)})
                </Badge>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Full searchable roster */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Chercher un élève, classe, e-mail…"
              className="pl-9"
            />
          </div>
          <div className="flex gap-1">
            {(
              [
                ["all", "Tous"],
                ["with_date", "Avec date"],
                ["missing_date", "Sans date"],
              ] as const
            ).map(([k, label]) => (
              <Button
                key={k}
                size="sm"
                variant={filter === k ? "default" : "outline"}
                onClick={() => setFilter(k)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Élève</TableHead>
                <TableHead>Classe</TableHead>
                <TableHead>Âge (Sheet)</TableHead>
                <TableHead>Naissance</TableHead>
                <TableHead>E-mail</TableHead>
                <TableHead className="text-right">E-mail d&apos;anniversaire</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    Chargement…
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    Aucun résultat.
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((r) => {
                  const sentThisYear = r.birthday_email_sent_year === currentYear;
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">
                        {r.first_name} {r.last_name}
                      </TableCell>
                      <TableCell>{classLabel(r.class_track) || r.class_track}</TableCell>
                      <TableCell className="tabular-nums">
                        {r.age != null ? (
                          <span className={isMinor(r.age) ? "font-semibold text-amber-700 dark:text-amber-300" : ""}>
                            {r.age} ans{isMinor(r.age) ? " (mineur)" : ""}
                          </span>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums">{formatFrDate(r.birthdate)}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {r.email ?? "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {!r.email ? (
                          <span className="text-xs text-muted-foreground">Pas d&apos;e-mail</span>
                        ) : (
                          <Button
                            size="sm"
                            variant={sentThisYear ? "outline" : "secondary"}
                            disabled={sendingId === r.id}
                            onClick={() => void handleSendOne(r)}
                          >
                            <Mail className="mr-1.5 size-3.5" />
                            {sendingId === r.id
                              ? "Envoi…"
                              : sentThisYear
                                ? `Envoyé (${currentYear})`
                                : "Envoyer"}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
