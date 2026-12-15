import { createContext, useContext } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

import { reverifyStudentWithSheet } from "@/lib/roster-sheet.functions";

export type AccountStatus = "pending" | "approved" | "rejected";
export type Profile = {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  class_track: string | null;
  age: number | null;
  onboarded: boolean;
  status: AccountStatus;
  adhesion_status?: boolean;
};
export type VoteAccess = "anonymous" | "pending" | "rejected" | "approved";

/** Règle : seul un compte connecté ET validé par le BDE peut voter. */
export function voteAccess(
  signedIn: boolean,
  status: AccountStatus | null | undefined,
): VoteAccess {
  if (!signedIn) return "anonymous";
  if (status === "approved") return "approved";
  if (status === "rejected") return "rejected";
  return "pending";
}

export type AuthState = {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  isAdmin: boolean;
  isAdherent: boolean;
  isBdeMember: boolean;
  access: VoteAccess;
  refresh: () => Promise<void>;
};

export const AuthContext = createContext<AuthState>({
  loading: true,
  session: null,
  profile: null,
  isAdmin: false,
  isAdherent: false,
  isBdeMember: false,
  access: "anonymous",
  refresh: async () => {},
});

export async function loadAccount(userId: string, accessToken?: string) {
  const db = supabase;
  const [{ data: rawProfile, error: profileError }, { data: admin, error: roleError }] =
    await Promise.all([
      db.from("profiles").select("*").eq("id", userId).maybeSingle(),
      db.rpc("has_role", { _user_id: userId, _role: "admin" }),
    ]);
  if (profileError) throw profileError;
  if (roleError) throw roleError;

  let profile = (rawProfile as Profile | null) ?? null;
  const isAdmin = admin === true;

  if (profile) {
    // Always let the server-side Sheet roster (private.student_roster) decide approval & adhesion.
    // Never grant adherent status from a stale client-side list.
    if (profile.status === "pending" && profile.first_name && profile.last_name) {
      try {
        const { data: claim } = await db.rpc("claim_student_roster_status", {
          _first_name: profile.first_name,
          _last_name: profile.last_name,
          _class_track: profile.class_track ?? null,
        });
        if (claim?.matched) {
          const { data: fresh } = await db
            .from("profiles")
            .select("*")
            .eq("id", userId)
            .maybeSingle();
          if (fresh) profile = fresh as Profile;
        } else if (accessToken) {
          const rev = await reverifyStudentWithSheet({
            data: {
              accessToken,
              firstName: profile.first_name,
              lastName: profile.last_name,
              classTrack: profile.class_track ?? undefined,
            },
          });
          if (rev.matched || rev.approved) {
            const { data: fresh } = await db
              .from("profiles")
              .select("*")
              .eq("id", userId)
              .maybeSingle();
            if (fresh) profile = fresh as Profile;
          }
        }
      } catch {
        // RPC is optional if offline
      }
    }
  }

  return { profile, isAdmin };
}

export const useAuth = () => useContext(AuthContext);
