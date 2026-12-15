import { RESOURCE_FORM_ID } from "@/lib/resource-proposal";
import { ResourceReview } from "./ResourceReview";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { supabase } from "@/lib/supabase";
import { FILIERES_2A } from "@/lib/olympiades";
import { rowsToCsv, rowsToXlsx, type ExportRow } from "@/lib/admin-exports";

type Submission = {
  user_id: string | null;
  id: string;
  form_id: string;
  answers: Record<string, unknown> | null;
  created_at: string;
};

const FORM_LABELS: Record<string, string> = {
  [RESOURCE_FORM_ID]: "Fiches proposées",
  "pull-promo-2026": "Pull de promo",
  "olympiades-2a-capitaines": "Équipes inscrites",
  "olympiades-2a-benevoles": "Bénévoles",
};
const COLUMN_LABELS: Record<string, string> = {
  firstName: "Prénom",
  lastName: "Nom",
  classTrack: "Classe",
  phone: "Téléphone",
  email: "Email",
  shift: "Créneau",
  choice1: "Choix 1",
  choice2: "Choix 2",
  notes: "Remarques",
  filiere: "Classe",
  captainName: "Capitaine",
  captainPhone: "Tél. capitaine",
  volleyRef: "Volley",
  footRef: "Foot",
  basketRef: "Basket",
  cordeSquad: "Tir à la corde",
  relaisRunners: "Relais",
  players: "Joueurs",
  sport: "Épreuve",
  size: "Taille",
  word: "Mot au dos",
  color: "Couleur",
};
const HIDDEN = new Set(["id", "createdAt", "pingRef"]);
const KNOWN = Object.keys(FORM_LABELS);

const formLabel = (id: string) => FORM_LABELS[id] ?? id;
const colLabel = (k: string) => COLUMN_LABELS[k] ?? k;
const cell = (v: unknown): string =>
  v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function FormsAdmin() {
  const {
    data = [],
    isLoading,
    error,
  } = useQuery<Submission[]>({
    queryKey: ["admin_form_submissions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("form_submissions")
        .select("id,form_id,user_id,answers,created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((row) => ({
        ...row,
        answers:
          row.answers && typeof row.answers === "object" && !Array.isArray(row.answers)
            ? row.answers
            : null,
      }));
    },
    refetchInterval: 30_000,
  });

  const forms = useMemo(() => {
    const m = new Map<string, number>(KNOWN.map((k) => [k, 0]));
    data.forEach((s) => m.set(s.form_id, (m.get(s.form_id) ?? 0) + 1));
    return [...m.entries()];
  }, [data]);
  const [picked, setPicked] = useState<string | null>(null);
  const current = picked ?? forms[0]?.[0] ?? null;
  const rows = data.filter((s) => s.form_id === current);
  const columns = useMemo(
    () =>
      [...new Set(rows.flatMap((r) => Object.keys(r.answers ?? {})))].filter((k) => !HIDDEN.has(k)),
    [rows],
  );

  const exportRows = (): ExportRow[] =>
    rows.map((r) => ({
      Date: new Date(r.created_at).toLocaleString("fr-FR"),
      ...Object.fromEntries(columns.map((c) => [colLabel(c), cell(r.answers?.[c])])),
    }));

  if (isLoading) return <div className="h-40 animate-pulse rounded-xl bg-muted/60" />;
  if (error)
    return (
      <p className="rounded-xl bg-muted/60 px-6 py-8 text-muted-foreground">
        Impossible de charger les réponses.
      </p>
    );

  const slug = current ?? "formulaire";
  const missing =
    current === "olympiades-2a-capitaines"
      ? FILIERES_2A.filter((f) => !rows.some((r) => r.answers?.["filiere"] === f.code)).map(
          (f) => f.code,
        )
      : [];
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-2">
        {forms.map(([id, n]) => (
          <button
            key={id}
            type="button"
            onClick={() => setPicked(id)}
            className={`press rounded-full border px-4 py-1.5 text-sm ${id === current ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground"}`}
          >
            {formLabel(id)} · {n}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold tracking-tight">
          {formLabel(slug)} <span className="text-muted-foreground">({rows.length})</span>
        </h2>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              download(`${slug}.csv`, rowsToCsv(exportRows()), "text/csv;charset=utf-8")
            }
          >
            <Download className="mr-1.5 size-4" /> CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={async () =>
              download(
                `${slug}.xlsx`,
                (await rowsToXlsx(exportRows())) as BlobPart,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              )
            }
          >
            <FileSpreadsheet className="mr-1.5 size-4" /> Excel
          </Button>
        </div>
      </div>
      {current === "olympiades-2a-capitaines" && (
        <p className="text-muted-foreground">
          {missing.length ? (
            <>
              Pas encore inscrites : <span className="text-foreground">{missing.join(", ")}</span>
            </>
          ) : (
            "Toutes les classes sont inscrites."
          )}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="rounded-xl bg-muted/60 px-6 py-10 text-muted-foreground">
          Aucune réponse pour l'instant.
        </p>
      ) : current === RESOURCE_FORM_ID ? (
        <ResourceReview rows={rows} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                {columns.map((c) => (
                  <TableHead key={c}>{colLabel(c)}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {new Date(r.created_at).toLocaleString("fr-FR")}
                  </TableCell>
                  {columns.map((c) => (
                    <TableCell key={c} className="max-w-[28ch] whitespace-pre-line align-top">
                      {cell(r.answers?.[c])}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
