'use strict';
// migrate.js — Crée les tables textes_legaux et mises_a_jour dans PostgreSQL
// Usage : node migrate.js  (ou : npm run migrate)

const db = require('./db');

(async () => {
  try {
    await db.init();
    console.log('✅ Tables textes_legaux et mises_a_jour créées (ou déjà existantes).');
  } finally {
    await db.close();
  }
})().catch(err => {
  console.error('❌ Erreur migrate :', err.message);
  process.exit(1);
});
