'use strict';

const fs   = require('fs');
const path = require('path');
const pool = require('./pg_pool');

const MD_PATH = path.join(__dirname, 'loi_finances_2026.md');

if (!fs.existsSync(MD_PATH)) {
  console.error(`[ERREUR] Fichier introuvable : ${MD_PATH}`);
  process.exit(1);
}

const md = fs.readFileSync(MD_PATH, 'utf-8');
const dateImport = new Date().toISOString();

// --- Mapping : mots-clés du .md → domaine eRegulations ---
const DOMAINES = {
  'impôt libératoire': 'Paiement des impôts',
  irpp: 'Paiement des impôts',
  'impôt sur les sociétés': 'Paiement des impôts',
  tva: 'Paiement des impôts',
  patente: 'Paiement des impôts',
  'taxe foncière': 'Paiement des impôts',
  tpf: 'Paiement des impôts',
  'titre foncier': 'Transfert de propriété',
  mutation: 'Transfert de propriété',
  'permis de construire': 'Permis de construire',
  "création d'entreprise": "Création d'entreprise",
  cfce: "Création d'entreprise",
  importation: 'Commerce transfrontalier',
  exportation: 'Commerce transfrontalier',
  douane: 'Commerce transfrontalier',
};

const sections = md.split(/\n(?=#{1,3}\s)/);

async function main() {
  let count = 0;

  for (const section of sections) {
    const lines = section.trim().split('\n');
    const titre = lines[0].replace(/^#+\s*/, '').trim();
    const contenu = lines.slice(1).join('\n').trim();

    if (!contenu || contenu.length < 20) continue;

    const titreLower = titre.toLowerCase();
    const contenuLower = contenu.toLowerCase();
    let domaine = 'Autre';
    let sujet = titre;

    for (const [motCle, dom] of Object.entries(DOMAINES)) {
      if (titreLower.includes(motCle) || contenuLower.includes(motCle)) {
        domaine = dom;
        sujet = motCle.charAt(0).toUpperCase() + motCle.slice(1);
        break;
      }
    }

    const articleMatch = titre.match(/article\s+(\d+[a-z]*)/i);
    const article = articleMatch ? `Article ${articleMatch[1]}` : null;

    await pool.query(
      `INSERT INTO textes_legaux
         (source, article, domaine, sujet, contenu, date_entree_vigueur, date_import)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        'Loi de finances 2026',
        article,
        domaine,
        sujet,
        contenu,
        '2026-01-01',
        dateImport,
      ]
    );

    count++;
  }

  console.log(`✅ ${count} articles importés depuis loi_finances_2026.md`);
}

main()
  .catch(err => {
    console.error('❌', err.message);
    process.exit(1);
  })
  .finally(() => pool.end());
