'use strict';
/**
 * scrape_yaounde.js — Scraping complet de yaounde.eregulations.org
 *
 * Usage : node scrape_yaounde.js
 *
 * Sorties :
 *   procedures_yaounde.json   — données complètes (JSON)
 *   procedures_yaounde.csv    — tableau plat (CSV)
 *   rapport_yaounde.json      — rapport d'exécution
 */

const fs       = require('fs');
const path     = require('path');
const { chromium } = require('playwright');

const BASE_URL      = 'https://yaounde.eregulations.org';
const URLS_FILE     = path.join(__dirname, 'urls_yaounde.json');
const OUT_JSON      = path.join(__dirname, 'procedures_yaounde.json');
const OUT_CSV       = path.join(__dirname, 'procedures_yaounde.csv');
const OUT_RAPPORT   = path.join(__dirname, 'rapport_yaounde.json');

const USER_AGENT    =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ' +
  'AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/124.0.0.0 Safari/537.36';

const TIMEOUT_MS    = 60_000;
const MAX_RETRIES   = 2;
const DELAI_MS      = 1_500;
const JS_WAIT_MS    = 1_200;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function log(msg) {
  const ts = new Date().toISOString().slice(11, 19);
  console.log(`[${ts}] ${msg}`);
}

function extraireProcedureId(url) {
  const m = url.match(/\/procedure\/(\d+)\/(\d+)/);
  return m ? `${m[1]}_${m[2]}` : null;
}

// ── Extraction DOM d'une page procédure ──────────────────────────────────────

async function extrairePage(page, entree) {
  const data = await page.evaluate(() => {
    const txt = (el) => el?.innerText?.replace(/\s+/g, ' ').trim() ?? null;

    // Titre — dernier lien du breadcrumb
    const breadLinks = Array.from(document.querySelectorAll('#breadcrumb a'));
    const titre = breadLinks.length > 0
      ? breadLinks[breadLinks.length - 1].innerText.trim()
      : document.title.trim();

    // Étapes
    const etapes = Array.from(
      document.querySelectorAll('#listSteps .row-step .inner')
    ).map((el) => ({
      numero: parseInt(txt(el.querySelector('.nb')), 10) || null,
      titre:  txt(el.querySelector('a')),
      href:   el.querySelector('a')?.href ?? null,
    })).filter((e) => e.titre);

    // Documents requis
    const documents_requis = Array.from(
      document.querySelectorAll('#detailsPanel .req-item')
    ).map((el) => {
      const nom = txt(el.querySelector('.sumFormTitle'));
      if (!nom || nom.length < 2) return null;
      return {
        nom,
        obligatoire: el.classList.contains('mandatory') ? 1 : 0,
      };
    }).filter(Boolean);

    // Institutions ("Où aller")
    const ouAllerH2 = Array.from(
      document.querySelectorAll('#detailsPanel h2')
    ).find((h) => /où aller/i.test(h.innerText));
    const institutions = [];
    if (ouAllerH2) {
      const box = ouAllerH2.closest('.stepSummary2');
      box?.querySelectorAll('.sumFormTitle, .institution-name, .sumText strong').forEach((el) => {
        const v = txt(el);
        if (v && v.length > 1) institutions.push(v);
      });
    }

    // Résultats (documents obtenus)
    const resultatH2 = Array.from(
      document.querySelectorAll('#detailsPanel h2')
    ).find((h) => /résultats/i.test(h.innerText));
    const resultats = [];
    if (resultatH2) {
      const box = resultatH2.closest('.stepSummary2');
      box?.querySelectorAll('.sumFormTitle, .sumText .summa').forEach((el) => {
        const v = txt(el);
        if (v && v.length > 1) resultats.push(v);
      });
    }

    // Coût total
    const coutH2 = Array.from(
      document.querySelectorAll('#detailsPanel h2')
    ).find((h) => /coûte/i.test(h.innerText));
    let cout_total = null;
    let cout_details = null;
    if (coutH2) {
      const box = coutH2.closest('.stepSummary2');
      const sumEl = box?.querySelector('.summary-cost-sum');
      cout_total   = txt(sumEl) ?? null;
      const detailEl = box?.querySelector('.sumText');
      cout_details = txt(detailEl)?.slice(0, 800) ?? null;
    }

    // Durée
    const dureeH2 = Array.from(
      document.querySelectorAll('#detailsPanel h2')
    ).find((h) => /durée/i.test(h.innerText));
    let duree_min = null;
    let duree_max = null;
    let duree_raw = null;
    if (dureeH2) {
      const box  = dureeH2.closest('.stepSummary2');
      const raw  = txt(box?.querySelector('.sumText, .summary-duration'));
      if (raw) {
        duree_raw = raw.slice(0, 400);
        // Cherche "Durée totale: X j   Y j"
        const m = raw.match(/[Dd]ur[eé]e\s+totale\s*:\s*([\d,\.]+\s*[jh\.mn]+)\s+([\d,\.]+\s*[jh\.mn]+)/i);
        if (m) { duree_min = m[1].trim(); duree_max = m[2].trim(); }
        else {
          const m2 = raw.match(/[Dd]ur[eé]e\s+totale\s*:\s*([\w\s\.]+?)(?:\s{2,}|$)/i);
          if (m2) duree_min = m2[1].trim();
        }
      }
    }

    // Base légale
    const loiH2 = Array.from(
      document.querySelectorAll('#detailsPanel h2')
    ).find((h) => /base l[eé]gale/i.test(h.innerText));
    const bases_legales = [];
    if (loiH2) {
      const box = loiH2.closest('.stepSummary2');
      box?.querySelectorAll('.sumFormTitle, .sumText .summa, .sumTitle').forEach((el) => {
        const v = txt(el);
        if (v && v.length > 3) bases_legales.push(v);
      });
    }

    return {
      titre,
      etapes,
      documents_requis,
      institutions,
      resultats,
      cout_total,
      cout_details,
      duree_min,
      duree_max,
      duree_raw,
      bases_legales,
    };
  });

  return data;
}

// ── Crawl principal ───────────────────────────────────────────────────────────

async function crawlAll(urls) {
  const succes = [];
  const echecs = [];

  log(`=== Scraping yaounde.eregulations.org — ${urls.length} procédures ===\n`);

  let browser;
  try {
    browser = await chromium.launch({ headless: true });

    for (let i = 0; i < urls.length; i++) {
      const entree = urls[i];
      const urlComplete = `${BASE_URL}${entree.url}`;
      const label = `[${i + 1}/${urls.length}] ${entree.procedure}`;
      let reussi = false;

      for (let tentative = 1; tentative <= MAX_RETRIES + 1; tentative++) {
        const context = await browser.newContext({
          userAgent: USER_AGENT,
          locale:    'fr-FR',
          viewport:  { width: 1280, height: 900 },
          extraHTTPHeaders: { 'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8' },
        });
        const page = await context.newPage();

        await page.route('**/*', (route) => {
          const type = route.request().resourceType();
          ['image', 'media', 'font'].includes(type) ? route.abort() : route.continue();
        });

        try {
          log(`${label} (tentative ${tentative})…`);
          await page.goto(urlComplete, { waitUntil: 'domcontentloaded', timeout: TIMEOUT_MS });
          await sleep(JS_WAIT_MS);

          const data = await extrairePage(page, entree);

          const record = {
            procedure_id:     extraireProcedureId(entree.url),
            titre:            data.titre || entree.procedure,
            domaine:          entree.domaine,
            nb_etapes:        data.etapes.length,
            etapes:           data.etapes,
            nb_documents:     data.documents_requis.length,
            documents_requis: data.documents_requis,
            institutions:     data.institutions,
            resultats:        data.resultats,
            cout_total:       data.cout_total,
            cout_details:     data.cout_details,
            duree_min:        data.duree_min,
            duree_max:        data.duree_max,
            duree_raw:        data.duree_raw,
            bases_legales:    data.bases_legales,
            url:              urlComplete,
            date_scraping:    new Date().toISOString(),
          };

          succes.push(record);
          reussi = true;

          log(
            `  ✓ "${record.titre}" — ${record.nb_etapes} étapes` +
            (record.cout_total ? `, coût: ${record.cout_total}` : '') +
            (record.duree_min  ? `, durée: ${record.duree_min}` : (record.duree_max ? `–${record.duree_max}` : ''))
          );

          await context.close();
          break;

        } catch (err) {
          await context.close();
          log(`  ✗ Tentative ${tentative} — ${err.message.slice(0, 100)}`);
          if (tentative <= MAX_RETRIES) {
            log('  → Nouvel essai dans 3s…');
            await sleep(3_000);
          }
        }
      }

      if (!reussi) {
        echecs.push({ url: urlComplete, procedure: entree.procedure, domaine: entree.domaine });
        log(`  ✗✗ Échec définitif : ${urlComplete}`);
      }

      if (i < urls.length - 1) await sleep(DELAI_MS);
    }

  } finally {
    if (browser) await browser.close();
  }

  log(`\n[CRAWLER] Terminé — ${succes.length} succès, ${echecs.length} échecs`);
  return { succes, echecs };
}

// ── Export CSV ────────────────────────────────────────────────────────────────

function toCSV(procedures) {
  const escape = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v).replace(/"/g, '""');
    return /[",\n\r]/.test(s) ? `"${s}"` : s;
  };

  const headers = [
    'procedure_id', 'domaine', 'titre', 'nb_etapes', 'nb_documents',
    'cout_total', 'duree_min', 'duree_max',
    'institutions', 'resultats', 'etapes', 'documents_requis',
    'bases_legales', 'url', 'date_scraping',
  ];

  const rows = procedures.map((p) => [
    p.procedure_id,
    p.domaine,
    p.titre,
    p.nb_etapes,
    p.nb_documents,
    p.cout_total,
    p.duree_min,
    p.duree_max,
    (p.institutions ?? []).join(' | '),
    (p.resultats    ?? []).join(' | '),
    (p.etapes       ?? []).map((e) => `${e.numero}. ${e.titre}`).join(' | '),
    (p.documents_requis ?? []).map((d) => d.nom).join(' | '),
    (p.bases_legales ?? []).join(' | '),
    p.url,
    p.date_scraping,
  ]);

  const lines = [headers.join(','), ...rows.map((r) => r.map(escape).join(','))];
  return lines.join('\n');
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const debut = new Date();

  if (!fs.existsSync(URLS_FILE)) {
    console.error(`[ERREUR] Introuvable : ${URLS_FILE}`);
    process.exit(1);
  }
  const urls = JSON.parse(fs.readFileSync(URLS_FILE, 'utf8'));

  const { succes, echecs } = await crawlAll(urls);

  // JSON complet
  fs.writeFileSync(OUT_JSON, JSON.stringify(succes, null, 2), 'utf8');
  log(`\nJSON écrit → ${OUT_JSON}`);

  // CSV plat
  fs.writeFileSync(OUT_CSV, '\uFEFF' + toCSV(succes), 'utf8'); // BOM pour Excel
  log(`CSV  écrit → ${OUT_CSV}`);

  // Rapport
  const fin    = new Date();
  const rapport = {
    timestamp_debut:  debut.toISOString(),
    timestamp_fin:    fin.toISOString(),
    duree_secondes:   Math.round((fin - debut) / 1000),
    total_urls:       urls.length,
    succes:           succes.length,
    echecs:           echecs.length,
    repartition_domaine: succes.reduce((acc, p) => {
      acc[p.domaine] = (acc[p.domaine] ?? 0) + 1;
      return acc;
    }, {}),
    urls_echouees: echecs,
  };
  fs.writeFileSync(OUT_RAPPORT, JSON.stringify(rapport, null, 2), 'utf8');
  log(`Rapport écrit → ${OUT_RAPPORT}`);

  log('\n╔══════════════════════════════════════════╗');
  log('║       RAPPORT SCRAPING YAOUNDÉ FINAL     ║');
  log('╠══════════════════════════════════════════╣');
  log(`║  Durée         : ${String(rapport.duree_secondes + 's').padEnd(23)}║`);
  log(`║  Total URLs    : ${String(urls.length).padEnd(23)}║`);
  log(`║  Succès        : ${String(succes.length).padEnd(23)}║`);
  log(`║  Échecs        : ${String(echecs.length).padEnd(23)}║`);
  log('╠══════════════════════════════════════════╣');
  for (const [domaine, nb] of Object.entries(rapport.repartition_domaine)) {
    const ligne = `  ${nb}x ${domaine}`;
    log(`║  ${ligne.padEnd(40)}║`);
  }
  log('╚══════════════════════════════════════════╝');
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
