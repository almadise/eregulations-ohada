// check_titres.js
// Liste les titres exacts des procédures dans la DB pour corriger conflits.json
// Usage : node check_titres.js

const Database = require('better-sqlite3');
const fs = require('fs');

const DB = 'eregulations_cameroun.db';
if (!fs.existsSync(DB)) {
  console.error(`❌ DB introuvable : ${DB}`);
  process.exit(1);
}

const db = new Database(DB, { readonly: true });

const domaines = [
  'Commerce transfrontalier',
  "Création d'entreprise",
  'Paiement des impôts',
  'Permis de construire',
  'Transfert de propriété',
  'Immobilier',
  'Protection sociale',
];

console.log('\n='.repeat(55));
console.log('  TITRES EXACTS PAR DOMAINE');
console.log('='.repeat(55));

for (const domaine of domaines) {
  const rows = db.prepare(
    `SELECT DISTINCT titre FROM procedures WHERE domaine = ? ORDER BY titre`
  ).all(domaine);

  if (rows.length === 0) continue;

  console.log(`\n📂 ${domaine} (${rows.length})`);
  rows.forEach((r, i) => console.log(`   ${String(i+1).padStart(2)}. ${r.titre}`));
}

// Afficher aussi les 4 titres recherchés spécifiquement
console.log('\n' + '='.repeat(55));
console.log('  RECHERCHE DES 4 TITRES MANQUANTS');
console.log('='.repeat(55));

const recherches = [
  'importation%v%g%tal',
  'importation%v%hicule',
  'cr%ation%entreprise',
];

for (const pattern of recherches) {
  const rows = db.prepare(
    `SELECT DISTINCT titre, domaine FROM procedures WHERE lower(titre) LIKE lower(?) ORDER BY titre`
  ).all(`%${pattern.replace(/%/g, '')}%`);

  console.log(`\n🔍 Pattern "${pattern}" :`);
  if (rows.length === 0) {
    console.log('   Aucun résultat');
  } else {
    rows.forEach(r => console.log(`   → "${r.titre}"  [${r.domaine}]`));
  }
}

db.close();