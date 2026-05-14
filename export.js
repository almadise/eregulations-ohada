'use strict';
/**
 * export.js — Export de la DB vers JSON et CSV
 *
 * Usage :
 *   node export.js          → procedures_full.json (compact), export.json, export.csv
 *   node export.js --json   → JSON uniquement (compact + export.json indenté)
 *   node export.js --csv    → CSV uniquement
 */

const fs   = require('fs');
const path = require('path');
const db   = require('./db');

const JSON_FILE       = path.join(__dirname, 'export.json');
const JSON_FULL_FILE  = path.join(__dirname, 'procedures_full.json');
const CSV_FILE        = path.join(__dirname, 'export.csv');

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Échappe une valeur pour CSV (RFC 4180). */
function csvVal(val) {
  if (val === null || val === undefined) return '';
  const str = String(val).replace(/\r\n/g, ' ').replace(/\n/g, ' ').replace(/\r/g, ' ');
  // Encadre de guillemets si virgule, guillemet ou retour chariot
  if (str.includes('"') || str.includes(',') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Construit une ligne CSV à partir d'un tableau de valeurs. */
const ligneCSV = (cols) => cols.map(csvVal).join(',');

const SQL_PROCEDURES_ENRICHIES = `
  SELECT
    p.*,
    STRING_AGG(DISTINCT d.nom_document, ' | ') AS documents,
    STRING_AGG(DISTINCT e.titre_etape, ' | ') AS etapes,
    CASE WHEN COUNT(m.id) > 0 THEN 1 ELSE 0 END AS has_update,
    STRING_AGG(
      m.type_changement || ':' || COALESCE(m.nouvelle_valeur, '') || ' [' || COALESCE(tl.article, '') || ']',
      ' ;; '
    ) AS updates_lf2026
  FROM procedures p
  LEFT JOIN documents d ON d.procedure_fk = p.id
  LEFT JOIN etapes e ON e.procedure_fk = p.id
  LEFT JOIN mises_a_jour m ON m.procedure_fk = p.id
  LEFT JOIN textes_legaux tl ON tl.id = m.texte_legal_fk
  GROUP BY p.id
`;

function uniqueOrdered(arr) {
  const seen = new Set();
  const out = [];
  for (const x of arr) {
    if (x && !seen.has(x)) {
      seen.add(x);
      out.push(x);
    }
  }
  return out;
}

function mapProceduresEnrichies(rows) {
  return rows.map((p) => {
    const { updates_lf2026, ...rest } = p;
    return {
      ...rest,
      documents: uniqueOrdered(p.documents ? String(p.documents).split(' | ').filter(Boolean) : []),
      etapes: uniqueOrdered(p.etapes ? String(p.etapes).split(' | ').filter(Boolean) : []),
      mises_a_jour_lf2026:
        Number(p.has_update) > 0 && updates_lf2026
          ? String(updates_lf2026)
              .split(' ;; ')
              .filter(Boolean)
              .map((u) => {
                const i = u.indexOf(':');
                if (i === -1) return { type: 'autre', detail: u };
                return { type: u.slice(0, i), detail: u.slice(i + 1) };
              })
          : [],
    };
  });
}

// ── Export JSON ───────────────────────────────────────────────────────────────

async function exportJSON() {
  await db.init();

  let outputEnrichi;
  try {
    const rows = await db.queryAll(SQL_PROCEDURES_ENRICHIES);
    outputEnrichi = mapProceduresEnrichies(rows);
  } catch (err) {
    if (String(err.message || err).includes('does not exist') || String(err.code) === '42P01') {
      console.warn(
        '[EXPORT] Tables LF 2026 introuvables (mises_a_jour / textes_legaux). Lancez npm run migrate. Export compact sans flags.'
      );
      const procedures = await db.getAllProceduresCompletes();
      outputEnrichi = procedures;
    } else {
      throw err;
    }
  }

  fs.writeFileSync(JSON_FULL_FILE, JSON.stringify(outputEnrichi, null, 0), 'utf8');
  const avecMaJ = outputEnrichi.filter((p) => Number(p.has_update) > 0).length;
  console.log(
    `✅ Export généré : ${outputEnrichi.length} procédures dont ${avecMaJ} avec mise à jour LF 2026 → ${JSON_FULL_FILE}`
  );

  const proceduresPropres = await db.getAllProceduresCompletes();
  const propres = proceduresPropres.map(({ raw_html, ...rest }) => rest);

  fs.writeFileSync(JSON_FILE, JSON.stringify(propres, null, 2), 'utf8');
  console.log(`[JSON] ${propres.length} procédures exportées → ${JSON_FILE}`);
  return propres;
}

// ── Export CSV ────────────────────────────────────────────────────────────────

async function exportCSV() {
  await db.init();

  // ── Feuille principale : procédures ────────────────────────────────────────
  const procedures = await db.getAllProcedures();

  const enTeteProcedures = [
    'id', 'procedure_id', 'titre', 'domaine', 'description',
    'administration', 'delai', 'cout', 'url', 'date_scraping',
  ];

  const lignesProcedures = [
    ligneCSV(enTeteProcedures),
    ...procedures.map((p) =>
      ligneCSV([
        p.id, p.procedure_id, p.titre, p.domaine, p.description,
        p.administration, p.delai, p.cout, p.url, p.date_scraping,
      ])
    ),
  ];

  // ── Feuille étapes (format plat avec colonnes parentes) ────────────────────
  const etapes = await db.queryAll(`
    SELECT e.*, p.titre AS titre_procedure, p.domaine
    FROM etapes e
    JOIN procedures p ON p.id = e.procedure_fk
    ORDER BY e.procedure_fk, e.numero
  `);

  const enTeteEtapes = [
    'id', 'procedure_fk', 'titre_procedure', 'domaine',
    'numero', 'titre_etape', 'description_etape',
  ];
  const lignesEtapes = [
    ligneCSV(enTeteEtapes),
    ...etapes.map((e) =>
      ligneCSV([
        e.id, e.procedure_fk, e.titre_procedure, e.domaine,
        e.numero, e.titre_etape, e.description_etape,
      ])
    ),
  ];

  // ── Feuille documents ──────────────────────────────────────────────────────
  const documents = await db.queryAll(`
    SELECT d.*, p.titre AS titre_procedure, p.domaine
    FROM documents d
    JOIN procedures p ON p.id = d.procedure_fk
    ORDER BY d.procedure_fk
  `);

  const enTeteDocuments = [
    'id', 'procedure_fk', 'titre_procedure', 'domaine',
    'nom_document', 'obligatoire',
  ];
  const lignesDocuments = [
    ligneCSV(enTeteDocuments),
    ...documents.map((d) =>
      ligneCSV([
        d.id, d.procedure_fk, d.titre_procedure, d.domaine,
        d.nom_document, d.obligatoire,
      ])
    ),
  ];

  // ── Assemblage : 3 sections dans un seul CSV séparées par des marqueurs ────
  const contenu = [
    '### PROCEDURES ###',
    ...lignesProcedures,
    '',
    '### ETAPES ###',
    ...lignesEtapes,
    '',
    '### DOCUMENTS ###',
    ...lignesDocuments,
  ].join('\n');

  fs.writeFileSync(CSV_FILE, '\ufeff' + contenu, 'utf8'); // BOM UTF-8 pour Excel
  console.log(`[CSV] ${procedures.length} procédures, ${etapes.length} étapes, ${documents.length} documents → ${CSV_FILE}`);
}

// ── Point d'entrée ────────────────────────────────────────────────────────────

const args      = process.argv.slice(2);
const faireJSON = args.length === 0 || args.includes('--json');
const faireCSV  = args.length === 0 || args.includes('--csv');

(async () => {
  try {
    if (faireJSON) await exportJSON();
    if (faireCSV) await exportCSV();
  } finally {
    await db.close();
  }
})().catch((err) => {
  console.error('[EXPORT]', err);
  process.exit(1);
});
