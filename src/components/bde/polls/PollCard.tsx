import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { PollData } from "@/lib/bde-modules-mock";
import type { VoteAccess } from "@/lib/auth";

import { VOTE_CHANGE_WINDOW_MS, canChangeVote, canSeeResults } from "@/lib/votes";
export function PollCard({
  poll,
  hasVoted = false,
  access = "approved",
  isAdmin = false,
  myOptionId,
  votedAt,
  onVote,
  onChange,
  compact = false,
}: {
  compact?: boolean;
  poll: PollData;
  hasVoted?: boolean;
  access?: VoteAccess;
  isAdmin?: boolean;
  myOptionId?: string | undefined;
  votedAt?: string | null | undefined;
  onVote?: (pollId: string, optionId: string) => Promise<boolean> | boolean;
  onChange?: (pollId: string, optionId: string) => Promise<boolean> | boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState<string>("");
  const [voted, setVoted] = useState(hasVoted);
  const [sending, setSending] = useState(false);
  const isClosed = Boolean(poll.isClosed);
  const isVoted = (voted || hasVoted) && !editing;
  const changeable =
    !isClosed && (voted || hasVoted) && canChangeVote(votedAt, isClosed) && !!onChange;
  const minutesLeft = votedAt
    ? Math.max(
        1,
        Math.ceil((VOTE_CHANGE_WINDOW_MS - (Date.now() - new Date(votedAt).getTime())) / 60000),
      )
    : 0;
  const blocked = isClosed
    ? "Scrutin clôturé"
    : access === "anonymous"
      ? "Connecte-toi pour voter"
      : access === "pending"
        ? "Compte en validation par le BDE"
        : access === "rejected"
          ? "Compte non validé"
          : null;
  const totalVotes = poll.options.reduce((s, o) => s + o.votes, 0);
  const showResults = canSeeResults(poll, isVoted, isAdmin);

  return (
    <article
      className={
        compact
          ? "space-y-3 text-sm [&_h3]:text-lg [&_ul]:space-y-2 [&_[role=radiogroup]]:space-y-0 [&_[role=radiogroup]>div]:py-2 [&_label]:text-sm"
          : "grid gap-8 lg:grid-cols-12"
      }
    >
      <div className={compact ? "" : "lg:col-span-5"}>
        <div>
          <div>
            <h3 className="text-balance text-2xl font-semibold tracking-tight text-foreground">
              {poll.title}
            </h3>
            {poll.description ? (
              <p className="mt-2 text-muted-foreground">{poll.description}</p>
            ) : null}
          </div>
          {isClosed ? (
            <p className="mt-4 flex items-center gap-1.5 text-sm text-muted-foreground">
              <Lock className="size-3.5" aria-hidden /> Vote clos · {totalVotes} vote
              {totalVotes > 1 ? "s" : ""}
            </p>
          ) : isVoted ? (
            <p className="mt-4 flex items-center gap-1.5 text-sm text-muted-foreground">
              <Lock className="size-3.5" aria-hidden /> Vote secret enregistré
            </p>
          ) : null}
          {showResults && !isClosed ? (
            <p className="mt-2 text-sm text-muted-foreground">
              {totalVotes} vote{totalVotes > 1 ? "s" : ""} au total
            </p>
          ) : null}
        </div>
      </div>
      <div className={compact ? "" : "lg:col-span-7"}>
        {showResults ? (
          <ul className="space-y-5" aria-label="Résultats">
            {poll.options.map((o) => {
              const pct = totalVotes ? Math.round((o.votes / totalVotes) * 100) : 0;
              return (
                <li key={o.id}>
                  <div className="mb-2 flex items-baseline justify-between">
                    <span
                      className={
                        myOptionId === o.id
                          ? "font-semibold text-foreground"
                          : "text-muted-foreground"
                      }
                    >
                      {o.label}
                      {myOptionId === o.id ? " · ton choix" : ""}
                    </span>
                    <span className="tabular-nums">
                      <span className="text-lg font-semibold">{pct} %</span>{" "}
                      <span className="text-sm text-muted-foreground">· {o.votes}</span>
                    </span>
                  </div>
                  <Progress value={pct} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-xl bg-muted/60 px-5 py-4 text-sm text-muted-foreground">
            Résultats visibles après ton vote.
          </p>
        )}

        {isClosed ? (
          <p className="mt-5 text-sm text-muted-foreground">Résultats définitifs.</p>
        ) : isVoted && changeable ? (
          <div className="mt-6 flex items-center gap-3">
            <span className="text-xs text-muted-foreground">
              Modifiable encore {minutesLeft} min
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setChoice(myOptionId ?? "");
                setEditing(true);
              }}
            >
              Changer mon vote
            </Button>
          </div>
        ) : !isVoted ? (
          <div className={showResults ? "mt-8" : "mt-4"}>
            <RadioGroup
              value={choice}
              onValueChange={setChoice}
              className="space-y-2"
              disabled={!!blocked}
            >
              {poll.options.map((o) => (
                <div
                  key={o.id}
                  className="press flex items-center gap-3 rounded-xl bg-muted/60 px-4 py-3.5 transition-colors hover:bg-muted"
                >
                  <RadioGroupItem value={o.id} id={`${poll.id}-${o.id}`} />
                  <Label
                    htmlFor={`${poll.id}-${o.id}`}
                    className="flex-1 cursor-pointer text-base font-medium"
                  >
                    {o.label}
                  </Label>
                </div>
              ))}
            </RadioGroup>
            <div className="mt-4 flex items-center justify-end gap-3">
              {blocked ? (
                access === "anonymous" ? (
                  <Button asChild variant="outline">
                    <Link to="/connexion" search={{ redirect: "/votes" }}>
                      {blocked}
                    </Link>
                  </Button>
                ) : (
                  <span className="text-sm text-muted-foreground">{blocked}</span>
                )
              ) : (
                <Button
                  disabled={!choice || sending}
                  onClick={async () => {
                    setSending(true);
                    const fn = editing ? onChange : onVote;
                    const ok = fn ? await fn(poll.id, choice) : true;
                    setSending(false);
                    if (ok) {
                      setVoted(true);
                      setEditing(false);
                    }
                  }}
                >
                  {sending ? "Envoi…" : editing ? "Confirmer le changement" : "Voter"}
                </Button>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </article>
  );
}
