import Link from "next/link";
import { humanize } from "@/src/lib/humanizer";
import { fetchEregulations } from "@/src/lib/eregulations";

interface Etape {
  numero?: number;
  titre_etape?: string;
  titre?: string;
  description_etape?: string;
  institution?: string;
  duree_etape?: string;
  cout_etape?: string;
}

export default async function ProcedureDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { data: p } = await fetchEregulations<Record<string, unknown>>(
    `/procedures/${id}`
  );

  if (!p?.titre) {
    return (
      <main className="page-shell">
        <p className="alert-error">Procedure introuvable.</p>
        <Link href="/procedures" className="btn-secondary">
          Retour a la liste
        </Link>
      </main>
    );
  }

  const etapes = (p.etapes as Etape[] | undefined) ?? [];

  return (
    <main className="page-shell">
      <Link href="/procedures" className="btn-secondary" style={{ marginBottom: "1rem" }}>
        Retour aux procedures
      </Link>

      <h1 className="section-title">{humanize(String(p.titre))}</h1>
      <p style={{ color: "var(--cm-muted)", marginBottom: "1.5rem" }}>
        {[p.ville, p.domaine].filter(Boolean).join(" / ")}
      </p>

      <section className="form-card detail-grid" style={{ marginBottom: "1.25rem" }}>
        {(
          [
            ["Administration", p.administration],
            ["Delai", p.delai],
            ["Cout", p.cout],
            ["Base juridique", p.base_juridique],
          ] as const
        )
          .filter(([, v]) => v)
          .map(([label, value]) => (
            <div className="detail-row" key={label}>
              <span>{label}</span>
              <span>{humanize(String(value))}</span>
            </div>
          ))}
      </section>

      {typeof p.description === "string" && p.description && (
        <section className="form-card" style={{ marginBottom: "1.25rem" }}>
          <p style={{ lineHeight: 1.7 }}>{humanize(p.description)}</p>
        </section>
      )}

      {etapes.length > 0 && (
        <section>
          <h2 className="section-title">Etapes ({etapes.length})</h2>
          <div className="proc-list">
            {etapes.map((e, i) => (
              <article key={i} className="form-card">
                <strong>
                  {e.numero ? `${e.numero}. ` : ""}
                  {humanize(e.titre_etape ?? e.titre ?? "")}
                </strong>
                {e.description_etape && (
                  <p style={{ marginTop: "0.5rem", color: "var(--cm-muted)" }}>
                    {humanize(e.description_etape)}
                  </p>
                )}
                <div className="proc-meta" style={{ marginTop: "0.6rem" }}>
                  {e.institution && <span className="tag">{humanize(e.institution)}</span>}
                  {e.duree_etape && (
                    <span className="tag tag-gold">{humanize(e.duree_etape)}</span>
                  )}
                  {e.cout_etape && <span className="tag">{humanize(e.cout_etape)}</span>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <div style={{ marginTop: "1.5rem" }}>
        <Link href="/simulateur" className="btn-primary">
          Simuler ma forme juridique
        </Link>
      </div>
    </main>
  );
}
