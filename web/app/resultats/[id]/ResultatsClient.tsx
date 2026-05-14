"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { humanize, humanizeParagraphs } from "@/src/lib/humanizer";

interface FormeJuridique {
  code: string;
  nom: string;
  eligible: boolean;
  raison_ineligibilite?: string;
  score: number;
}

interface SimulationResultat {
  id: string;
  status: "ok" | "incomplet" | "erreur";
  message?: string;
  forme_recommandee?: FormeJuridique;
  formes_alternatives?: FormeJuridique[];
  risques: string[];
  avertissements_legaux: string[];
  explication_ia?: string;
  disclaimer: string;
  created_at?: string;
}

export default function ResultatsClient({ id }: { id: string }) {
  const [data, setData] = useState<SimulationResultat | null>(null);
  const [loading, setLoading] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    async function charger() {
      try {
        const res = await fetch(`/api/simulate/${id}`);
        if (res.status === 404) {
          setErreur("Simulation introuvable.");
          return;
        }
        if (!res.ok) {
          setErreur("Impossible de charger les resultats.");
          return;
        }
        const json: SimulationResultat = await res.json();
        setData(json);
      } catch {
        setErreur("Erreur reseau.");
      } finally {
        setLoading(false);
      }
    }
    charger();
  }, [id]);

  if (loading) {
    return (
      <main className="page-shell">
        <p style={{ color: "var(--cm-muted)" }}>Chargement des resultats...</p>
      </main>
    );
  }

  if (erreur || !data) {
    return (
      <main className="page-shell">
        <p className="alert-error">{erreur ?? "Resultat indisponible."}</p>
        <Link href="/simulateur" className="btn-primary">
          Nouvelle simulation
        </Link>
      </main>
    );
  }

  if (data.status === "erreur" || data.status === "incomplet") {
    return (
      <main className="page-shell">
        <p>{humanize(data.message ?? "Aucune forme juridique eligible trouvee.")}</p>
        <Link href="/simulateur" className="btn-primary" style={{ marginTop: "1rem" }}>
          Nouvelle simulation
        </Link>
      </main>
    );
  }

  const {
    forme_recommandee,
    formes_alternatives,
    risques,
    avertissements_legaux,
    explication_ia,
    disclaimer,
  } = data;

  return (
    <main className="page-shell">
      <h1 className="section-title">Resultats de la simulation</h1>

      {forme_recommandee && (
        <section className="form-card" style={{ marginBottom: "1rem" }}>
          <p className="form-label">Forme recommandee</p>
          <h2 style={{ margin: "0.2rem 0" }}>
            {forme_recommandee.code} - {humanize(forme_recommandee.nom)}
          </h2>
          <p style={{ color: "var(--cm-muted)" }}>Score : {forme_recommandee.score}/100</p>
        </section>
      )}

      {formes_alternatives && formes_alternatives.length > 0 && (
        <section className="form-card" style={{ marginBottom: "1rem" }}>
          <p className="form-label">Autres formes etudiees</p>
          <div className="proc-list">
            {formes_alternatives.map((forme) => (
              <div key={forme.code} className="detail-row">
                <span>
                  <strong>{forme.code}</strong> - {humanize(forme.nom)}
                </span>
                <span style={{ color: "var(--cm-muted)" }}>
                  {forme.eligible
                    ? `Score ${forme.score}/100`
                    : humanize(forme.raison_ineligibilite ?? "Non eligible")}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {risques.length > 0 && (
        <section className="form-card" style={{ marginBottom: "1rem" }}>
          <p className="form-label">Points de vigilance</p>
          <ul>
            {risques.map((risque, i) => (
              <li key={i}>{humanize(risque)}</li>
            ))}
          </ul>
        </section>
      )}

      {avertissements_legaux.length > 0 && (
        <section className="form-card" style={{ marginBottom: "1rem" }}>
          <p className="form-label">Avertissements</p>
          <ul>
            {avertissements_legaux.map((avertissement, i) => (
              <li key={i}>{humanize(avertissement)}</li>
            ))}
          </ul>
        </section>
      )}

      {explication_ia && (
        <section className="ai-block" style={{ marginBottom: "1rem" }}>
          <p className="form-label">Lecture simplifiee</p>
          <div>{humanizeParagraphs(explication_ia)}</div>
          <p style={{ fontSize: "0.82rem", color: "var(--cm-muted)", marginTop: "0.8rem" }}>
            {humanize(disclaimer)}
          </p>
        </section>
      )}

      <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
        <Link href="/simulateur" className="btn-primary">
          Nouvelle simulation
        </Link>
        <Link href="/procedures" className="btn-secondary">
          Voir les procedures administratives
        </Link>
      </div>
    </main>
  );
}
