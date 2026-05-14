"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";

type Objectif = "controle" | "croissance" | "levee_fonds";

interface FormState {
  nombre_associes: string;
  capital: string;
  activite: string;
  objectif: Objectif;
  appel_public_epargne: boolean;
}

const OBJECTIFS: { value: Objectif; label: string }[] = [
  { value: "controle", label: "Maintenir le controle" },
  { value: "croissance", label: "Croissance rapide" },
  { value: "levee_fonds", label: "Lever des fonds" },
];

export default function SimulateurPage() {
  const router = useRouter();
  const [form, setForm] = useState<FormState>({
    nombre_associes: "1",
    capital: "0",
    activite: "",
    objectif: "controle",
    appel_public_epargne: false,
  });
  const [loading, setLoading] = useState(false);
  const [erreurs, setErreurs] = useState<string[]>([]);

  function validateForm(): string[] {
    const problems: string[] = [];
    const nombreAssocies = parseInt(form.nombre_associes, 10);
    const capital = parseFloat(form.capital);
    if (!Number.isInteger(nombreAssocies) || nombreAssocies < 1) {
      problems.push("Le nombre d associes doit etre un entier superieur ou egal a 1");
    }
    if (isNaN(capital) || capital < 0) {
      problems.push("Le capital doit etre un nombre positif ou nul");
    }
    if (!form.activite.trim()) {
      problems.push("Decrivez brièvement votre activite");
    }
    return problems;
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErreurs([]);
    const problems = validateForm();
    if (problems.length > 0) {
      setErreurs(problems);
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre_associes: parseInt(form.nombre_associes, 10),
          capital: parseFloat(form.capital),
          activite: form.activite.trim(),
          objectif: form.objectif,
          appel_public_epargne: form.appel_public_epargne,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErreurs(data.errors ?? ["Une erreur est survenue."]);
        return;
      }
      if (data.status === "incomplet") {
        setErreurs([data.message ?? "Aucune forme eligible pour ce profil."]);
        return;
      }
      router.push(`/resultats/${data.id}`);
    } catch {
      setErreurs(["Impossible de joindre le serveur."]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="page-shell form-shell">
      <h1 className="section-title">Simulateur de forme juridique</h1>
      <p style={{ color: "var(--cm-muted)", marginBottom: "1.25rem" }}>
        Base sur l AUSCGIE revise 2014. Resultat indicatif, pas un avis juridique.
      </p>

      {erreurs.length > 0 && (
        <div className="alert-error" role="alert">
          <ul>
            {erreurs.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      <form onSubmit={handleSubmit} className="form-card" style={{ display: "grid", gap: "1rem" }}>
        <div>
          <label htmlFor="nombre_associes" className="form-label">
            Nombre d associes
          </label>
          <input
            id="nombre_associes"
            className="form-input"
            type="number"
            min={1}
            value={form.nombre_associes}
            onChange={(e) => setForm((f) => ({ ...f, nombre_associes: e.target.value }))}
            required
          />
        </div>

        <div>
          <label htmlFor="capital" className="form-label">
            Capital disponible (FCFA)
          </label>
          <input
            id="capital"
            className="form-input"
            type="number"
            min={0}
            value={form.capital}
            onChange={(e) => setForm((f) => ({ ...f, capital: e.target.value }))}
            required
          />
        </div>

        <div>
          <label htmlFor="activite" className="form-label">
            Activite envisagee
          </label>
          <textarea
            id="activite"
            className="form-textarea"
            value={form.activite}
            onChange={(e) => setForm((f) => ({ ...f, activite: e.target.value }))}
            rows={3}
            maxLength={500}
            placeholder="Exemple : vente de produits alimentaires en boutique de quartier"
            required
          />
        </div>

        <div>
          <label htmlFor="objectif" className="form-label">
            Objectif principal
          </label>
          <select
            id="objectif"
            className="form-select"
            value={form.objectif}
            onChange={(e) =>
              setForm((f) => ({ ...f, objectif: e.target.value as Objectif }))
            }
          >
            {OBJECTIFS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <label style={{ display: "flex", gap: "0.6rem", alignItems: "flex-start" }}>
          <input
            type="checkbox"
            checked={form.appel_public_epargne}
            onChange={(e) =>
              setForm((f) => ({ ...f, appel_public_epargne: e.target.checked }))
            }
          />
          <span>
            Appel public a l epargne envisage
            <small style={{ display: "block", color: "var(--cm-muted)" }}>
              Emission d actions ou obligations ouvertes au public
            </small>
          </span>
        </label>

        <button type="submit" className="btn-primary" disabled={loading}>
          {loading ? "Analyse en cours..." : "Lancer la simulation"}
        </button>
      </form>
    </main>
  );
}
