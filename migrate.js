'use strict';
// migrate.js — Initialise le schéma de la base de données PostgreSQL
// Usage : npm run migrate

const db = require('./db');

(async () => {
  try {
    await db.init();
    console.log('✅ Schéma de la base de données initialisé avec succès.');
  } catch (err) {
    console.error('❌ Erreur lors de l\'initialisation de la base de données :', err.message);
    process.exit(1);
  } finally {
    await db.close();
  }
})();
