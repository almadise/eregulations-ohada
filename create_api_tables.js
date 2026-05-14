// create_api_tables.js
// Crée les tables api_users et api_logs dans PostgreSQL
// Usage : node create_api_tables.js

require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  host:     process.env.PG_HOST     || 'localhost',
  port:     parseInt(process.env.PG_PORT || '5432'),
  user:     process.env.PG_USER     || 'postgres',
  password: process.env.PG_PASSWORD || 'postgres',
  database: process.env.PG_DATABASE || 'eregulations_cameroun',
});

async function main() {
  const client = await pool.connect();
  try {
    await client.query(`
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
      )
    `);
    console.log('✅ Table api_users créée');

    await client.query(
      'CREATE INDEX IF NOT EXISTS idx_api_key ON api_users(api_key)'
    );

    await client.query(`
      CREATE TABLE IF NOT EXISTS api_logs (
        id          SERIAL PRIMARY KEY,
        user_fk     INTEGER REFERENCES api_users(id),
        endpoint    TEXT,
        methode     TEXT,
        params      JSONB,
        status_code INTEGER,
        duree_ms    INTEGER,
        created_at  TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    console.log('✅ Table api_logs créée');

    await client.query(
      'CREATE INDEX IF NOT EXISTS idx_logs_user ON api_logs(user_fk)'
    );
    await client.query(
      'CREATE INDEX IF NOT EXISTS idx_logs_date ON api_logs(created_at)'
    );

    console.log('✅ Index créés');
    console.log('');
    console.log('🎯 Lance maintenant : node api_server.js');

  } catch (err) {
    console.error('❌ Erreur :', err.message);
  } finally {
    client.release();
    await pool.end();
  }
}

main();