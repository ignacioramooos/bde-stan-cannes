import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { ShareResource } from "./ShareResource";
import { publicLink } from "@/lib/resource-proposal";

import { Input } from "@/components/ui/input";
import { useResources } from "@/hooks/use-bde-data";
import { subjects, tracks, type Resource, type Subject, type Track } from "@/lib/bde-modules-mock";

function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`press rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
        active
          ? "border-primary bg-primary text-primary-foreground shadow-2xs"
          : "border-border/80 bg-background/50 text-foreground hover:border-border hover:bg-muted"
      }`}
    >
      {children}
    </button>
  );
}

export function ResourceFilters({
  track,
  subject,
  onTrack,
  onSubject,
}: {
  track: Track | null;
  subject: Subject | null;
  onTrack: (t: Track | null) => void;
  onSubject: (s: Subject | null) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-sm text-muted-foreground">Filière</p>
        <div className="flex flex-wrap gap-1.5">
          <Pill active={!track} onClick={() => onTrack(null)}>
            Toutes
          </Pill>
          {tracks.map((t) => (
            <Pill key={t} active={track === t} onClick={() => onTrack(t)}>
              {t}
            </Pill>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm text-muted-foreground">Matière</p>
        <div className="flex flex-wrap gap-1.5">
          <Pill active={!subject} onClick={() => onSubject(null)}>
            Toutes
          </Pill>
          {subjects.map((s) => (
            <Pill key={s} active={subject === s} onClick={() => onSubject(s)}>
              {s}
            </Pill>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ResourceList({ resources }: { resources: Resource[] }) {
  return (
    <ul className="divide-y border-y">
      {resources.map((r) => (
        <li key={r.id}>
          <a
            href={r.url}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-4 py-5 hover:text-primary"
          >
            <div className="min-w-0 mr-auto">
              <h3 className="font-bold text-lg">{r.name}</h3>
              <p className="text-sm text-muted-foreground">
                {[r.track, r.subject, r.uploadedBy, r.date].filter(Boolean).join(" · ")}
              </p>
            </div>
            <ArrowUpRight className="shrink-0" />
          </a>
        </li>
      ))}
    </ul>
  );
}

export function ResourceHub() {
  const { data = [], isLoading, isError, refetch } = useResources();
  const [q, setQ] = useState("");
  const [track, setTrack] = useState<Track | null>(null);
  const [subject, setSubject] = useState<Subject | null>(null);
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const matches = (s: string) => norm(s).includes(norm(q.trim()));
  const filtered = data.filter(
    (r) =>
      publicLink(r.url) &&
      (!track || r.track === track) &&
      (!subject || r.subject === subject) &&
      matches([r.name, r.track, r.subject].join(" ")),
  );
  const showMath =
    (!track || track === "MPSI") &&
    (!subject || subject === "Mathématiques") &&
    matches("MPSI Mathématiques Foro Agora Maths");
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-4 justify-between">
        <Input
          type="search"
          placeholder="Rechercher une fiche, une matière…"
          aria-label="Rechercher une fiche"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="max-w-md bg-card h-11"
        />
        <ShareResource />
      </div>
      <ResourceFilters track={track} subject={subject} onTrack={setTrack} onSubject={setSubject} />
      {showMath ? (
        <a
          href="https://foroagora.org/maths"
          target="_blank"
          rel="noreferrer"
          className="press group flex flex-wrap items-end justify-between gap-6 rounded-xl bg-foreground px-8 py-10 text-background"
        >
          <div>
            <p className="text-sm opacity-70">MPSI · Mathématiques</p>
            <p className="mt-2 text-3xl font-semibold tracking-tight">Foro Agora Maths</p>
            <p className="mt-2 max-w-[50ch] opacity-80">
              Exercices, cours et entraide en mathématiques pour la MPSI.
            </p>
          </div>
          <span className="text-sm font-medium underline underline-offset-4 transition-transform group-hover:translate-x-0.5">
            foroagora.org/maths ↗
          </span>
        </a>
      ) : null}
      {isLoading ? (
        <p>Chargement des fiches…</p>
      ) : isError ? (
        <p>
          Fiches indisponibles.{" "}
          <button className="underline" onClick={() => void refetch()}>
            Réessayer
          </button>
        </p>
      ) : filtered.length ? (
        <ResourceList resources={filtered} />
      ) : (
        !showMath && (
          <p>
            Aucune fiche pour cette recherche.{" "}
            <button
              className="underline"
              onClick={() => {
                setQ("");
                setTrack(null);
                setSubject(null);
              }}
            >
              Tout afficher
            </button>
          </p>
        )
      )}
    </div>
  );
}
