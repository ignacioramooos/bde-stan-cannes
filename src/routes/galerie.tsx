import { createFileRoute } from "@tanstack/react-router";
import { ModuleShell } from "@/components/bde/ModuleShell";
import { DriveGallery } from "@/components/bde/gallery/DriveGallery";
import { mockGallery } from "@/lib/bde-modules-mock";
import { EXTERNAL_ALBUMS } from "@/lib/gallery-albums";

export const Route = createFileRoute("/galerie")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "Galerie photos · BDE Stan Cannes" },
      { name: "description", content: "Les photos des soirées et événements du BDE." },
      { property: "og:title", content: "Galerie photos · BDE Stan Cannes" },
      { property: "og:description", content: "Les photos des soirées et événements du BDE." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <ModuleShell title="Galerie" intro="Les photos du BDE, directement depuis le Drive du BDE.">
      <section aria-labelledby="albums" className="mb-16">
        <h2 id="albums" className="font-heading text-2xl sm:text-3xl">
          Albums
        </h2>
        <ul className="mt-6 divide-y divide-border border-y border-border">
          {EXTERNAL_ALBUMS.map((a) => (
            <li key={a.url}>
              <a
                href={a.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-baseline justify-between gap-6 py-5"
              >
                <span>
                  <span className="block font-heading text-xl group-hover:underline">
                    {a.title}
                  </span>
                  <span className="text-sm text-muted-foreground">{a.date}</span>
                </span>
                <span className="shrink-0 text-sm text-muted-foreground">
                  Voir sur {a.source} →
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>
      <DriveGallery images={mockGallery} />
    </ModuleShell>
  ),
});
