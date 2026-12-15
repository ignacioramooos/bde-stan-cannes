import { createFileRoute, Link } from "@tanstack/react-router";
import React, { useState } from "react";
import { toast } from "sonner";
import { SiteFooter, SiteHeader } from "@/components/bde/SiteHeader";
import { useAuth } from "@/lib/auth";
import { tracks } from "@/lib/bde-modules-mock";
import { PullPromoForm } from "@/components/bde/forms/PullPromoForm";
import {
  FILIERES_2A,
  SPORTS_META,
  submitOlympiadesForm,
  type Filiere2ACode,
  type OlympiadesSportCode,
} from "@/lib/olympiades";

export const Route = createFileRoute("/formulaires/$slug")({
  staticData: { sitemap: false },
  head: ({ params }) => {
    const s = params.slug.toLowerCase();
    const t = PULL_SLUGS.includes(s)
      ? "Pull de promo"
      : CAPTAIN_SLUGS.includes(s)
        ? "Inscris ton équipe · Olympiades 2A"
        : VOLUNTEER_SLUGS.includes(s)
          ? "Bénévoles · Olympiades 2A"
          : `Formulaire ${params.slug}`;
    return {
      meta: [
        { title: `${t} · BDE Stan Cannes` },
        {
          name: "description",
          content: "Formulaire rapide du BDE Stanislas Cannes, sans connexion.",
        },
        { property: "og:title", content: t },
        {
          property: "og:description",
          content: "Formulaire rapide du BDE Stanislas Cannes, sans connexion.",
        },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: DirectFormPage,
});

const VOLUNTEER_SLUGS = ["benevoles", "olympiades-2a-benevoles", "benevolat"];
const CAPTAIN_SLUGS = ["capitaines", "olympiades-2a-capitaines", "equipes-2a"];
const PULL_SLUGS = ["pull-promo", "pull", "pulls"];

function DirectFormPage() {
  const { slug } = Route.useParams();
  const s = slug.toLowerCase();
  const isPull = PULL_SLUGS.includes(s);
  const isOlympiades = CAPTAIN_SLUGS.includes(s) || VOLUNTEER_SLUGS.includes(s);
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-5 pb-24 pt-12 sm:pt-16">
        {isPull ? (
          <PullPromoForm />
        ) : isOlympiades ? (
          <div className="space-y-6 py-10">
            <h1 className="font-heading text-4xl sm:text-5xl">Les Olympiades 2A sont terminées</h1>
            <p className="text-lg text-muted-foreground">
              Ce formulaire est fermé. Merci à toutes les équipes et aux bénévoles !
            </p>
            <Link
              to="/evenements"
              hash="olympiades-resultats"
              className="press inline-flex h-12 items-center rounded-full bg-foreground px-6 text-base font-medium text-background"
            >
              Voir les résultats
            </Link>
          </div>
        ) : (
          <GenericForm />
        )}
      </main>
      <SiteFooter />
    </div>
  );
}

const POSTES = [
  "Arbitre de basket (14h00 – 15h30)",
  "Arbitre de foot (15h45 – 16h45)",
  "Arbitre de volley (16h45 – 17h45)",
  "Juge du tir à la corde (17h45 – 18h15)",
  "Table de marque (toute la journée · saisie scores)",
  "Accueil, pointage & chronométrage Relais (13h30 – 14h00)",
];
const SHIFTS = [
  "Toute la journée (13h30 – 19h00)",
  "Début d'après-midi : Accueil, Relais & Basket (13h30 – 15h30)",
  "Milieu d'après-midi : Foot & Volley (15h45 – 17h45)",
  "Fin d'après-midi : Tir à la corde, comptage & remise des prix (17h45 – 19h00)",
];
const inputCls =
  "h-12 w-full rounded-xl border border-input bg-background px-4 text-base outline-none focus:border-foreground";

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-base font-medium">
        {label}
      </label>
      {children}
      {error && <p className="mt-1.5 text-sm text-primary">{error}</p>}
    </div>
  );
}

function GenericForm() {
  const { slug } = Route.useParams();
  const { session, profile } = useAuth();
  const s = slug.toLowerCase();
  const isCaptain = CAPTAIN_SLUGS.includes(s);
  const isVolunteer = VOLUNTEER_SLUGS.includes(s);

  const [firstName, setFirstName] = useState(profile?.first_name ?? "");
  const [lastName, setLastName] = useState(profile?.last_name ?? "");
  const [classTrack, setClassTrack] = useState(profile?.class_track ?? "MPSI");
  const [phone, setPhone] = useState("");
  const [choice1, setChoice1] = useState<string>(POSTES[0]!);
  const [shift, setShift] = useState<string>(SHIFTS[0]!);
  const [notes, setNotes] = useState("");

  const [filiere, setFiliere] = useState<Filiere2ACode | "">("");
  const [sport, setSport] = useState<OlympiadesSportCode | "relais" | "">("");
  const [captainName, setCaptainName] = useState(
    profile ? `${profile.first_name ?? ""} ${profile.last_name ?? ""}`.trim() : "",
  );
  const [team, setTeam] = useState("");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const validate = () => {
    const e: Record<string, string> = {};
    const tel = phone.replace(/[\s.-]/g, "");
    if (!/^\+?\d{9,13}$/.test(tel))
      e["phone"] = "Mets un numéro de téléphone valide, ex. 06 12 34 56 78.";
    if (isCaptain) {
      if (!filiere) e["filiere"] = "Choisis ta classe.";
      if (!sport) e["sport"] = "Choisis le sport.";
      if (!captainName.trim()) e["captainName"] = "Écris le nom du capitaine.";
    } else {
      if (!firstName.trim()) e["firstName"] = "Écris ton prénom.";
      if (!lastName.trim()) e["lastName"] = "Écris ton nom.";
      if (!isVolunteer && !notes.trim()) e["notes"] = "Écris ta réponse.";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!validate()) {
      toast.error("Il manque une information, regarde en rouge.");
      return;
    }
    setSubmitting(true);
    try {
      if (isCaptain) {
        await submitOlympiadesForm(
          "olympiades-2a-capitaines",
          {
            createdAt: new Date().toISOString(),
            filiere,
            sport,
            captainName: captainName.trim().slice(0, 120),
            captainPhone: phone.trim().slice(0, 30),
            players: team.trim().slice(0, 2000),
          },
          session?.user.id ?? null,
        );
      } else {
        await submitOlympiadesForm(
          isVolunteer ? "olympiades-2a-benevoles" : s,
          {
            createdAt: new Date().toISOString(),
            firstName: firstName.trim().slice(0, 80),
            lastName: lastName.trim().slice(0, 80),
            classTrack,
            phone: phone.trim().slice(0, 30),
            ...(isVolunteer ? { choice1, shift } : {}),
            notes: notes.trim().slice(0, 1000),
          },
          session?.user.id ?? null,
        );
      }
      setSubmitted(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "L'envoi a échoué. Réessaie.");
    } finally {
      setSubmitting(false);
    }
  };

  const title = isCaptain
    ? "Inscris ton équipe"
    : isVolunteer
      ? "Deviens bénévole"
      : `Formulaire BDE`;
  const intro = isCaptain
    ? "Olympiades 2A (facultatif : équipes appelées au micro sur place). Un seul formulaire par classe si vous souhaitez déclarer vos équipes à l'avance."
    : isVolunteer
      ? "Olympiades 2A. Aide-nous à arbitrer ou à l'accueil. Ça prend une minute, sans compte."
      : "Formulaire rapide du BDE Stanislas Cannes, sans compte.";
  const filiereLabel = filiere;
  const sportLabel = SPORTS_META.find((sp) => sp.code === sport)?.label ?? sport;

  return (
    <>
      {submitted ? (
        <div className="space-y-6 py-10">
          <h1 className="font-heading text-4xl sm:text-5xl">
            {isCaptain
              ? `Équipe ${filiereLabel} inscrite en ${sportLabel} !`
              : "C'est noté, merci !"}
          </h1>
          <p className="text-lg text-muted-foreground">
            {isCaptain
              ? `Le BDE a bien reçu l'équipe. Capitaine : ${captainName}.`
              : isVolunteer
                ? `Rendez-vous à 13h30 au Complexe Sportif Stanislas pour le brief (fin impérative à 19h00). Poste : ${choice1}.`
                : "Le BDE a bien reçu ta réponse."}
          </p>
          <Link
            to="/evenements"
            className="press inline-flex h-12 items-center rounded-full bg-foreground px-6 text-base font-medium text-background"
          >
            Voir les Olympiades
          </Link>
        </div>
      ) : (
        <>
          <h1 className="text-balance font-heading text-4xl sm:text-6xl">{title}</h1>
          <p className="mt-4 max-w-[55ch] text-lg text-muted-foreground">{intro}</p>

          <form onSubmit={handleSubmit} noValidate className="mt-10 space-y-6">
            {isCaptain ? (
              <>
                <Field id="cap-cls" label="Classe (2e année)" error={errors["filiere"]}>
                  <select
                    id="cap-cls"
                    className={inputCls}
                    value={filiere}
                    onChange={(e) => setFiliere(e.target.value as Filiere2ACode)}
                  >
                    <option value="">Choisir…</option>
                    {FILIERES_2A.map((f) => (
                      <option key={f.code} value={f.code}>
                        {f.code}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id="cap-sport" label="Sport" error={errors["sport"]}>
                  <select
                    id="cap-sport"
                    className={inputCls}
                    value={sport}
                    onChange={(e) => setSport(e.target.value as OlympiadesSportCode | "relais")}
                  >
                    <option value="">Choisir…</option>
                    {SPORTS_META.map((sp) => (
                      <option key={sp.code} value={sp.code}>
                        {sp.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  id="cap-name"
                  label="Capitaine (prénom et nom)"
                  error={errors["captainName"]}
                >
                  <input
                    id="cap-name"
                    className={inputCls}
                    value={captainName}
                    onChange={(e) => setCaptainName(e.target.value)}
                    placeholder="ex. Léa Martin"
                    autoComplete="name"
                  />
                </Field>
                <Field id="cap-phone" label="Téléphone du capitaine" error={errors["phone"]}>
                  <input
                    id="cap-phone"
                    type="tel"
                    inputMode="tel"
                    className={inputCls}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="ex. 06 12 34 56 78"
                    autoComplete="tel"
                  />
                </Field>
                <Field
                  id="cap-team"
                  label="Joueurs de l'équipe (un par ligne · Relais : 2F+2G dans l'ordre F-G-F-G · Corde : 4F+4G · Sports co : mixité miroir)"
                >
                  <textarea
                    id="cap-team"
                    rows={6}
                    value={team}
                    onChange={(e) => setTeam(e.target.value)}
                    placeholder={"Léa Martin\nHugo Bernard"}
                    className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base outline-none focus:border-foreground"
                  />
                </Field>
              </>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="vol-fn" label="Prénom" error={errors["firstName"]}>
                    <input
                      id="vol-fn"
                      className={inputCls}
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      autoComplete="given-name"
                    />
                  </Field>
                  <Field id="vol-ln" label="Nom" error={errors["lastName"]}>
                    <input
                      id="vol-ln"
                      className={inputCls}
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      autoComplete="family-name"
                    />
                  </Field>
                </div>
                <Field id="vol-cls" label="Classe">
                  <select
                    id="vol-cls"
                    className={inputCls}
                    value={classTrack}
                    onChange={(e) => setClassTrack(e.target.value)}
                  >
                    {tracks.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                    <option value="Bureau BDE">Bureau BDE</option>
                  </select>
                </Field>
                <Field id="vol-tel" label="Téléphone" error={errors["phone"]}>
                  <input
                    id="vol-tel"
                    type="tel"
                    inputMode="tel"
                    className={inputCls}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="ex. 06 12 34 56 78"
                    autoComplete="tel"
                  />
                </Field>
                {isVolunteer && (
                  <>
                    <Field id="vol-c1" label="Poste souhaité">
                      <select
                        id="vol-c1"
                        className={inputCls}
                        value={choice1}
                        onChange={(e) => setChoice1(e.target.value)}
                      >
                        {POSTES.map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </Field>
                    <Field id="vol-shift" label="Disponibilité">
                      <select
                        id="vol-shift"
                        className={inputCls}
                        value={shift}
                        onChange={(e) => setShift(e.target.value)}
                      >
                        {SHIFTS.map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </Field>
                  </>
                )}
                <Field
                  id="vol-notes"
                  label={isVolunteer ? "Une remarque ? (facultatif)" : "Ta réponse"}
                  error={errors["notes"]}
                >
                  <input
                    id="vol-notes"
                    className={inputCls}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={isVolunteer ? "ex. j'ai un sifflet" : "Ta réponse"}
                  />
                </Field>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="press h-14 w-full rounded-full bg-foreground px-6 text-lg font-medium text-background disabled:opacity-50"
            >
              {submitting
                ? "Envoi…"
                : isCaptain
                  ? "Inscrire mon équipe"
                  : isVolunteer
                    ? "Je m'inscris"
                    : "Envoyer"}
            </button>
          </form>
        </>
      )}
    </>
  );
}
