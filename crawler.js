'use strict';
/**
 * crawler.js — Scraping des procédures eRegulations Garoua
 * Plateforme UNCTAD — garoua.eregulations.org
 *
 * Structure réelle du DOM (vérifiée par inspection) :
 *   #ficheStep
 *     #breadcrumb        → dernière <a> = titre de la procédure
 *     #tableContent
 *       #listSteps       → .row-step .inner (.nb + a)  = liste étapes
 *       #detailsPanel    → sections .stepSummary2.box :
 *         [0] headerDetails  (navigation)
 *         [1] vide
 *         [2] "Où aller"      → .sumForm institution
 *         [3] "Résultats"
 *         [4] "Documents"     → .req-item .sumFormTitle
 *         [5] "Combien ça coûte ?" → .summary-cost-sum
 *         [6] "Durée"         → .summary-duration
 *         [7] "Base légale"
 */

const { chromium } = require('playwright');

const BASE_URL      = 'https://garoua.eregulations.org';
const USER_AGENT    =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ' +
  'AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/124.0.0.0 Safari/537.36';

const TIMEOUT_MS    = 60_000;
const MAX_RETRIES   = 2;
const DELAI_REQUETE = 2_000; // ms entre chaque page (politeness)
const JS_WAIT_MS    = 1_200; // attente post-domcontentloaded pour le JS inline

// ── Helpers ──────────────────────────────────────────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function extraireProcedureId(url) {
  const m = url.match(/\/procedure\/(\d+)\/(\d+)/);
  return m ? `${m[1]}_${m[2]}` : null;
}

// ── Extraction du contenu d'une page procédure ───────────────────────────────

async function extraireProcedure(page, entree) {
  const urlComplete = `${BASE_URL}${entree.url}`;

  const data = await page.evaluate(() => {
    const txt = (el) => el?.innerText?.replace(/\s+/g, ' ').trim() ?? null;

    // ── Titre ───────────────────────────────────────────────────────────────
    // Dernier lien du breadcrumb = nom de la procédure
    const breadLinks = Array.from(document.querySelectorAll('#breadcrumb a'));
    const titre = breadLinks.length > 0
      ? breadLinks[breadLinks.length - 1].innerText.trim()
      : txt(document.querySelector('title'));

    // ── Étapes ──────────────────────────────────────────────────────────────
    // #listSteps contient les .row-step avec numéro et titre
    const etapes = Array.from(
      document.querySelectorAll('#listSteps .row-step .inner')
    ).map((el) => ({
      numero:      parseInt(txt(el.querySelector('.nb')), 10) || null,
      titre:       txt(el.querySelector('a')),
      href:        el.querySelector('a')?.href ?? null,
    })).filter((e) => e.titre);

    // ── Documents requis ────────────────────────────────────────────────────
    // Section 4 du detailsPanel : h2 "Documents nécessaires"
    const documents_requis = Array.from(
      document.querySelectorAll('#detailsPanel .req-item')
    ).map((el) => {
      const nom = txt(el.querySelector('.sumFormTitle'));
      if (!nom || nom.length < 2) return null;
      const obligatoire = el.classList.contains('mandatory') ? 1 : 0;
      return { nom, obligatoire };
    }).filter(Boolean);

    // ── Administration ──────────────────────────────────────────────────────
    // Section "Où aller" : cherche la première institution listée
    const ouAllerSection = Array.from(
      document.querySelectorAll('#detailsPanel h2')
    ).find((h) => /où aller/i.test(h.innerText));

    let administration = null;
    if (ouAllerSection) {
      const box = ouAllerSection.closest('.stepSummary2');
      // Cherche le nom de l'institution (.sumForm strong, .institution, ou premier .sumForm)
      const instEl = box?.querySelector('.sumFormTitle, .institution-name, .sumForm strong, .sumText strong');
      administration = txt(instEl) ?? txt(box?.querySelector('.sumText'))?.split('\n')[0] ?? null;
    }

    // ── Coût ─────────────────────────────────────────────────────────────────
    // Section "Combien ça coûte ?" → .summary-cost-sum
    const coutSection = Array.from(
      document.querySelectorAll('#detailsPanel h2')
    ).find((h) => /coûte/i.test(h.innerText));

    let cout = null;
    if (coutSection) {
      const box = coutSection.closest('.stepSummary2');
      // Texte condensé : "CFA 1,000" ou "Gratuit"
      const costSumEl = box?.querySelector('.summary-cost-sum');
      cout = txt(costSumEl) ?? txt(box?.querySelector('.sumText'))?.slice(0, 300) ?? null;
    }

    // ── Délai ─────────────────────────────────────────────────────────────────
    // Section "Durée" → ligne "Durée totale: X j Y j"
    const dureeSection = Array.from(
      document.querySelectorAll('#detailsPanel h2')
    ).find((h) => /durée/i.test(h.innerText));

    let delai = null;
    if (dureeSection) {
      const box = dureeSection.closest('.stepSummary2');
      // Cherche la ligne "Durée totale"
      const summaryText = txt(box?.querySelector('.sumText, .summary-duration'));
      if (summaryText) {
        // Extrait "min … max …" ou "Durée totale: X j"
        const match = summaryText.match(/[Dd]urée totale[^.]*?(\d[\w\s,]+)/);
        delai = match ? match[0].trim() : summaryText.slice(0, 200);
      }
    }

    // ── Description ──────────────────────────────────────────────────────────
    // Résultats de la procédure (premier texte significatif)
    const resultatSection = Array.from(
      document.querySelectorAll('#detailsPanel h2')
    ).find((h) => /résultats/i.test(h.innerText));

    let description = null;
    if (resultatSection) {
      const box = resultatSection.closest('.stepSummary2');
      const items = Array.from(box?.querySelectorAll('.sumFormTitle, .sumText .summa') ?? [])
        .map((e) => txt(e)).filter(Boolean);
      description = items.join('; ') || null;
    }

    // ── HTML brut (backup) ───────────────────────────────────────────────────
    const raw_html = document.querySelector('#detailsPanel')?.innerHTML?.slice(0, 80_000) ?? null;

    return { titre, etapes, documents_requis, administration, cout, delai, description, raw_html };
  });

  return {
    procedure_id:   extraireProcedureId(entree.url),
    titre:          data.titre || entree.procedure,
    domaine:        entree.domaine,
    description:    data.description,
    etapes:         data.etapes,
    documents_requis: data.documents_requis,
    delai:          data.delai,
    cout:           data.cout,
    administration: data.administration,
    url:            urlComplete,
    date_scraping:  new Date().toISOString(),
    raw_html:       data.raw_html,
  };
}

// ── Crawl principal ───────────────────────────────────────────────────────────

/**
 * @param {Array}    urls     — tableau d'objets { url, domaine, procedure }
 * @param {Function} onResult — callback(data) appelé après chaque succès
 * @returns {{ succes: Array, echecs: Array }}
 */
async function crawl(urls, onResult) {
  const succes = [];
  const echecs = [];

  console.log(`\n[CRAWLER] Démarrage — ${urls.length} procédures à scraper\n`);

  let browser;
  try {
    browser = await chromium.launch({ headless: true });

    for (let i = 0; i < urls.length; i++) {
      const entree   = urls[i];
      const label    = `[${i + 1}/${urls.length}] ${entree.procedure}`;
      let   reussi   = false;

      for (let tentative = 1; tentative <= MAX_RETRIES + 1; tentative++) {
        const context = await browser.newContext({
          userAgent:        USER_AGENT,
          locale:           'fr-FR',
          viewport:         { width: 1280, height: 900 },
          extraHTTPHeaders: { 'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8' },
        });
        const page = await context.newPage();

        // Bloque images et fonts seulement (CSS nécessaire pour le rendu SPA)
        await page.route('**/*', (route) => {
          const type = route.request().resourceType();
          ['image', 'media', 'font'].includes(type) ? route.abort() : route.continue();
        });

        try {
          const urlComplete = `${BASE_URL}${entree.url}`;
          console.log(`${label} (tentative ${tentative})…`);

          await page.goto(urlComplete, { waitUntil: 'domcontentloaded', timeout: TIMEOUT_MS });

          // Attente courte pour le JS inline de rendu
          await sleep(JS_WAIT_MS);

          const data = await extraireProcedure(page, entree);

          succes.push(data);
          reussi = true;

          console.log(
            `  ✓ "${data.titre}" — ${data.etapes.length} étapes, ` +
            `${data.documents_requis.length} docs` +
            (data.cout  ? `, coût: ${data.cout.slice(0, 40)}`  : '') +
            (data.delai ? `, délai: ${data.delai.slice(0, 40)}` : '')
          );

          if (typeof onResult === 'function') await onResult(data);

          await context.close();
          break;

        } catch (err) {
          await context.close();
          console.warn(`  ✗ Tentative ${tentative} — ${err.message.slice(0, 100)}`);
          if (tentative <= MAX_RETRIES) {
            console.log(`  → Nouvel essai dans 3s…`);
            await sleep(3_000);
          }
        }
      }

      if (!reussi) {
        echecs.push({ url: entree.url, procedure: entree.procedure, domaine: entree.domaine });
        console.error(`  ✗✗ Échec définitif : ${entree.url}`);
      }

      if (i < urls.length - 1) await sleep(DELAI_REQUETE);
    }

  } finally {
    if (browser) await browser.close();
  }

  console.log(`\n[CRAWLER] Terminé — ${succes.length} succès, ${echecs.length} échecs\n`);
  return { succes, echecs };
}

module.exports = { crawl };
