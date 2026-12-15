import { ModuleShell } from "@/components/bde/ModuleShell";

export type LegalSection = { title: string; body: string[] };

export function LegalPage({
  title,
  intro,
  sections,
}: {
  title: string;
  intro: string;
  sections: LegalSection[];
}) {
  return (
    <ModuleShell index="§" eyebrow="Informations légales" title={title} intro={intro}>
      <div className="max-w-2xl space-y-8">
        {sections.map((s, i) => (
          <section key={s.title} className="border-t border-border pt-4">
            <h2 className="font-display text-xl">
              {i + 1}. {s.title}
            </h2>
            {s.body.map((p) => (
              <p key={p} className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {p}
              </p>
            ))}
          </section>
        ))}
        <p className="text-xs text-muted-foreground">Dernière mise à jour : 7 octobre 2026</p>
      </div>
    </ModuleShell>
  );
}
