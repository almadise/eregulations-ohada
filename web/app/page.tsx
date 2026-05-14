import Link from "next/link";
import { fetchEregulations } from "@/src/lib/eregulations";

export default async function Home() {
  const { data: stats } = await fetchEregulations<{
    procedures?: number;
    villes?: number;
    etapes?: number;
  }>("/stats");

  return (
    <main className="page-shell">
      <section className="hero">
        <div className="hero-copy">
          <p className="tag tag-gold" style={{ display: "inline-block", marginBottom: "0.8rem" }}>
            Cameroun / OHADA
          </p>
          <h1>Creer une entreprise avec des reperes clairs, pas des promesses floues.</h1>
          <p>
            Choisissez d abord la forme juridique adaptee a votre projet, puis parcourez
            les procedures administratives publiees sur eRegulations pour Garoua, Yaounde
            et Douala.
          </p>
          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", marginTop: "1.4rem" }}>
            <Link href="/simulateur" className="btn-primary">
              Simuler ma forme juridique
            </Link>
            <Link href="/procedures" className="btn-secondary">
              Voir les procedures
            </Link>
          </div>
        </div>

        <aside className="hero-panel" aria-label="Chiffres cles">
          <dl>
            <dt>Procedures indexees</dt>
            <dd>{stats?.procedures ?? "136"}</dd>
            <dt>Villes couvertes</dt>
            <dd>{stats?.villes ?? "3"}</dd>
            <dt>Etapes documentees</dt>
            <dd>{stats?.etapes ?? "920"}</dd>
          </dl>
        </aside>
      </section>

      <section className="card-grid">
        <Link href="/simulateur" className="action-card">
          <h2>Simulateur OHADA</h2>
          <p>
            Comparez SARL, SA, SAS et autres formes selon votre capital, vos associes
            et vos objectifs. Le moteur s appuie sur l AUSCGIE revise 2014.
          </p>
        </Link>
        <Link href="/procedures" className="action-card">
          <h2>Annuaire eRegulations</h2>
          <p>
            Delais, couts, documents et administrations pour les demarches
            administratives camerounaises.
          </p>
        </Link>
      </section>
    </main>
  );
}
