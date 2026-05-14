// scrape_douala.js
// Scraper eRegulations Douala — calqué sur scrape_yaounde.js
// Usage : node scrape_douala.js
// Résultats : procedures_douala.json + procedures_douala.csv + rapport_douala.json

const { chromium } = require('playwright');
const fs = require('fs');

const BASE_URL   = 'https://douala.eregulations.org';
const LANG       = '?l=fr';
const OUT_JSON   = 'procedures_douala.json';
const OUT_CSV    = 'procedures_douala.csv';
const OUT_REPORT = 'rapport_douala.json';
const DELAY_MS   = 2000;   // politeness entre requêtes
const TIMEOUT_MS = 60000;

// ─── URLs des procédures Douala ──────────────────────────────────────────────
// Source : douala.eregulations.org — 5 domaines identiques à Garoua/Yaoundé

const URLS = [
  // Création d'entreprise
  { url: '/procedure/1/1',   domaine: "Création d'entreprise", titre: "Enregistrement commerçant individuel — CFCE" },
  { url: '/procedure/1/2',   domaine: "Création d'entreprise", titre: "Création société locale — CFCE" },
  { url: '/procedure/1/3',   domaine: "Création d'entreprise", titre: "Création succursale société étrangère — CFCE" },
  { url: '/procedure/1/4',   domaine: "Création d'entreprise", titre: "Immatriculation au RCCM" },
  { url: '/procedure/1/5',   domaine: "Création d'entreprise", titre: "Obtention du NUI" },
  { url: '/procedure/1/6',   domaine: "Création d'entreprise", titre: "Déclaration statistique et fiscale" },
  { url: '/procedure/1/7',   domaine: "Création d'entreprise", titre: "Affiliation à la CNPS" },
  { url: '/procedure/1/8',   domaine: "Création d'entreprise", titre: "Obtention du NIF" },

  // Paiement des impôts — Régime Libératoire (CA < 10M)
  { url: '/procedure/2/9',   domaine: "Paiement des impôts", titre: "Impôt libératoire — CA < 10 millions FCFA" },

  // Paiement des impôts — Régime Simplifié (CA 10-50M)
  { url: '/procedure/2/10',  domaine: "Paiement des impôts", titre: "IRPP — Régime simplifié" },
  { url: '/procedure/2/11',  domaine: "Paiement des impôts", titre: "IS — Régime simplifié" },
  { url: '/procedure/2/12',  domaine: "Paiement des impôts", titre: "Patente — Régime simplifié" },
  { url: '/procedure/2/13',  domaine: "Paiement des impôts", titre: "TPF — Régime simplifié" },

  // Paiement des impôts — Régime Réel (CA ≥ 50M)
  { url: '/procedure/2/14',  domaine: "Paiement des impôts", titre: "IRPP — Régime réel" },
  { url: '/procedure/2/15',  domaine: "Paiement des impôts", titre: "IS — Régime réel" },
  { url: '/procedure/2/16',  domaine: "Paiement des impôts", titre: "TVA — Régime réel" },
  { url: '/procedure/2/17',  domaine: "Paiement des impôts", titre: "Patente — Régime réel" },
  { url: '/procedure/2/18',  domaine: "Paiement des impôts", titre: "TPF — Régime réel" },

  // Permis de construire
  { url: '/procedure/3/19',  domaine: "Permis de construire", titre: "Obtention plan de masse et de situation" },
  { url: '/procedure/3/20',  domaine: "Permis de construire", titre: "Obtention certificat de propriété" },
  { url: '/procedure/3/21',  domaine: "Permis de construire", titre: "Obtention certificat d'urbanisme" },
  { url: '/procedure/3/22',  domaine: "Permis de construire", titre: "Dépôt dossier et paiement frais permis de construire" },

  // Transfert de propriété
  { url: '/procedure/4/23',  domaine: "Transfert de propriété", titre: "Acquérir un terrain privé d'un particulier — mutation" },
  { url: '/procedure/4/24',  domaine: "Transfert de propriété", titre: "Obtention titre foncier suite à mutation" },
  { url: '/procedure/4/25',  domaine: "Transfert de propriété", titre: "Morcellement d'une parcelle" },
  { url: '/procedure/4/26',  domaine: "Transfert de propriété", titre: "Acquérir une parcelle du domaine national" },

  // Commerce transfrontalier — Importation
  { url: '/procedure/5/27',  domaine: "Commerce transfrontalier", titre: "Importation de produits animaux" },
  { url: '/procedure/5/28',  domaine: "Commerce transfrontalier", titre: "Importation de produits végétaux" },
  { url: '/procedure/5/29',  domaine: "Commerce transfrontalier", titre: "Importation de produits miniers" },
  { url: '/procedure/5/30',  domaine: "Commerce transfrontalier", titre: "Importation de produits pharmaceutiques" },
  { url: '/procedure/5/31',  domaine: "Commerce transfrontalier", titre: "Importation générale — dédouanement" },

  // Commerce transfrontalier — Exportation
  { url: '/procedure/5/32',  domaine: "Commerce transfrontalier", titre: "Exportation de produits animaux" },
  { url: '/procedure/5/33',  domaine: "Commerce transfrontalier", titre: "Exportation de produits végétaux" },
  { url: '/procedure/5/34',  domaine: "Commerce transfrontalier", titre: "Exportation de produits miniers" },
  { url: '/procedure/5/35',  domaine: "Commerce transfrontalier", titre: "Exportation générale — dédouanement" },
];

// ─── Extracteur de données d'une page procédure ──────────────────────────────

async function extraireProcedure(page, urlEntry) {
  const fullUrl = `${BASE_URL}${urlEntry.url}${LANG}`;

  try {
    await page.goto(fullUrl, { waitUntil: 'networkidle', timeout: TIMEOUT_MS });
    await page.waitForTimeout(1000);

    const data = await page.evaluate(() => {
      const texte = s => document.querySelector(s)?.innerText?.trim() || null;
      const tous   = s => [...document.querySelectorAll(s)].map(el => el.innerText?.trim()).filter(Boolean);

      // Titre
      const titre = texte('h1') || texte('.procedure-title') || texte('h2');

      // Description intro
      const description = texte('.procedure-intro') || texte('.intro') || texte('p.lead');

      // Administration principale
      const administration = texte('.institution-name') || texte('.main-institution');

      // Délai total
      const delai = texte('.total-duration') || texte('.duration') || texte('[class*="duree"]');

      // Coût total
      const cout = texte('.total-cost') || texte('.cost') || texte('[class*="cout"]');

      // Base juridique
      const baseJuridique = tous('.legal-basis li, .textes-loi li, [class*="legal"] li').join(' | ') || null;

      // Étapes
      const etapes = [...document.querySelectorAll('.step, .etape, [class*="step-"]')].map((el, i) => ({
        numero: i + 1,
        titre_etape:       el.querySelector('.step-title, .titre, h3, h4')?.innerText?.trim() || null,
        description_etape: el.querySelector('.step-description, .description, p')?.innerText?.trim() || null,
        institution:       el.querySelector('.institution, .organisme')?.innerText?.trim() || null,
        duree_etape:       el.querySelector('.duration, .duree')?.innerText?.trim() || null,
        cout_etape:        el.querySelector('.cost, .cout')?.innerText?.trim() || null,
      })).filter(e => e.titre_etape || e.description_etape);

      // Documents requis
      const documents = tous('.document-item, .required-doc, [class*="document"] li, ul.documents li');

      return { titre, description, administration, delai, cout, baseJuridique, etapes, documents };
    });

    return {
      procedure_id:   urlEntry.url.replace(/\//g, '_').replace(/^_/, ''),
      titre:          data.titre || urlEntry.titre,
      domaine:        urlEntry.domaine,
      description:    data.description,
      administration: data.administration,
      delai:          data.delai,
      cout:           data.cout,
      base_juridique: data.baseJuridique,
      etapes:         data.etapes,
      documents:      data.documents.map(d => ({ nom: d, obligatoire: true })),
      url:            urlEntry.url,
      url_complete:   fullUrl,
      date_scraping:  new Date().toISOString(),
      statut:         'ok',
    };

  } catch (err) {
    console.warn(`   ⚠️  Échec : ${fullUrl} — ${err.message}`);
    return {
      procedure_id:  urlEntry.url.replace(/\//g, '_').replace(/^_/, ''),
      titre:         urlEntry.titre,
      domaine:       urlEntry.domaine,
      url:           urlEntry.url,
      url_complete:  fullUrl,
      date_scraping: new Date().toISOString(),
      statut:        'erreur',
      erreur:        err.message,
      etapes:        [],
      documents:     [],
    };
  }
}

// ─── Pipeline principal ──────────────────────────────────────────────────────

async function main() {
  console.log('🚀 Démarrage scraper eRegulations Douala');
  console.log(`   ${URLS.length} procédures à extraire\n`);

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ locale: 'fr-FR' });
  const page    = await context.newPage();

  const resultats  = [];
  const erreurs    = [];
  let   ok         = 0;

  for (let i = 0; i < URLS.length; i++) {
    const entry = URLS[i];
    console.log(`[${String(i + 1).padStart(2)}/${URLS.length}] ${entry.domaine} > ${entry.titre}`);

    const proc = await extraireProcedure(page, entry);
    resultats.push(proc);

    if (proc.statut === 'ok') {
      ok++;
      console.log(`   ✅ ${proc.etapes.length} étapes | ${proc.documents.length} documents | délai: ${proc.delai || 'N/D'} | coût: ${proc.cout || 'N/D'}`);
    } else {
      erreurs.push(proc.url_complete);
    }

    // Politeness delay
    if (i < URLS.length - 1) await page.waitForTimeout(DELAY_MS);
  }

  await browser.close();

  // ─── Export JSON ────────────────────────────────────────────────────────────
  fs.writeFileSync(OUT_JSON, JSON.stringify(resultats, null, 2), 'utf-8');
  console.log(`\n✅ JSON : ${OUT_JSON}`);

  // ─── Export CSV ─────────────────────────────────────────────────────────────
  const bom = '\uFEFF'; // BOM pour Excel
  const header = ['procedure_id','titre','domaine','administration','delai','cout','nb_etapes','nb_documents','url_complete'].join(';');
  const lignes = resultats.map(p => [
    p.procedure_id,
    `"${(p.titre||'').replace(/"/g,'""')}"`,
    `"${(p.domaine||'').replace(/"/g,'""')}"`,
    `"${(p.administration||'').replace(/"/g,'""')}"`,
    `"${(p.delai||'').replace(/"/g,'""')}"`,
    `"${(p.cout||'').replace(/"/g,'""')}"`,
    p.etapes.length,
    p.documents.length,
    `"${(p.url_complete||'').replace(/"/g,'""')}"`,
  ].join(';'));
  fs.writeFileSync(OUT_CSV, bom + [header, ...lignes].join('\n'), 'utf-8');
  console.log(`✅ CSV : ${OUT_CSV}`);

  // ─── Rapport ────────────────────────────────────────────────────────────────
  const rapport = {
    ville: 'Douala',
    date: new Date().toISOString(),
    total: URLS.length,
    succes: ok,
    echecs: erreurs.length,
    taux_succes: `${Math.round(ok / URLS.length * 100)}%`,
    urls_echouees: erreurs,
    par_domaine: URLS.reduce((acc, u) => {
      acc[u.domaine] = (acc[u.domaine] || 0) + 1;
      return acc;
    }, {}),
  };
  fs.writeFileSync(OUT_REPORT, JSON.stringify(rapport, null, 2), 'utf-8');
  console.log(`✅ Rapport : ${OUT_REPORT}`);

  // ─── Résumé console ─────────────────────────────────────────────────────────
  console.log('\n' + '='.repeat(55));
  console.log('📊 SCRAPING DOUALA — RÉSUMÉ');
  console.log('='.repeat(55));
  console.log(`Succès  : ${ok}/${URLS.length} (${rapport.taux_succes})`);
  console.log(`Échecs  : ${erreurs.length}`);
  if (erreurs.length) {
    console.log('\nURLs échouées :');
    erreurs.forEach(u => console.log(`  - ${u}`));
  }
  console.log('\n🎯 Étape suivante :');
  console.log('   node migrate_multi_villes.js   → fusionner dans la DB commune');
}

main().catch(e => {
  console.error('❌ Erreur fatale :', e.message);
  process.exit(1);
});
