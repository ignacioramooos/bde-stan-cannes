import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Angry, Frown, Meh, Smile, Laugh } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { cannesDay } from "@/lib/programme";

const moods = [Angry, Frown, Meh, Smile, Laugh];
const labels = ["Dur", "Bof", "Ça va", "Bien", "Top"];

export function WeeklyMood() {
  const { session, access } = useAuth();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [today, setToday] = useState(() => cannesDay(Date.now()));
  useEffect(() => {
    const timer = window.setInterval(() => setToday(cannesDay(Date.now())), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const day = new Date(today);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  const week = day.toISOString().slice(0, 10);
  const queryKey = ["weekly-mood", session?.user.id, week];
  const {
    data: rating,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey,
    enabled: !!session && access === "approved",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("wellbeing_entries")
        .select("score")
        .eq("user_id", session!.user.id)
        .eq("week_start", week)
        .limit(1);
      if (error) throw error;
      return data?.[0]?.score ?? null;
    },
    retry: 1,
  });
  async function submit(score: number) {
    if (!session || access !== "approved" || busy || rating || isLoading || isError) return;
    setBusy(true);
    const { error } = await supabase
      .from("wellbeing_entries")
      .insert({ user_id: session.user.id, week_start: week, score });
    setBusy(false);
    if (error?.code === "23505") {
      await refetch();
      return;
    }
    if (error) return void toast.error("Envoi impossible. Réessaie dans un instant.");
    qc.setQueryData(queryKey, score);
    void qc.invalidateQueries({ queryKey: ["wellbeing"] });
  }
  return (
    <div>
      <h2 className="text-lg font-semibold">Ta semaine ?</h2>
      <div className="grid grid-cols-5 gap-2 mt-3">
        {moods.map((Icon, i) => {
          const face = (
            <>
              <Icon size={22} />
              {labels[i]}
            </>
          );
          const cls =
            "press flex flex-col gap-1 items-center bg-card border border-border rounded-xl py-2 text-xs font-medium hover:border-primary/40 aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary";
          return access === "approved" ? (
            <button
              type="button"
              key={i}
              onClick={() => void submit(i + 1)}
              disabled={busy || !!rating || isLoading || isError}
              aria-pressed={rating === i + 1}
              className={cls}
            >
              {face}
            </button>
          ) : (
            <Link
              key={i}
              to="/connexion"
              search={{ redirect: "/votes" }}
              aria-label={"Connexion pour répondre • " + labels[i]}
              className={cls}
            >
              {face}
            </Link>
          );
        })}
      </div>
      <p role="status" className="mt-3 text-sm text-muted-foreground">
        {isError ? (
          <button className="underline" onClick={() => void refetch()}>
            Réessayer
          </button>
        ) : rating ? (
          "Merci, ta réponse est enregistrée."
        ) : access === "approved" ? (
          "Une réponse par semaine."
        ) : (
          "Connecte-toi pour donner ton avis."
        )}
      </p>
    </div>
  );
}
