import Link from "next/link";
import { fetchEregulations } from "@/src/lib/eregulations";

interface Procedure {
  id: number;
  titre: string;
  domaine?: string;
  ville?: string;
  ville_nom?: string;
  delai?: string;
  cout?: string;
}

export default async function ProceduresPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; ville?: string; page?: string }>;
}) {
  const params = await searchParams;
  const page = params.page ?? "1";
  const query = new URLSearchParams({ page, limit: "20" });
  if (params.q) query.set("q", params.q);
  if (params.ville) query.set("ville", params.ville);

  const path = params.q ? `/search?${query}` : `/procedures?${query}`;

  const { data, error } = await fetchEregulations<{
    procedures?: Procedure[];
    data?: Procedure[];
    results?: Procedure[];
    pagination?: { total?: number };
    total?: number;
  }>(path);

  const procedures = data?.procedures ?? data?.data ?? data?.results ?? [];
  const total = data?.pagination?.total ?? data?.total ?? procedures.length;

  return (
    <main className="page-shell">
      <h1 className="section-title">Procedures administratives</h1>
      <p style={{ color: "var(--cm-muted)", marginBottom: "1.25rem" }}>
        Source eRegulations Cameroun. {total} resultats.
      </p>

      <form className="form-card" style={{ marginBottom: "1.25rem" }} method="get">
        <div style={{ display: "grid", gap: "0.75rem", gridTemplateColumns: "1fr auto" }}>
          <input
            className="form-input"
            type="search"
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Rechercher une procedure..."
          />
          <button className="btn-primary" type="submit">
            Rechercher
          </button>
        </div>
      </form>

      {error && <p className="alert-error">{error}</p>}

      <div className="proc-list">
        {procedures.length === 0 ? (
          <p style={{ color: "var(--cm-muted)" }}>
            Aucune procedure trouvee. Verifiez l API sur le port 3000 et la cle
            EREGULATIONS_API_KEY.
          </p>
        ) : (
          procedures.map((p) => (
            <Link key={p.id} href={`/procedures/${p.id}`} className="proc-card">
              <div className="proc-title">{p.titre}</div>
              <div className="proc-meta">
                {(p.ville || p.ville_nom) && (
                  <span className="tag">{p.ville ?? p.ville_nom}</span>
                )}
                {p.domaine && <span className="tag">{p.domaine}</span>}
                {p.delai && <span className="tag tag-gold">{p.delai}</span>}
                {p.cout && <span className="tag">{p.cout}</span>}
              </div>
            </Link>
          ))
        )}
      </div>
    </main>
  );
}
