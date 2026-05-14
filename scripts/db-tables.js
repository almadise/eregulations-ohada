'use strict';
/**
 * Liste les tables PostgreSQL.
 * Usage : node scripts/db-tables.js
 */
const db = require('../db');

(async () => {
  try {
    await db.init();
    const rows = await db.queryAll(
      "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
    );
    console.log(rows);
  } finally {
    await db.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
