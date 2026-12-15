import type { PollData } from "./bde-modules-mock";
export const VOTE_CHANGE_WINDOW_MS = 60 * 60 * 1000;
/** Un vote peut être modifié pendant 1 heure après son envoi (sauf si le scrutin est clos). */
export function canChangeVote(
  votedAt: string | null | undefined,
  isClosed = false,
  now = Date.now(),
) {
  if (isClosed) return false;
  return !!votedAt && now - new Date(votedAt).getTime() < VOTE_CHANGE_WINDOW_MS;
}

/** Résultats visibles par tous si publicResults ou si le vote est clos, sinon après le vote ; toujours pour les admins. */
export function canSeeResults(poll: PollData, voted: boolean, isAdmin: boolean) {
  return poll.publicResults || voted || isAdmin || !!poll.isClosed;
}
