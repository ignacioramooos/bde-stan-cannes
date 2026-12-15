import React, { useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { submitOlympiadesForm } from "@/lib/olympiades";
import { PULL_CLASSES, PULL_PROMO_FORM_ID, PULL_SIZES, validatePullOrder } from "@/lib/pull-promo";
import { appendPullToSheet } from "@/lib/pull-promo.functions";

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

export function PullPromoForm() {
  const { session, profile } = useAuth();
  const toSheet = useServerFn(appendPullToSheet);
  const [classTrack, setClassTrack] = useState("");
  const [lastName, setLastName] = useState(profile?.last_name ?? "");
  const [firstName, setFirstName] = useState(profile?.first_name ?? "");
  const [size, setSize] = useState("");
  const [word, setWord] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const onSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const order = {
      classTrack,
      lastName: lastName.trim(),
      firstName: firstName.trim(),
      size,
      word: word.trim(),
    };
    const e = validatePullOrder(order);
    setErrors(e);
    if (Object.keys(e).length) {
      toast.error("Il manque une information, regarde en rouge.");
      return;
    }
    setSubmitting(true);
    try {
      await submitOlympiadesForm(
        PULL_PROMO_FORM_ID,
        { createdAt: new Date().toISOString(), ...order },
        session?.user.id ?? null,
      );
      // Mirror to the Google Sheet; the order is already saved even if this fails.
      toSheet({ data: order }).catch((err) => console.error("sheet mirror", err));
      setDone(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "L'envoi a échoué. Réessaie.");
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="space-y-6 py-10">
        <h1 className="font-heading text-4xl sm:text-5xl">C'est noté, merci !</h1>
        <p className="text-lg text-muted-foreground">
          Pull {size}, avec « {word} » au dos. Le BDE te recontacte pour le paiement et le retrait.
        </p>
      </div>
    );
  }

  return (
    <>
      <h1 className="text-balance font-heading text-4xl sm:text-6xl">Pull de promo</h1>
      <form onSubmit={onSubmit} noValidate className="mt-10 space-y-6">
        <Field id="pp-cls" label="Classe" error={errors["classTrack"]}>
          <select
            id="pp-cls"
            className={inputCls}
            value={classTrack}
            onChange={(e) => setClassTrack(e.target.value)}
          >
            <option value="">Choisir…</option>
            {PULL_CLASSES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="pp-ln" label="Nom" error={errors["lastName"]}>
            <input
              id="pp-ln"
              className={inputCls}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              autoComplete="family-name"
            />
          </Field>
          <Field id="pp-fn" label="Prénom" error={errors["firstName"]}>
            <input
              id="pp-fn"
              className={inputCls}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              autoComplete="given-name"
            />
          </Field>
        </div>
        <Field id="pp-size" label="Taille" error={errors["size"]}>
          <select
            id="pp-size"
            className={inputCls}
            value={size}
            onChange={(e) => setSize(e.target.value)}
          >
            <option value="">Choisir…</option>
            {PULL_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
        <Field id="pp-word" label="Mot au dos du pull" error={errors["word"]}>
          <input
            id="pp-word"
            className={inputCls}
            value={word}
            onChange={(e) => setWord(e.target.value)}
          />
        </Field>
        <button
          type="submit"
          disabled={submitting}
          className="press h-14 w-full rounded-full bg-foreground px-6 text-lg font-medium text-background disabled:opacity-50"
        >
          {submitting ? "Envoi…" : "Envoyer ma commande"}
        </button>
      </form>
    </>
  );
}
