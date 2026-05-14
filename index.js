'use strict';
/**
 * index.js — Orchestrateur du pipeline eRegulations Garoua
 *
 * Ordre d'exécution :
 *   1. Initialise la base SQLite
 *   2. Charge urls.json
 *   3. Lance le crawler Playwright
 *   4. Insère chaque procédure en temps réel dans la DB
 *   5. Génère rapport_scraping.json
 */

const fs      = require('fs');
const path    = require('path');
const db      = require('./db');
const { crawl } = require('./crawler');

const URLS_FILE    = path.join(__dirname, 'urls.json');
const RAPPORT_FILE = path.join(__dirname, 'rapport_scraping.json');

// ── Utilitaires ──────────────────────────────────────────────────────────────

function log(msg) {
  const ts = new Date().toISOString().slice(11, 19); // HH:MM:SS
  console.log(`[${ts}] ${msg}`);
}

function groupBy(arr, key) {
  return arr.reduce((acc, item) => {
    const k = item[key] ?? 'Inconnu';
    acc[k]  = (acc[k] ?? 0) + 1;
    return acc;
  }, {});
}

// ── Pipeline principal ───────────────────────────────────────────────────────

async function main() {
  const debut = new Date();
  log('=== Pipeline eRegulations Garoua — démarrage ===');

  // ── 1. Init DB ─────────────────────────────────────────────────────────────
  log('Initialisation de la base SQLite…');
  await db.init();

  // ── 2. Chargement des URLs ─────────────────────────────────────────────────
  if (!fs.existsSync(URLS_FILE)) {
    console.error(`[ERREUR] Fichier introuvable : ${URLS_FILE}`);
    process.exit(1);
  }
  const urls = JSON.parse(fs.readFileSync(URLS_FILE, 'utf8'));
  log(`${urls.length} URLs chargées depuis urls.json`);

  // ── 3 & 4. Crawl + insertion en temps réel ────────────────────────────────
  const erreurInsert = [];

  const { succes, echecs } = await crawl(urls, async (data) => {
    // Callback appelé après chaque scraping réussi → insertion immédiate
    try {
      const id = await db.insertProcedure(data);
      log(`  [DB] Procédure #${id} insérée : "${data.titre}"`);
    } catch (err) {
      console.error(`  [DB ERREUR] ${data.url} : ${err.message}`);
      erreurInsert.push({ url: data.url, erreur: err.message });
    }
  });

  // ── 5. Rapport ─────────────────────────────────────────────────────────────
  const fin  = new Date();
  const duree = Math.round((fin - debut) / 1000);

  const statsDb = await db.statsParDomaine();

  const rapport = {
    timestamp_debut:     debut.toISOString(),
    timestamp_fin:       fin.toISOString(),
    duree_secondes:      duree,
    total_urls:          urls.length,
    succes:              succes.length,
    echecs:              echecs.length + erreurInsert.length,
    repartition_domaine: groupBy(succes, 'domaine'),
    stats_db:            statsDb,
    urls_echouees:       [
      ...echecs.map((e) => ({ url: e.url, procedure: e.procedure, raison: 'scraping_echec' })),
      ...erreurInsert.map((e) => ({ url: e.url, raison: 'insertion_db', erreur: e.erreur })),
    ],
  };

  fs.writeFileSync(RAPPORT_FILE, JSON.stringify(rapport, null, 2), 'utf8');

  // ── Résumé console ─────────────────────────────────────────────────────────
  log('');
  log('╔══════════════════════════════════════════╗');
  log('║         RAPPORT DE SCRAPING FINAL        ║');
  log('╠══════════════════════════════════════════╣');
  log(`║  Durée totale    : ${String(duree + 's').padEnd(22)}║`);
  log(`║  URLs traitées   : ${String(urls.length).padEnd(22)}║`);
  log(`║  Succès          : ${String(succes.length).padEnd(22)}║`);
  log(`║  Échecs          : ${String(rapport.echecs).padEnd(22)}║`);
  log('╠══════════════════════════════════════════╣');
  log('║  Répartition par domaine :               ║');
  for (const [domaine, nb] of Object.entries(rapport.repartition_domaine)) {
    const ligne = `  ${nb}x ${domaine}`;
    log(`║  ${ligne.padEnd(40)}║`);
  }
  log('╚══════════════════════════════════════════╝');
  log(`\nRapport écrit → ${RAPPORT_FILE}`);

  if (rapport.urls_echouees.length > 0) {
    log('\n⚠ URLs en échec :');
    rapport.urls_echouees.forEach((e) => log(`  - ${e.url} (${e.raison})`));
  }

  await db.close();
  log('\nPipeline terminé.');
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
