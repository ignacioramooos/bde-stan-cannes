import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import {
  type AdminMetrics,
  type ForumPost,
  type PollData,
  type Resource,
  type WellbeingPoint,
} from "@/lib/bde-modules-mock";
import {
  fetchOlympiadesState,
  fetchOlympiadesSubmissions,
  INTERNAL_RESOURCE_STATE_SUBJECT,
  type OlympiadesLiveState,
} from "@/lib/olympiades";

export function usePolls() {
  return useQuery<PollData[]>({
    queryKey: ["polls"],
    queryFn: () =>
      (async () => {
        const { data, error } = await supabase
          .from("polls")
          .select(
            "id,title,description,public_results,is_closed,closed_at,created_at,poll_options(id,label)",
          )
          .order("created_at", { ascending: false });
        if (error) throw error;
        const { data: results, error: resultsError } = await supabase
          .from("poll_results")
          .select("*");
        if (resultsError) throw resultsError;
        return data.map((p) => ({
          id: p.id,
          title: p.title,
          description: p.description ?? "",
          publicResults: !!p.public_results,
          isClosed: Boolean(p.is_closed),
          closedAt: p.closed_at ?? null,
          options: (p.poll_options ?? []).map((o) => ({
            id: o.id,
            label: o.label,
            votes: results?.find((r) => r.option_id === o.id)?.response_count ?? 0,
          })),
        }));
      })(),
  });
}

export function useWellbeing() {
  return useQuery<WellbeingPoint[]>({
    queryKey: ["wellbeing"],
    queryFn: () =>
      (async () => {
        // Vue agrégée publique accessible à tous (anonyme et authentifié)
        const { data: stats, error: statsErr } = await supabase
          .from("wellbeing_stats")
          .select("week_start, avg_score")
          .order("week_start", { ascending: true });

        if (!statsErr && stats && stats.length > 0) {
          return stats.map((r, i: number) => ({
            week: `Semaine ${i + 1}`,
            score: Number(r.avg_score),
          }));
        }

        // Repli direct si utilisateur authentifié
        const { data, error } = await supabase.from("wellbeing_entries").select("week_start,score");
        if (error) return [];
        const byWeek = new Map<string, number[]>();
        (data ?? []).forEach((r) =>
          byWeek.set(r.week_start, [...(byWeek.get(r.week_start) ?? []), r.score]),
        );
        return [...byWeek.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([, s], i) => ({
            week: `Semaine ${i + 1}`,
            score: Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 10) / 10,
          }));
      })(),
  });
}

export function useForumPosts(moderator = false) {
  return useQuery<(ForumPost & { realAuthor?: string })[]>({
    queryKey: ["forum_posts", moderator],
    queryFn: async () => {
      // The public client never requests the author or class on anonymous posts.
      const fields = "id,content,comments,anonymous,created_at";
      const namedFields = "id,content,comments,anonymous,created_at,author,track";
      const [posts, anonymous] = await Promise.all([
        supabase
          .from("forum_posts")
          .select(namedFields)
          .eq("anonymous", false)
          .order("created_at", { ascending: false }),
        (moderator
          ? supabase.from("forum_posts").select(namedFields)
          : supabase.from("forum_posts").select(fields)
        )
          .eq("anonymous", true)
          .order("created_at", { ascending: false }),
      ]);
      if (posts.error) throw posts.error;
      if (anonymous.error) throw anonymous.error;
      return [...posts.data, ...anonymous.data]
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
        .map((p) => {
          const author = ("author" in p && typeof p.author === "string" && p.author) || "Élève";
          return {
            id: p.id,
            author: p.anonymous ? "Élève anonyme" : author,
            ...(moderator ? { realAuthor: author } : {}),
            track: (("track" in p && p.track) || "Stan") as ForumPost["track"],
            createdAt: new Date(p.created_at).toLocaleDateString("fr-FR"),
            content: p.content,
            comments: p.comments,
            anonymous: p.anonymous,
          };
        });
    },
  });
}

export function useResources() {
  return useQuery<Resource[]>({
    queryKey: ["resources"],
    queryFn: () =>
      (async () => {
        const { data, error } = await supabase
          .from("resources")
          .select("id, name, uploaded_by, track, subject, url, created_at")
          .order("created_at", { ascending: false });
        if (error) throw error;
        return (data ?? [])
          .filter((r) => r.subject !== INTERNAL_RESOURCE_STATE_SUBJECT)
          .map((r) => ({
            id: r.id,
            name: r.name,
            uploadedBy: r.uploaded_by || "BDE",
            date: r.created_at ? new Date(r.created_at).toLocaleDateString("fr-FR") : "",
            track: r.track as Resource["track"],
            subject: r.subject as Resource["subject"],
            url: r.url,
          }));
      })(),
  });
}

export function useOlympiadesState() {
  return useQuery<OlympiadesLiveState>({
    queryKey: ["olympiades_state"],
    queryFn: () => fetchOlympiadesState(),
    refetchInterval: 15000,
  });
}

export function useOlympiadesSubmissions() {
  return useQuery({
    queryKey: ["olympiades_submissions"],
    queryFn: () => fetchOlympiadesSubmissions(),
  });
}

export type EventRevenueRow = {
  event_id: string;
  title: string;
  starts_at: string;
  total_cents: number;
  online_cents: number;
  cash_cents: number;
  cash_pending_cents: number;
  paid_count: number;
  free_count?: number;
  cash_pending_count: number;
  online_pending_count: number;
};

export type AdminRevenueSummary = {
  total_cents: number;
  online_cents: number;
  cash_cents: number;
  cash_pending_cents: number;
  paid_count: number;
  online_count: number;
  cash_count: number;
  free_count?: number;
  cash_pending_count: number;
  by_event: EventRevenueRow[];
};

export type AdminDashboardMetrics = AdminMetrics & {
  revenue: AdminRevenueSummary;
};

export function useAdminMetrics() {
  return useQuery<AdminDashboardMetrics>({
    queryKey: ["admin_metrics"],
    queryFn: () =>
      (async () => {
        const [profilesRes, pollsRes, revRes] = await Promise.all([
          supabase
            .from("profiles")
            .select("id", { count: "exact", head: true })
            .eq("adhesion_status", true)
            .or("class_track.is.null,class_track.neq.EXT"),
          supabase
            .from("polls")
            .select("id", { count: "exact", head: true })
            .eq("is_closed", false),
          supabase.rpc("admin_revenue_summary"),
        ]);

        if (profilesRes.error) throw profilesRes.error;
        if (pollsRes.error) throw pollsRes.error;
        if (revRes.error) throw revRes.error;
        if (!revRes.data) throw new Error("Recettes indisponibles");
        const revenue = revRes.data;
        return {
          members: profilesRes.count ?? 0,
          funds: Math.round(revenue.total_cents) / 100,
          activePolls: pollsRes.count ?? 0,
          revenue,
        };
      })(),
  });
}
