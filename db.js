'use strict';
/**
 * db.js — Initialisation PostgreSQL et fonctions CRUD
 * Utilise pg_pool.js pour la connexion à eregulations_cameroun
 */

const pool = require('./pg_pool');

// ── Initialisation du schéma ─────────────────────────────────────────────────

async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS villes (
      id       SERIAL PRIMARY KEY,
      code     TEXT UNIQUE NOT NULL,
      nom      TEXT NOT NULL,
      url_base TEXT
    );

    CREATE TABLE IF NOT EXISTS procedures (
      id              SERIAL PRIMARY KEY,
      ville_fk        INTEGER REFERENCES villes(id),
      procedure_id    TEXT,
      titre           TEXT NOT NULL,
      domaine         TEXT NOT NULL,
      description     TEXT,
      administration  TEXT,
      delai           TEXT,
      cout            TEXT,
      base_juridique  TEXT,
      url             TEXT UNIQUE,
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
      id              SERIAL PRIMARY KEY,
      procedure_fk    INTEGER NOT NULL REFERENCES procedures(id) ON DELETE CASCADE,
      nom_document    TEXT,
      obligatoire     INTEGER DEFAULT 1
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

    CREATE TABLE IF NOT EXISTS api_users (
      id          SERIAL PRIMARY KEY,
      email       TEXT UNIQUE NOT NULL,
      api_key     TEXT UNIQUE NOT NULL,
      plan        TEXT NOT NULL DEFAULT 'free',
      quota_jour  INTEGER DEFAULT 100,
      appels_jour INTEGER DEFAULT 0,
      reset_date  DATE DEFAULT CURRENT_DATE,
      created_at  TIMESTAMPTZ DEFAULT NOW(),
      actif       BOOLEAN DEFAULT true
    );

    CREATE INDEX IF NOT EXISTS idx_api_key ON api_users(api_key);

    CREATE TABLE IF NOT EXISTS api_logs (
      id          SERIAL PRIMARY KEY,
      user_fk     INTEGER REFERENCES api_users(id),
      endpoint    TEXT,
      methode     TEXT,
      params      JSONB,
      status_code INTEGER,
      duree_ms    INTEGER,
      created_at  TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_logs_user ON api_logs(user_fk);
    CREATE INDEX IF NOT EXISTS idx_logs_date ON api_logs(created_at);
  `);

  // Villes par défaut
  await pool.query(`
    INSERT INTO villes (code, nom, url_base) VALUES
      ('garoua',  'Garoua',  'https://garoua.eregulations.org'),
      ('yaounde', 'Yaoundé', 'https://yaounde.eregulations.org'),
      ('douala',  'Douala',  'https://douala.eregulations.org')
    ON CONFLICT (code) DO NOTHING
  `);

  console.log(`[DB] Schéma initialisé → PostgreSQL (${process.env.PG_DATABASE || 'eregulations_cameroun'})`);
}

// ── CRUD procédures ──────────────────────────────────────────────────────────

async function insertProcedure(data, villeCode = 'garoua') {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const villeRes = await client.query(
      'SELECT id FROM villes WHERE code = $1',
      [villeCode]
    );
    const villeFk = villeRes.rows[0]?.id ?? null;

    const res = await client.query(
      `INSERT INTO procedures
         (ville_fk, procedure_id, titre, domaine, description, administration,
          delai, cout, base_juridique, url, date_scraping, raw_html)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (url) DO UPDATE SET
         procedure_id   = EXCLUDED.procedure_id,
         titre          = EXCLUDED.titre,
         domaine        = EXCLUDED.domaine,
         description    = EXCLUDED.description,
         administration = EXCLUDED.administration,
         delai          = EXCLUDED.delai,
         cout           = EXCLUDED.cout,
         base_juridique = EXCLUDED.base_juridique,
         date_scraping  = EXCLUDED.date_scraping,
         raw_html       = EXCLUDED.raw_html
       RETURNING id`,
      [
        villeFk,
        data.procedure_id ?? null,
        data.titre ?? 'Sans titre',
        data.domaine ?? 'Inconnu',
        data.description ?? null,
        data.administration ?? null,
        data.delai ?? null,
        data.cout ?? null,
        data.base_juridique ?? null,
        data.url ?? null,
        data.date_scraping ?? new Date().toISOString(),
        data.raw_html ?? null,
      ]
    );

    const procedureId = res.rows[0].id;

    await client.query('DELETE FROM etapes WHERE procedure_fk = $1', [procedureId]);
    await client.query('DELETE FROM documents WHERE procedure_fk = $1', [procedureId]);

    for (const etape of data.etapes ?? []) {
      await client.query(
        `INSERT INTO etapes
           (procedure_fk, numero, titre_etape, description_etape, institution, duree_etape, cout_etape)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          procedureId,
          etape.numero ?? null,
          etape.titre ?? null,
          etape.description ?? null,
          etape.institution ?? null,
          etape.duree ?? null,
          etape.cout ?? null,
        ]
      );
    }

    for (const doc of data.documents_requis ?? []) {
      const nom = typeof doc === 'string' ? doc : doc.nom;
      await client.query(
        'INSERT INTO documents (procedure_fk, nom_document, obligatoire) VALUES ($1,$2,$3)',
        [procedureId, nom ?? null, doc.obligatoire ?? 1]
      );
    }

    await client.query('COMMIT');
    return procedureId;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ── Requêtes de lecture ──────────────────────────────────────────────────────

async function getAllProcedures() {
  try {
    const res = await pool.query('SELECT * FROM procedures ORDER BY domaine, titre');
    return res.rows;
  } catch (err) {
    console.error('[DB] Erreur getAllProcedures :', err.message);
    throw err;
  }
}

async function getProcedureComplete(id) {
  try {
    const res = await pool.query('SELECT * FROM procedures WHERE id = $1', [id]);
  if (!res.rows.length) return null;
  const proc = res.rows[0];
  const etapesRes = await pool.query(
    'SELECT * FROM etapes WHERE procedure_fk = $1 ORDER BY numero',
    [id]
  );
  const docsRes = await pool.query(
    'SELECT * FROM documents WHERE procedure_fk = $1',
    [id]
  );
    proc.etapes = etapesRes.rows;
    proc.documents_requis = docsRes.rows;
    return proc;
  } catch (err) {
    console.error(`[DB] Erreur getProcedureComplete (${id}) :`, err.message);
    throw err;
  }
}

async function getAllProceduresCompletes() {
  const res = await pool.query('SELECT id FROM procedures ORDER BY domaine, titre');
  const out = [];
  for (const r of res.rows) {
    out.push(await getProcedureComplete(r.id));
  }
  return out;
}

async function statsParDomaine() {
  try {
    const res = await pool.query(`
      SELECT domaine, COUNT(*) AS nb_procedures
      FROM procedures
      GROUP BY domaine
      ORDER BY domaine
    `);
    return res.rows;
  } catch (err) {
    console.error('[DB] Erreur statsParDomaine :', err.message);
    throw err;
  }
}

async function queryAll(sql, params = []) {
  try {
    const res = await pool.query(sql, params);
    return res.rows;
  } catch (err) {
    console.error('[DB] Erreur queryAll :', err.message);
    throw err;
  }
}

async function close() {
  await pool.end();
}

module.exports = {
  init,
  getDb: () => pool,
  insertProcedure,
  getAllProcedures,
  getProcedureComplete,
  getAllProceduresCompletes,
  statsParDomaine,
  queryAll,
  close,
};
