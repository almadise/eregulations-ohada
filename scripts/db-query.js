'use strict';
/**
 * Exécute une requête SQL en lecture sur la base du projet.
 *
 * Méthodes (PowerShell / Windows) :
 *   1) Guillemets simples autour du SQL (évite les soucis avec * et les espaces) :
 *        npm run db:query -- 'SELECT domaine, COUNT(*) AS n FROM procedures GROUP BY domaine'
 *
 *   2) Variable d'environnement :
 *        $env:DB_QUERY='SELECT COUNT(*) FROM procedures'; npm run db:query
 *
 *   3) Pipe (stdin) :
 *        'SELECT * FROM procedures LIMIT 5' | node scripts/db-query.js
 *
 *   4) Fichier .sql (recommandé pour requêtes multi-lignes sous PowerShell) :
 *        node scripts/db-query.js -f scripts/exemple.sql
 *        npm run db:query -- -f scripts/exemple.sql
 *
 *   5) node direct :
 *        node scripts/db-query.js "SELECT 1"
 */
const fs   = require('fs');
const path = require('path');
const db   = require('../db');

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => chunks.push(c));
    process.stdin.on('end', () => resolve(chunks.join('').trim()));
    process.stdin.on('error', reject);
  });
}

async function main() {
  let sql = process.env.DB_QUERY?.trim() || '';

  const args = process.argv.slice(2);

  if (!sql && args[0] === '-f' && args[1]) {
    const filePath = path.resolve(process.cwd(), args[1]);
    sql = fs.readFileSync(filePath, 'utf8');
  } else if (!sql && args[0]?.startsWith('@')) {
    const filePath = path.resolve(process.cwd(), args[0].slice(1));
    sql = fs.readFileSync(filePath, 'utf8');
  } else if (!sql && args.length) {
    sql = args.join(' ').trim();
  }

  if (!sql && !process.stdin.isTTY) {
    sql = await readStdin();
  }

  sql = sql.replace(/;\s*$/, '').trim();

  if (!sql) {
    console.error('Usage:');
    console.error('  npm run db:query -- \'SELECT ...\'   (une seule ligne)');
    console.error('  npm run db:query -- -f ma-requete.sql');
    console.error('  $env:DB_QUERY=\'SELECT ...\'; npm run db:query');
    console.error('  \'SELECT 1\' | node scripts/db-query.js');
    process.exit(1);
  }

  try {
    await db.init();
    const rows = await db.queryAll(sql);
    console.log(JSON.stringify(rows, null, 2));
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
