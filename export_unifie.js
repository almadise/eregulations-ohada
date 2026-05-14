// export_unifie.js
// Génère procedures_cameroun.json — format enrichi multi-villes pour le chatbot
// Usage : node export_unifie.js
// Prérequis : node migrate_multi_villes.js

const fs   = require('fs');
const pool = require('./pg_pool');

const OUT_JSON = 'procedures_cameroun.json';
const OUT_CSV  = 'procedures_cameroun.csv';

async function main() {
  // ─── 1. Toutes les procédures ────────────────────────────────────────────────

  const proceduresRes = await pool.query(`
    SELECT p.*, v.code AS ville_code, v.nom AS ville_nom, v.url_base
    FROM procedures p
    JOIN villes v ON v.id = p.ville_fk
    ORDER BY p.domaine, p.titre, v.nom
  `);

  // ─── 2. Vérifier si mises_a_jour existe ──────────────────────────────────────

  const majCheck = await pool.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'mises_a_jour'
  `);
  const hasMaj = majCheck.rows.length > 0;

  // ─── 3. Assembler ────────────────────────────────────────────────────────────

  const output = [];

  for (const p of proceduresRes.rows) {
    const etapesRes = await pool.query(
      'SELECT * FROM etapes WHERE procedure_fk = $1 ORDER BY numero',
      [p.id]
    );
    const docsRes = await pool.query(
      'SELECT * FROM documents WHERE procedure_fk = $1',
      [p.id]
    );
    const mises_a_jour = hasMaj
      ? (await pool.query(
          `SELECT m.*, tl.article, tl.source, tl.date_entree_vigueur
           FROM mises_a_jour m
           JOIN textes_legaux tl ON tl.id = m.texte_legal_fk
           WHERE m.procedure_fk = $1`,
          [p.id]
        )).rows
      : [];

    output.push({
      id:             p.id,
      ville:          p.ville_nom,
      ville_code:     p.ville_code,
      titre:          p.titre,
      domaine:        p.domaine,
      description:    p.description,
      administration: p.administration,
      delai:          p.delai,
      cout:           p.cout,
      base_juridique: p.base_juridique,
      url:            p.url_base && p.url ? `${p.url_base}${p.url}?l=fr` : null,
      etapes: etapesRes.rows.map(e => ({
        numero:      e.numero,
        titre:       e.titre_etape,
        description: e.description_etape,
        institution: e.institution,
        duree:       e.duree_etape,
        cout:        e.cout_etape,
      })),
      documents: docsRes.rows.map(d => ({
        nom:        d.nom_document,
        obligatoire: d.obligatoire === 1,
      })),
      has_update_lf2026:   mises_a_jour.length > 0,
      mises_a_jour_lf2026: mises_a_jour.map(m => ({
        article:         m.article,
        type:            m.type_changement,
        ancienne_valeur: m.ancienne_valeur,
        nouvelle_valeur: m.nouvelle_valeur,
        note:            m.note,
        date_vigueur:    m.date_entree_vigueur,
      })),
    });
  }

  // ─── 4. Grouper par domaine ──────────────────────────────────────────────────

  const parDomaine = output.reduce((acc, p) => {
    if (!acc[p.domaine]) acc[p.domaine] = [];
    acc[p.domaine].push(p);
    return acc;
  }, {});

  // ─── 5. Comparatif par procédure + ville ────────────────────────────────────

  const titresUniques = [...new Set(output.map(p => p.titre))];
  const comparatif = titresUniques
    .map(titre => {
      const versions = output.filter(p => p.titre === titre);
      return {
        titre,
        domaine:  versions[0]?.domaine,
        versions: versions.map(v => ({
          ville:          v.ville,
          delai:          v.delai,
          cout:           v.cout,
          administration: v.administration,
          nb_etapes:      v.etapes.length,
          nb_documents:   v.documents.length,
          has_update:     v.has_update_lf2026,
        })),
      };
    })
    .filter(c => c.versions.length > 1);

  // ─── 6. Sauvegarder ──────────────────────────────────────────────────────────

  const finalOutput = {
    meta: {
      date_export:   new Date().toISOString(),
      total:         output.length,
      villes:        [...new Set(output.map(p => p.ville))],
      avec_update:   output.filter(p => p.has_update_lf2026).length,
    },
    par_domaine: parDomaine,
    comparatif,
  };

  fs.writeFileSync(OUT_JSON, JSON.stringify(finalOutput, null, 0), 'utf-8');
  const tailleKo = (fs.statSync(OUT_JSON).size / 1024).toFixed(1);
  console.log(`✅ JSON exporté : ${OUT_JSON} (${tailleKo} Ko)`);

  // ─── 7. CSV comparatif ──────────────────────────────────────────────────────

  const bom = '\uFEFF';
  const header = ['titre','domaine','ville','delai','cout','administration','nb_etapes','nb_documents','update_lf2026','url'].join(';');
  const lignes = output.map(p => [
    `"${(p.titre||'').replace(/"/g,'""')}"`,
    `"${(p.domaine||'').replace(/"/g,'""')}"`,
    `"${p.ville}"`,
    `"${(p.delai||'').replace(/"/g,'""')}"`,
    `"${(p.cout||'').replace(/"/g,'""')}"`,
    `"${(p.administration||'').replace(/"/g,'""')}"`,
    p.etapes.length,
    p.documents.length,
    p.has_update_lf2026 ? 'OUI' : 'NON',
    `"${(p.url||'').replace(/"/g,'""')}"`,
  ].join(';'));

  fs.writeFileSync(OUT_CSV, bom + [header, ...lignes].join('\n'), 'utf-8');
  console.log(`✅ CSV exporté  : ${OUT_CSV}`);

  // ─── 8. Rapport ─────────────────────────────────────────────────────────────

  console.log('\n' + '='.repeat(55));
  console.log('📊 EXPORT UNIFIÉ — RÉSUMÉ');
  console.log('='.repeat(55));
  console.log(`Total procédures      : ${output.length}`);
  console.log(`Villes couvertes      : ${finalOutput.meta.villes.join(', ')}`);
  console.log(`Avec update LF 2026   : ${finalOutput.meta.avec_update}`);
  console.log(`Procédures comparables: ${comparatif.length} (présentes dans 2+ villes)`);
  console.log('\nPar domaine :');
  for (const [dom, procs] of Object.entries(parDomaine)) {
    console.log(`  ${dom}: ${procs.length}`);
  }
}

main()
  .catch(err => {
    console.error('❌', err.message);
    process.exit(1);
  })
  .finally(() => pool.end());
