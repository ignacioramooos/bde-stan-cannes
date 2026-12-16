import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { ScanLine } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ModuleShell } from "@/components/bde/ModuleShell";
import { AdminDashboard, ExportManager } from "@/components/bde/admin/AdminDashboard";
import { AccountsManager } from "@/components/bde/admin/AccountsManager";
import { EventsAdmin, ShopAdmin } from "@/components/bde/admin/TicketingAdmin";
import { AdminPollManager } from "@/components/bde/polls/AdminPollManager";
import { RadarChartWidget } from "@/components/bde/radar/RadarChartWidget";
import { OlympiadesAdmin } from "@/components/bde/olympiades/OlympiadesAdmin";
import { supabase } from "@/lib/supabase";
import { CheckinsAdmin } from "@/components/bde/admin/CheckinsAdmin";
import { FormsAdmin } from "@/components/bde/admin/FormsAdmin";
import { BirthdaysAdmin } from "@/components/bde/admin/BirthdaysAdmin";

export const Route = createFileRoute("/admin")({
  staticData: { sitemap: false },
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } => {
    const t = search["tab"];
    return TABS.some(([id]) => id === t) ? { tab: t as Tab } : {};
  },
  ssr: false,
  beforeLoad: async () => {
    if (!supabase) throw redirect({ to: "/connexion" });
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/connexion" });
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: data.user.id,
      _role: "admin",
    });
    if (isAdmin !== true) throw redirect({ to: "/" });
  },
  head: () => ({
    meta: [
      { title: "Espace admin · BDE Stan Cannes" },
      {
        name: "description",
        content: "Pilotage du BDE : Olympiades 2A, formulaires, comptes, votes et exports.",
      },
      { property: "og:title", content: "Espace admin · BDE Stan Cannes" },
      {
        property: "og:description",
        content: "Pilotage du BDE : Olympiades 2A, formulaires, comptes, votes et exports.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminPage,
});

const TABS = [
  ["apercu", "Aperçu"],
  ["comptes", "Comptes"],
  ["anniversaires", "Anniversaires"],
  ["olympiades", "Olympiades"],
  ["formulaires", "Formulaires"],
  ["sondages", "Sondages"],
  ["billetterie", "Billetterie"],
  ["entrees", "Entrées (live)"],
  ["boutique", "Boutique"],
  ["exports", "Exports"],
] as const;
type Tab = (typeof TABS)[number][0];

function AdminPage() {
  const { tab = "apercu" } = Route.useSearch();
  const navigate = useNavigate({ from: "/admin" });
  return (
    <ModuleShell
      title="Espace BDE"
      aside={
        <Link
          to="/admin/scanner"
          className="press inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground shadow-2xs hover:bg-primary/90"
        >
          <ScanLine className="size-4" />
          Ouvrir le scanner
        </Link>
      }
    >
      <Tabs
        value={tab}
        onValueChange={(v) => navigate({ search: { tab: v as Tab }, replace: true })}
        className="min-w-0"
      >
        <select
          aria-label="Rubrique du bureau"
          className="h-11 w-full rounded-xl border px-3 bg-card font-medium sm:hidden"
          value={tab}
          onChange={(e) => void navigate({ search: { tab: e.target.value as Tab }, replace: true })}
        >
          {TABS.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <TabsList className="hidden sm:flex h-auto w-full justify-start gap-1 overflow-x-auto rounded-none border-b border-border bg-transparent p-0 [scrollbar-width:none]">
          {TABS.map(([id, label]) => (
            <TabsTrigger
              key={id}
              value={id}
              className="relative shrink-0 rounded-none border-0 bg-transparent px-3 py-3 text-sm text-muted-foreground shadow-none data-[state=active]:bg-transparent data-[state=active]:font-medium data-[state=active]:text-foreground data-[state=active]:shadow-none data-[state=active]:after:absolute data-[state=active]:after:inset-x-3 data-[state=active]:after:-bottom-px data-[state=active]:after:h-0.5 data-[state=active]:after:rounded-full data-[state=active]:after:bg-primary"
            >
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="pt-6">
          <TabsContent value="apercu" className="space-y-16">
            <AdminDashboard />
            <section>
              <h2 className="mb-6 text-2xl font-semibold tracking-tight">Radar de bien-être</h2>
              <RadarChartWidget />
            </section>
          </TabsContent>
          <TabsContent value="comptes">
            <AccountsManager />
          </TabsContent>
          <TabsContent value="anniversaires">
            <BirthdaysAdmin />
          </TabsContent>
          <TabsContent value="olympiades">
            <OlympiadesAdmin />
          </TabsContent>
          <TabsContent value="formulaires">
            <FormsAdmin />
          </TabsContent>
          <TabsContent value="sondages">
            <AdminPollManager />
          </TabsContent>
          <TabsContent value="billetterie">
            <EventsAdmin />
          </TabsContent>
          <TabsContent value="entrees">
            <CheckinsAdmin />
          </TabsContent>
          <TabsContent value="boutique">
            <ShopAdmin />
          </TabsContent>
          <TabsContent value="exports">
            <ExportManager />
          </TabsContent>
        </div>
      </Tabs>
    </ModuleShell>
  );
}
