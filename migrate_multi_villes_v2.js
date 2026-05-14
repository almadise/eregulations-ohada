// migrate_multi_villes_v2.js
// Version corrigée — sources exactes sans doublons
// Garoua  ← eregulations_garoua.db (SQLite)
// Yaoundé ← procedures_yaounde.json
// Douala  ← procedures_douala.json
// Usage : node migrate_multi_villes_v2.js

require('dotenv').config();
const Database = require('better-sqlite3');
const { Pool }  = require('pg');
const fs        = require('fs');

const pool = new Pool({
  host:     process.env.PG_HOST     || 'localhost',
  port:     parseInt(process.env.PG_PORT || '5432'),
  user:     process.env.PG_USER     || 'postgres',
  password: process.env.PG_PASSWORD || 'postgres',
  database: process.env.PG_DATABASE || 'eregulations_cameroun',
});

// ─── Schéma PostgreSQL complet ───────────────────────────────────────────────
const SCHEMA = `
CREATE TABLE IF NOT EXISTS villes (
  id       SERIAL PRIMARY KEY,
  code     TEXT UNIQUE NOT NULL,
  nom      TEXT NOT NULL,
  url_base TEXT
);

CREATE TABLE IF NOT EXISTS procedures (
  id             SERIAL PRIMARY KEY,
  ville_fk       INTEGER NOT NULL REFERENCES villes(id) ON DELETE CASCADE,
  procedure_id   TEXT,
  titre          TEXT NOT NULL,
  domaine        TEXT NOT NULL,
  description    TEXT,
  administration TEXT,
  delai          TEXT,
  cout           TEXT,
  base_juridique TEXT,
  url            TEXT,
  date_scraping  TEXT
);

CREATE INDEX IF NOT EXISTS idx_proc_domaine ON procedures(domaine);
CREATE INDEX IF NOT EXISTS idx_proc_ville   ON procedures(ville_fk);

CREATE TABLE IF NOT EXISTS etapes (
  id                SERIAL PRIMARY KEY,
  procedure_fk      INTEGER NOT NULL REFERENCES procedures(id) ON DELETE CASCADE,
  numero            INTEGER,
  titre_etape       TEXT,
  description_etape TEXT,
  institution       TEXT,
  duree_etape       TEXT,
  cout_etape        TEXT
);

CREATE TABLE IF NOT EXISTS documents (
  id           SERIAL PRIMARY KEY,
  procedure_fk INTEGER NOT NULL REFERENCES procedures(id) ON DELETE CASCADE,
  nom_document TEXT,
  obligatoire  INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS textes_legaux (
  id                  SERIAL PRIMARY KEY,
  source              TEXT NOT NULL,
  article             TEXT,
  domaine             TEXT,
  sujet               TEXT NOT NULL,
  contenu             TEXT NOT NULL,
  date_entree_vigueur TEXT,
  date_import         TEXT
);

CREATE TABLE IF NOT EXISTS mises_a_jour (
  id               SERIAL PRIMARY KEY,
  procedure_fk     INTEGER NOT NULL REFERENCES procedures(id) ON DELETE CASCADE,
  texte_legal_fk   INTEGER NOT NULL REFERENCES textes_legaux(id) ON DELETE CASCADE,
  type_changement  TEXT,
  ancienne_valeur  TEXT,
  nouvelle_valeur  TEXT,
  note             TEXT
);

CREATE OR REPLACE VIEW v_comparatif AS
SELECT
  p.domaine,
  p.titre,
  v.nom                              AS ville,
  p.delai,
  p.cout,
  p.administration,
  COUNT(DISTINCT e.id)               AS nb_etapes,
  COUNT(DISTINCT d.id)               AS nb_documents,
  CASE WHEN COUNT(m.id) > 0
       THEN true ELSE false END      AS has_update_lf2026,
  p.url
FROM procedures p
JOIN villes v            ON v.id = p.ville_fk
LEFT JOIN etapes e       ON e.procedure_fk = p.id
LEFT JOIN documents d    ON d.procedure_fk = p.id
LEFT JOIN mises_a_jour m ON m.procedure_fk = p.id
GROUP BY p.id, v.nom;
`;

// ─── Helpers ─────────────────────────────────────────────────────────────────
async function insertBatch(client, table, columns, rows, batchSize = 200) {
  if (!rows || rows.length === 0) return 0;
  let inserted = 0;
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    const placeholders = batch.map((_, ri) =>
      `(${columns.map((_, ci) => `$${ri * columns.length + ci + 1}`).join(',')})`
    ).join(',');
    const values = batch.flatMap(row =>
      columns.map(col => {
        const v = row[col];
        if (col === 'obligatoire') return v === 1 || v === true || v === 'true';
        return v ?? null;
      })
    );
    await client.query(
      `INSERT INTO ${table} (${columns.join(',')}) VALUES ${placeholders}`,
      values
    );
    inserted += batch.length;
  }
  return inserted;
}

async function getVilleId(client, code) {
  const r = await client.query('SELECT id FROM villes WHERE code=$1', [code]);
  return r.rows[0]?.id;
}

async function resetSeq(client, table) {
  await client.query(
    `SELECT setval('${table}_id_seq', COALESCE((SELECT MAX(id) FROM ${table}), 1))`
  );
}

// ─── Import depuis SQLite (Garoua) ───────────────────────────────────────────
async function importerGaroua(client) {
  const SQLITE = 'eregulations_garoua.db';
  if (!fs.existsSync(SQLITE)) {
    console.warn(`⚠️  ${SQLITE} introuvable — Garoua ignoré`);
    return 0;
  }

  const db = new Database(SQLITE, { readonly: true });
  const villeId = await getVilleId(client, 'garoua');

  const procs = db.prepare('SELECT * FROM procedures').all();
  let count = 0;

  for (const p of procs) {
    const res = await client.query(
      `INSERT INTO procedures
         (ville_fk, procedure_id, titre, domaine, description,
          administration, delai, cout, base_juridique, url, date_scraping)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING id`,
      [villeId, p.procedure_id, p.titre || 'Sans titre', p.domaine || 'Autre',
       p.description, p.administration, p.delai, p.cout,
       p.base_juridique, p.url, p.date_scraping]
    );
    const procId = res.rows[0].id;

    // Étapes
    const etapes = db.prepare('SELECT * FROM etapes WHERE procedure_fk=?').all(p.id);
    for (const e of etapes) {
      await client.query(
        `INSERT INTO etapes
           (procedure_fk,numero,titre_etape,description_etape,institution,duree_etape,cout_etape)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [procId, e.numero, e.titre_etape, e.description_etape,
         e.institution, e.duree_etape, e.cout_etape]
      );
    }

    // Documents
    // Documents
    const docs = db.prepare('SELECT * FROM documents WHERE procedure_fk=?').all(p.id);
    for (const d of docs) {
      await client.query(
        'INSERT INTO documents (procedure_fk,nom_document,obligatoire) VALUES ($1,$2,$3)',
        [procId, d.nom_document, d.obligatoire ?? 1]
      );
    }

    // Mises à jour LF 2026
    const tables = db.prepare(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='mises_a_jour'`
    ).get();

    if (tables) {
      const majs = db.prepare(
        'SELECT * FROM mises_a_jour WHERE procedure_fk=?'
      ).all(p.id);
      for (const m of majs) {
        // Récupérer le texte légal correspondant dans PG
        const tl = db.prepare(
          'SELECT * FROM textes_legaux WHERE id=?'
        ).get(m.texte_legal_fk);
        if (!tl) continue;

        // Insérer texte légal si pas déjà présent
        const tlRes = await client.query(
          `INSERT INTO textes_legaux
             (source,article,domaine,sujet,contenu,date_entree_vigueur,date_import)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT DO NOTHING
           RETURNING id`,
          [tl.source, tl.article, tl.domaine, tl.sujet,
           tl.contenu, tl.date_entree_vigueur, tl.date_import]
        );

        let tlId = tlRes.rows[0]?.id;
        if (!tlId) {
          const ex = await client.query(
            'SELECT id FROM textes_legaux WHERE source=$1 AND article=$2',
            [tl.source, tl.article]
          );
          tlId = ex.rows[0]?.id;
        }
        if (!tlId) continue;

        await client.query(
          `INSERT INTO mises_a_jour
             (procedure_fk,texte_legal_fk,type_changement,ancienne_valeur,nouvelle_valeur,note)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [procId, tlId, m.type_changement,
           m.ancienne_valeur, m.nouvelle_valeur, m.note]
        );
      }
    }
    count++;
  }

  db.close();
  return count;
}

// ─── Import depuis JSON (Yaoundé / Douala) ───────────────────────────────────
async function importerJSON(client, fichier, villeCode) {
  if (!fs.existsSync(fichier)) {
    console.warn(`⚠️  ${fichier} introuvable — ignoré`);
    return 0;
  }

  const villeId = await getVilleId(client, villeCode);
  const raw  = JSON.parse(fs.readFileSync(fichier, 'utf-8'));
  const procs = Array.isArray(raw) ? raw : (raw.procedures || []);
  let count = 0;

  for (const p of procs) {
    const titre  = p.titre || p.title || p.nom || 'Sans titre';
    const domaine = p.domaine || p.domain || p.categorie || 'Autre';

    const res = await client.query(
      `INSERT INTO procedures
         (ville_fk, procedure_id, titre, domaine, description,
          administration, delai, cout, base_juridique, url, date_scraping)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING id`,
      [villeId, p.procedure_id || p.id_url || null,
       titre, domaine,
       p.description || p.intro || null,
       p.administration || p.institution || null,
       p.delai || p.duree || null,
       p.cout || p.cost || null,
       p.base_juridique || p.legal_basis || null,
       p.url || p.url_complete || null,
       p.date_scraping || new Date().toISOString()]
    );
    const procId = res.rows[0].id;

    // Étapes
    const etapes = p.etapes || p.steps || [];
    for (let i = 0; i < etapes.length; i++) {
      const e = etapes[i];
      await client.query(
        `INSERT INTO etapes
           (procedure_fk,numero,titre_etape,description_etape,institution,duree_etape,cout_etape)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [procId, e.numero || e.number || (i+1),
         e.titre || e.titre_etape || e.title || null,
         e.description || e.description_etape || null,
         e.institution || e.organisme || null,
         e.duree || e.delai || e.duree_etape || null,
         e.cout || e.cost || e.cout_etape || null]
      );
    }

    // Documents
    const docs = p.documents_requis || p.documents || [];
    for (const d of docs) {
      const nom = typeof d === 'string' ? d : (d.nom || d.nom_document || d.name || null);
      const obl = typeof d === 'object' ? (d.obligatoire ? 1 : 0) : 1;
      if (!nom) continue;
      await client.query(
        'INSERT INTO documents (procedure_fk,nom_document,obligatoire) VALUES ($1,$2,$3)',
        [procId, nom, obl]
      );
    }
    count++;
  }
  return count;
}

// ─── Pipeline principal ──────────────────────────────────────────────────────
async function main() {
  console.log('\n' + '='.repeat(55));
  console.log('  MIGRATION MULTI-VILLES → PostgreSQL v2');
  console.log('='.repeat(55) + '\n');

  const client = await pool.connect();

  try {
    // 1. Schéma
    await client.query(SCHEMA);
    console.log('✅ Schéma PostgreSQL prêt');

    // 2. Vider proprement
    await client.query(`
      TRUNCATE mises_a_jour, textes_legaux, documents, etapes, procedures, villes
      RESTART IDENTITY CASCADE
    `);
    console.log('✅ Tables vidées\n');

    // 3. Insérer les villes
    for (const v of [
      { code:'garoua',  nom:'Garoua',  url_base:'https://garoua.eregulations.org'  },
      { code:'yaounde', nom:'Yaoundé', url_base:'https://yaounde.eregulations.org' },
      { code:'douala',  nom:'Douala',  url_base:'https://douala.eregulations.org'  },
    ]) {
      await client.query(
        'INSERT INTO villes (code,nom,url_base) VALUES ($1,$2,$3)',
        [v.code, v.nom, v.url_base]
      );
      console.log(`   Ville : ${v.nom}`);
    }

    await client.query('BEGIN');

    // 4. Importer chaque source
    console.log('\n📥 Import des données...');

    const nGaroua  = await importerGaroua(client);
    console.log(`✅ Garoua  (SQLite) : ${nGaroua} procédures`);

    const nYaounde = await importerJSON(client, 'procedures_yaounde.json', 'yaounde');
    console.log(`✅ Yaoundé (JSON)   : ${nYaounde} procédures`);

    const nDouala  = await importerJSON(client, 'procedures_douala.json', 'douala');
    console.log(`✅ Douala  (JSON)   : ${nDouala} procédures`);

    await client.query('COMMIT');

    // 5. Resynchroniser les séquences
    for (const t of ['villes','procedures','etapes','documents','textes_legaux','mises_a_jour']) {
      await resetSeq(client, t);
    }

    // 6. Rapport
    const stats = await client.query(`
      SELECT v.nom, COUNT(p.id) AS nb
      FROM procedures p
      JOIN villes v ON v.id = p.ville_fk
      GROUP BY v.nom ORDER BY v.nom
    `);
    const maj = await client.query('SELECT COUNT(*) AS n FROM mises_a_jour');

    console.log('\n' + '='.repeat(55));
    console.log('📊 BASE UNIFIÉE POSTGRESQL — RÉSUMÉ');
    console.log('='.repeat(55));
    for (const r of stats.rows) {
      console.log(`  ${r.nom.padEnd(12)} : ${r.nb} procédures`);
    }
    const total = stats.rows.reduce((s,r) => s + parseInt(r.nb), 0);
    console.log(`  ${'TOTAL'.padEnd(12)} : ${total}`);
    console.log(`  Mises à jour LF 2026 : ${maj.rows[0].n}`);
    console.log('\n🎯 Étape suivante :');
    console.log('   node export_unifie.js');

  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('\n❌ Erreur :', err.message);
    console.error(err.stack);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();