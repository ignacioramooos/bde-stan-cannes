import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { programme, type AgendaItem } from "@/lib/programme";
import type { EventRow } from "@/lib/ticketing";

export function useProgramme() {
  const [now, setNow] = useState(Date.now);
  const query = useQuery({
    queryKey: ["events", "programme"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("events")
        .select("id,title,description,starts_at,location,capacity,published,test_only")
        .eq("published", true)
        .eq("test_only", false)
        .order("starts_at");
      if (error) throw error;
      return (data ?? []) as EventRow[];
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  });
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);
  return { ...query, items: programme(query.data, now) };
}

const key = "stan.agenda.v1";
function read() {
  try {
    return localStorage.getItem(key) ?? "[]";
  } catch {
    return "[]";
  }
}
function subscribe(sync: () => void) {
  window.addEventListener("storage", sync);
  window.addEventListener(key, sync);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener(key, sync);
  };
}
function decode(raw: string): string[] {
  try {
    const values: unknown = JSON.parse(raw);
    if (Array.isArray(values)) return values.filter((value) => typeof value === "string");
  } catch {
    /* discard corrupt preferences */
  }
  return [];
}
export function useSavedDates() {
  const raw = useSyncExternalStore(subscribe, read, () => "[]");
  function toggle(item: AgendaItem) {
    const ids = new Set(decode(read()));
    let removing = ids.delete(item.id);
    if (item.planId && ids.delete(item.planId)) removing = true;
    if (!removing) ids.add(item.id);
    try {
      localStorage.setItem(key, JSON.stringify([...ids]));
      window.dispatchEvent(new Event(key));
      toast.success(removing ? "Retiré de tes favoris." : "Ajouté à tes favoris sur cet appareil.");
    } catch {
      toast.error("Cet appareil ne permet pas d’enregistrer tes favoris.");
    }
  }
  return { saved: decode(raw), toggle };
}
