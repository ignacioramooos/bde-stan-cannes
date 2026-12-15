import { useState } from "react";
import { Download } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { useWellbeing } from "@/hooks/use-bde-data";
import { rowsToCsv, rowsToXlsx } from "@/lib/admin-exports";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";

export function RadarChartWidget() {
  const { data = [] } = useWellbeing();
  const current = data.at(-1)?.score ?? 0;
  const [exporting, setExporting] = useState(false);

  const exportData = async (format: "csv" | "xlsx") => {
    if (!supabase) return;
    setExporting(true);
    try {
      const { data: rows, error } = await supabase
        .from("wellbeing_entries")
        .select("id,week_start,score,created_at,profiles(first_name,last_name,class_track)")
        .order("week_start", { ascending: false });
      if (error) throw error;
      const formatted = (rows ?? []).map((r) => ({
        Semaine: r.week_start,
        Score: `${r.score}/5`,
        Élève: `${r.profiles?.first_name ?? ""} ${r.profiles?.last_name ?? ""}`.trim() || "Anonyme",
        Filière: r.profiles?.class_track ?? "—",
        Date: new Date(r.created_at).toLocaleString("fr-FR"),
      }));
      if (format === "csv") {
        const csv = rowsToCsv(formatted);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        a.download = "radar-bien-etre.csv";
        a.click();
      } else {
        const xlsx = await rowsToXlsx(formatted);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(
          new Blob([xlsx as BlobPart], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          }),
        );
        a.download = "radar-bien-etre.xlsx";
        a.click();
      }
      toast.success("Export du radar téléchargé.");
    } catch (err) {
      toast.error(
        "Erreur lors de l'export : " + (err instanceof Error ? err.message : "Réessaie."),
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <div className="h-72 rounded-2xl border border-border/80 bg-card p-5 shadow-2xs">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
            <XAxis dataKey="week" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
            <YAxis
              domain={[1, 5]}
              ticks={[1, 2, 3, 4, 5]}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            />
            <Tooltip />
            <Line
              type="monotone"
              dataKey="score"
              name="Moyenne"
              stroke="var(--accent)"
              strokeWidth={2}
              dot={{ r: 3 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-col justify-between rounded-2xl border border-border/80 bg-muted/40 p-6 shadow-2xs">
        <div>
          <p className="workspace-kicker text-muted-foreground">Radar de bien-être</p>
          <p className="mt-2 text-sm text-foreground">Moyenne actuelle de la prépa</p>
          <p className="font-display mt-1 text-5xl font-semibold text-foreground">
            {current.toFixed(1)}
            <span className="text-xl text-muted-foreground">/5</span>
          </p>
        </div>
        <div className="mt-4 flex gap-2 pt-3 border-t border-border/70">
          <Button
            size="sm"
            variant="outline"
            disabled={exporting}
            onClick={() => exportData("csv")}
            className="flex-1 text-xs"
          >
            <Download className="size-3" /> .CSV
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={exporting}
            onClick={() => exportData("xlsx")}
            className="flex-1 text-xs"
          >
            <Download className="size-3" /> .XLSX
          </Button>
        </div>
      </div>
    </div>
  );
}
