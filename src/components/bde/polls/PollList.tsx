import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { usePolls } from "@/hooks/use-bde-data";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { PollCard } from "./PollCard";

export function PollList({
  limit,
  openOnly = false,
  emptyText,
}: {
  limit?: number;
  openOnly?: boolean;
  emptyText?: string;
}) {
  const { data, isLoading, isError, refetch } = usePolls();
  const { access, session, isAdmin } = useAuth();
  const qc = useQueryClient();
  const userId = session?.user.id;
  const { data: myVotes = [] } = useQuery<
    { poll_id: string; option_id: string; created_at: string }[]
  >({
    queryKey: ["my_votes", userId],
    enabled: !!userId && !!supabase,
    queryFn: async () => {
      const { data } = await supabase
        .from("poll_responses")
        .select("poll_id,option_id,created_at")
        .eq("user_id", userId!);
      return data ?? [];
    },
  });
  const votedIds = myVotes.map((v) => v.poll_id);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["polls"] });
    qc.invalidateQueries({ queryKey: ["my_votes"] });
    qc.invalidateQueries({ queryKey: ["admin_votes"] });
  };
  if (isError)
    return (
      <p>
        Votes indisponibles.{" "}
        <button className="underline" onClick={() => void refetch()}>
          Réessayer
        </button>
      </p>
    );
  if (isLoading) return <Skeleton className="h-48 w-full" />;
  const polls = (data ?? []).filter((p) => !openOnly || !p.isClosed).slice(0, limit);
  if (!polls.length)
    return (
      <p className="rounded-xl bg-muted/60 px-6 py-8 text-muted-foreground">
        {emptyText ?? "Aucun sondage pour l'instant. Les prochains votes du BDE apparaîtront ici."}
      </p>
    );
  return (
    <div
      className={
        limit === 1 ? "" : "divide-y divide-border border-y border-border [&>article]:py-10"
      }
    >
      {polls.map((poll) => (
        <PollCard
          key={`${poll.id}-${myVotes.find((v) => v.poll_id === poll.id)?.option_id ?? "none"}`}
          poll={poll}
          access={access}
          isAdmin={isAdmin}
          compact={limit === 1}
          hasVoted={votedIds.includes(poll.id)}
          myOptionId={myVotes.find((v) => v.poll_id === poll.id)?.option_id}
          votedAt={myVotes.find((v) => v.poll_id === poll.id)?.created_at}
          onChange={async (pollId, optionId) => {
            if (!supabase || !userId) return false;
            const { data, error } = await supabase
              .from("poll_responses")
              .update({ option_id: optionId })
              .eq("poll_id", pollId)
              .eq("user_id", userId)
              .select("id");
            if (error || !data?.length) {
              toast.error("Le délai d'une heure pour changer ton vote est dépassé.");
              refresh();
              return false;
            }
            toast.success("Vote modifié.");
            refresh();
            return true;
          }}
          onVote={async (pollId, optionId) => {
            if (!supabase || !userId) return false;
            const { error } = await supabase
              .from("poll_responses")
              .insert({ poll_id: pollId, option_id: optionId, user_id: userId });
            if (error) {
              toast.error(
                error.code === "23505"
                  ? "Tu as déjà voté à ce sondage."
                  : "Vote non enregistré : " + error.message,
              );
              qc.invalidateQueries({ queryKey: ["my_votes"] });
              return false;
            }
            toast.success("Vote enregistré.");
            qc.invalidateQueries({ queryKey: ["polls"] });
            qc.invalidateQueries({ queryKey: ["my_votes"] });
            qc.invalidateQueries({ queryKey: ["admin_votes"] });
            return true;
          }}
        />
      ))}
    </div>
  );
}
