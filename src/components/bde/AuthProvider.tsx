import { useEffect, useState, useRef, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { AuthContext, loadAccount, voteAccess, type AuthState, type Profile } from "@/lib/auth";
import { isBdeAdminMember } from "@/lib/bde-team";
import { supabase } from "@/lib/supabase";
import { toClassOption } from "@/lib/afterclass-flow";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  const revision = useRef(0);
  const currentUser = useRef<string | undefined>(undefined);
  async function sync(s: Session | null) {
    const request = ++revision.current;
    if (s?.user.id !== currentUser.current) {
      currentUser.current = s?.user.id;
      setProfile(null);
      setIsAdmin(false);
      setLoading(!!s);
    }
    setSession(s);
    if (!s) {
      setProfile(null);
      setIsAdmin(false);
    } else {
      try {
        const acc = await loadAccount(s.user.id, s.access_token);
        if (request !== revision.current) return;
        setProfile(acc.profile);
        setIsAdmin(acc.isAdmin);
      } catch (error) {
        if (request !== revision.current) return;
        console.error("Account profile could not be loaded", error);
        setProfile(null);
        setIsAdmin(false);
      }
    }
    setLoading(false);
  }

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => sync(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      setTimeout(() => void sync(s), 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const value: AuthState = {
    loading,
    session,
    profile,
    isAdmin,
    isAdherent: toClassOption(profile?.class_track) !== "EXT" && Boolean(profile?.adhesion_status),
    isBdeMember: isAdmin && isBdeAdminMember(profile?.first_name, profile?.last_name),
    access: voteAccess(!!session, profile?.status),
    refresh: () => sync(session),
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
