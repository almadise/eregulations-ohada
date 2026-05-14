'use strict';
/**
 * migrate_multi_villes.js — Crée le schéma unifié multi-villes et importe les données
 *
 * Usage : node migrate_multi_villes.js
 *
 * Prérequis : procedures_garoua.json (ou export.json), procedures_yaounde.json, procedures_douala.json
 */

const fs   = require('fs');
const pool = require('./pg_pool');

// ─── 1. Schéma unifié ────────────────────────────────────────────────────────

async function creerSchema(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS villes (
      id       SERIAL PRIMARY KEY,
      code     TEXT UNIQUE NOT NULL,
      nom      TEXT NOT NULL,
      url_base TEXT
    );

    CREATE TABLE IF NOT EXISTS procedures (
      id              SERIAL PRIMARY KEY,
      ville_fk        INTEGER NOT NULL REFERENCES villes(id),
      procedure_id    TEXT,
      titre           TEXT NOT NULL,
      domaine         TEXT NOT NULL,
      description     TEXT,
      administration  TEXT,
      delai           TEXT,
      cout            TEXT,
      base_juridique  TEXT,
      url             TEXT,
      date_scraping   TEXT,
      raw_html        TEXT
    );

    CREATE TABLE IF NOT EXISTS etapes (
      id                  SERIAL PRIMARY KEY,
      procedure_fk        INTEGER NOT NULL REFERENCES procedures(id) ON DELETE CASCADE,
      numero              INTEGER,
      titre_etape         TEXT,
      description_etape   TEXT,
      institution         TEXT,
      duree_etape         TEXT,
      cout_etape          TEXT
    );

    CREATE TABLE IF NOT EXISTS documents (
      id           SERIAL PRIMARY KEY,
      procedure_fk INTEGER NOT NULL REFERENCES procedures(id) ON DELETE CASCADE,
      nom_document TEXT,
      obligatoire  INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS textes_legaux (
      id                   SERIAL PRIMARY KEY,
      source               TEXT NOT NULL,
      article              TEXT,
      domaine              TEXT,
      sujet                TEXT NOT NULL,
      contenu              TEXT NOT NULL,
      date_entree_vigueur  TEXT,
      date_import          TEXT
    );

    CREATE TABLE IF NOT EXISTS mises_a_jour (
      id               SERIAL PRIMARY KEY,
      procedure_fk     INTEGER REFERENCES procedures(id),
      texte_legal_fk   INTEGER REFERENCES textes_legaux(id),
      type_changement  TEXT,
      ancienne_valeur  TEXT,
      nouvelle_valeur  TEXT,
      note             TEXT
    );
  `);

  // Vue comparative procédures côte à côte
  await client.query(`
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
      CASE WHEN COUNT(m.id) > 0 THEN 1 ELSE 0 END AS has_update_lf2026,
      p.url
    FROM procedures p
    JOIN villes v          ON v.id = p.ville_fk
    LEFT JOIN etapes e     ON e.procedure_fk = p.id
    LEFT JOIN documents d  ON d.procedure_fk = p.id
    LEFT JOIN mises_a_jour m ON m.procedure_fk = p.id
    GROUP BY p.id, v.nom
  `);

  console.log('✅ Schéma créé');
}

// ─── 2. Insérer les villes ───────────────────────────────────────────────────

async function insererVilles(client) {
  const VILLES = [
    { code: 'garoua',  nom: 'Garoua',  url_base: 'https://garoua.eregulations.org'  },
    { code: 'yaounde', nom: 'Yaoundé', url_base: 'https://yaounde.eregulations.org' },
    { code: 'douala',  nom: 'Douala',  url_base: 'https://douala.eregulations.org'  },
  ];

  for (const v of VILLES) {
    await client.query(
      `INSERT INTO villes (code, nom, url_base) VALUES ($1,$2,$3) ON CONFLICT (code) DO NOTHING`,
      [v.code, v.nom, v.url_base]
    );
    console.log(`   Ville : ${v.nom}`);
  }
}

// ─── 3. Import générique ─────────────────────────────────────────────────────

async function importerFichier(client, jsonFile, villeCode) {
  if (!fs.existsSync(jsonFile)) {
    console.warn(`⚠️  Fichier absent, ignoré : ${jsonFile}`);
    return 0;
  }

  const villeRes = await client.query('SELECT id FROM villes WHERE code = $1', [villeCode]);
  if (!villeRes.rows.length) {
    console.error(`❌ Ville inconnue : ${villeCode}`);
    return 0;
  }
  const villeFk = villeRes.rows[0].id;

  const data = JSON.parse(fs.readFileSync(jsonFile, 'utf-8'));
  const procedures = Array.isArray(data) ? data : (data.procedures || []);

  let count = 0;

  for (const p of procedures) {
    const row = {
      ville_fk:       villeFk,
      procedure_id:   p.procedure_id || p.id_url || null,
      titre:          p.titre || p.title || p.nom || 'Sans titre',
      domaine:        p.domaine || p.domain || p.categorie || 'Autre',
      description:    p.description || p.intro || null,
      administration: p.administration || p.institution || null,
      delai:          p.delai || p.duree || p.duration || null,
      cout:           p.cout || p.cost || p.frais || null,
      base_juridique: p.base_juridique || p.legal_basis || null,
      url:            p.url || p.url_complete || null,
      date_scraping:  p.date_scraping || new Date().toISOString(),
    };

    const procRes = await client.query(
      `INSERT INTO procedures
         (ville_fk, procedure_id, titre, domaine, description, administration,
          delai, cout, base_juridique, url, date_scraping)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING id`,
      [
        row.ville_fk, row.procedure_id, row.titre, row.domaine, row.description,
        row.administration, row.delai, row.cout, row.base_juridique, row.url, row.date_scraping,
      ]
    );
    const procId = procRes.rows[0].id;

    const etapes = p.etapes || p.steps || [];
    for (let i = 0; i < etapes.length; i++) {
      const e = etapes[i];
      await client.query(
        `INSERT INTO etapes
           (procedure_fk, numero, titre_etape, description_etape, institution, duree_etape, cout_etape)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          procId,
          e.numero || e.number || (i + 1),
          e.titre || e.titre_etape || e.title || null,
          e.description || e.description_etape || null,
          e.institution || e.organisme || null,
          e.duree || e.delai || null,
          e.cout || e.cost || null,
        ]
      );
    }

    const docs = p.documents_requis || p.documents || [];
    for (const d of docs) {
      const nom = typeof d === 'string' ? d : (d.nom || d.nom_document || d.name || String(d));
      const obligatoire = typeof d === 'object' ? (d.obligatoire ?? 1) : 1;
      if (nom) {
        await client.query(
          'INSERT INTO documents (procedure_fk, nom_document, obligatoire) VALUES ($1,$2,$3)',
          [procId, nom, obligatoire]
        );
      }
    }

    count++;
  }

  console.log(`✅ ${count} procédures importées : ${jsonFile} (${villeCode})`);
  return count;
}

// ─── 4. Main ─────────────────────────────────────────────────────────────────

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await creerSchema(client);
    await insererVilles(client);

    console.log('\n📥 Import des données...');

    const sources = [
      { file: 'procedures_garoua.json',  ville: 'garoua'  },
      { file: 'export.json',             ville: 'garoua'  },
      { file: 'procedures_yaounde.json', ville: 'yaounde' },
      { file: 'procedures_douala.json',  ville: 'douala'  },
    ];

    let total = 0;
    const vus = new Set();
    for (const s of sources) {
      if (vus.has(s.ville) && fs.existsSync(s.file)) continue;
      const n = await importerFichier(client, s.file, s.ville);
      if (n > 0) vus.add(s.ville);
      total += n;
    }

    await client.query('COMMIT');

    // Rapport
    const stats = await pool.query(`
      SELECT v.nom, COUNT(p.id) AS nb
      FROM procedures p
      JOIN villes v ON v.id = p.ville_fk
      GROUP BY v.id, v.nom
      ORDER BY v.nom
    `);

    console.log('\n' + '='.repeat(55));
    console.log('📊 BASE UNIFIÉE — RÉSUMÉ');
    console.log('='.repeat(55));
    for (const s of stats.rows) {
      console.log(`  ${s.nom.padEnd(12)} : ${s.nb} procédures`);
    }
    console.log(`  ${'TOTAL'.padEnd(12)} : ${total}`);
    console.log('\n🎯 Étape suivante :');
    console.log('  node export_unifie.js   → générer le JSON pour le chatbot');

  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch(err => {
  console.error('❌ Erreur fatale :', err.message);
  process.exit(1);
});
