'use strict';
/**
 * merge_villes.js — Fusion Garoua + Yaoundé + Douala en dataset comparatif
 *
 * Usage : node merge_villes.js
 *
 * Sorties :
 *   procedures_cameroun.json   — toutes les procédures, champ "ville" ajouté
 *   procedures_cameroun.csv    — tableau plat comparatif (Excel-compatible)
 *   comparatif_domaines.json   — synthèse par domaine × ville
 */

const fs   = require('fs');
const path = require('path');

const OUT_JSON  = path.join(__dirname, 'procedures_cameroun.json');
const OUT_CSV   = path.join(__dirname, 'procedures_cameroun.csv');
const OUT_SYNTH = path.join(__dirname, 'comparatif_domaines.json');

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Extrait un montant numérique depuis une chaîne coût. */
function parseCout(s) {
  if (!s) return null;
  const m = s.replace(/\s/g, '').match(/[\d,]+(?:\.\d+)?/g);
  if (!m) return null;
  // Prend le plus grand nombre trouvé (évite "2 %" ou "1,000,000")
  const nums = m.map((n) => parseFloat(n.replace(/,/g, '').replace(/\./g, (_, o, str) =>
    str.indexOf('.') === o && str.split('.').length === 2 ? '.' : ''
  ))).filter(Number.isFinite);
  return nums.length ? Math.max(...nums) : null;
}

/** Parse un montant CFA proprement (virgule = séparateur milliers). */
function parseCoutCFA(s) {
  if (!s) return null;
  // Cherche le pattern "CFA X,XXX" ou "CFA X.XXX"
  const m = s.match(/CFA\s*([\d,\.]+)/i);
  if (!m) return null;
  const raw = m[1];
  // Si une seule virgule/point et ≤ 2 chiffres après → décimal, sinon milliers
  const cleaned = raw.replace(/,/g, '');
  return parseFloat(cleaned) || null;
}

/** Extrait durée min/max depuis la chaîne Garoua "Durée totale: X j Y j dont…" */
function parseDureeGaroua(delai) {
  if (!delai) return { duree_min: null, duree_max: null };
  const m = delai.match(/[Dd]ur[eé]e\s+totale\s*:\s*([\d]+\s*[jh][^\d]*)\s+([\d]+\s*[jh])/i);
  if (m) return { duree_min: m[1].trim(), duree_max: m[2].trim() };
  const m2 = delai.match(/[Dd]ur[eé]e\s+totale\s*:\s*([\d]+\s*[jh][^\n]*)/i);
  if (m2) return { duree_min: m2[1].trim(), duree_max: null };
  return { duree_min: null, duree_max: null };
}

/** Extrait une durée en jours (nombre) depuis une chaîne "X j" ou "X j–Y j". */
function dureeEnJours(s) {
  if (!s) return null;
  const m = s.match(/(\d+)\s*j/i);
  return m ? parseInt(m[1], 10) : null;
}

// ── Normalisation Garoua (format DB export) ───────────────────────────────────

function normaliserGaroua(raw) {
  const { duree_min, duree_max } = parseDureeGaroua(raw.delai);
  return {
    ville:            'Garoua',
    procedure_id:     raw.procedure_id,
    titre:            raw.titre,
    domaine:          raw.domaine,
    nb_etapes:        (raw.etapes ?? []).length,
    etapes:           (raw.etapes ?? []).map((e) => ({
                        numero: e.numero,
                        titre:  e.titre_etape,
                      })),
    nb_documents:     (raw.documents_requis ?? []).length,
    documents_requis: (raw.documents_requis ?? []).map((d) => ({
                        nom:        d.nom_document,
                        obligatoire: d.obligatoire,
                      })),
    institutions:     raw.administration ? [raw.administration.split(/\n|  +/)[0].trim()] : [],
    resultats:        raw.description ? [raw.description] : [],
    cout_total:       raw.cout,
    cout_fcfa:        parseCoutCFA(raw.cout),
    duree_min,
    duree_max,
    duree_min_jours:  dureeEnJours(duree_min),
    duree_max_jours:  dureeEnJours(duree_max),
    bases_legales:    [],
    url:              raw.url,
    date_scraping:    raw.date_scraping,
  };
}

// ── Normalisation Yaoundé / Douala (nouveau format) ───────────────────────────

function normaliserNouveauFormat(raw, ville) {
  return {
    ville,
    procedure_id:     raw.procedure_id,
    titre:            raw.titre,
    domaine:          raw.domaine,
    nb_etapes:        raw.nb_etapes ?? (raw.etapes ?? []).length,
    etapes:           (raw.etapes ?? []).map((e) => ({ numero: e.numero, titre: e.titre })),
    nb_documents:     raw.nb_documents ?? (raw.documents_requis ?? []).length,
    documents_requis: (raw.documents_requis ?? []).map((d) => ({
                        nom:        d.nom,
                        obligatoire: d.obligatoire,
                      })),
    institutions:     raw.institutions ?? [],
    resultats:        raw.resultats ?? [],
    cout_total:       raw.cout_total,
    cout_fcfa:        parseCoutCFA(raw.cout_total),
    duree_min:        raw.duree_min,
    duree_max:        raw.duree_max,
    duree_min_jours:  dureeEnJours(raw.duree_min),
    duree_max_jours:  dureeEnJours(raw.duree_max),
    bases_legales:    raw.bases_legales ?? [],
    url:              raw.url,
    date_scraping:    raw.date_scraping,
  };
}

// ── Export CSV ────────────────────────────────────────────────────────────────

function toCSV(procedures) {
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v).replace(/"/g, '""');
    return /[",\n\r]/.test(s) ? `"${s}"` : s;
  };

  const headers = [
    'ville', 'domaine', 'titre', 'procedure_id',
    'nb_etapes', 'nb_documents',
    'cout_total', 'cout_fcfa',
    'duree_min', 'duree_max', 'duree_min_jours', 'duree_max_jours',
    'institutions', 'resultats', 'etapes', 'documents_requis',
    'bases_legales', 'url', 'date_scraping',
  ];

  const rows = procedures.map((p) => [
    p.ville,
    p.domaine,
    p.titre,
    p.procedure_id,
    p.nb_etapes,
    p.nb_documents,
    p.cout_total,
    p.cout_fcfa,
    p.duree_min,
    p.duree_max,
    p.duree_min_jours,
    p.duree_max_jours,
    (p.institutions     ?? []).join(' | '),
    (p.resultats        ?? []).join(' | '),
    (p.etapes           ?? []).map((e) => `${e.numero ?? ''}. ${e.titre ?? ''}`).join(' | '),
    (p.documents_requis ?? []).map((d) => d.nom).join(' | '),
    (p.bases_legales    ?? []).join(' | '),
    p.url,
    p.date_scraping,
  ]);

  return [headers.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
}

// ── Synthèse comparative par domaine × ville ──────────────────────────────────

function synthese(procedures) {
  const index = {};

  for (const p of procedures) {
    const key = p.domaine;
    if (!index[key]) index[key] = {};
    if (!index[key][p.ville]) index[key][p.ville] = {
      nb_procedures: 0,
      cout_moyen_fcfa: null,
      duree_min_min_jours: null,
      duree_max_max_jours: null,
      procedures: [],
    };

    const slot = index[key][p.ville];
    slot.nb_procedures++;
    slot.procedures.push({
      titre:           p.titre,
      nb_etapes:       p.nb_etapes,
      cout_fcfa:       p.cout_fcfa,
      duree_min_jours: p.duree_min_jours,
      duree_max_jours: p.duree_max_jours,
      url:             p.url,
    });

    if (p.cout_fcfa !== null) {
      slot._couts = slot._couts ?? [];
      slot._couts.push(p.cout_fcfa);
    }
    if (p.duree_min_jours !== null) {
      slot.duree_min_min_jours = slot.duree_min_min_jours === null
        ? p.duree_min_jours
        : Math.min(slot.duree_min_min_jours, p.duree_min_jours);
    }
    if (p.duree_max_jours !== null) {
      slot.duree_max_max_jours = slot.duree_max_max_jours === null
        ? p.duree_max_jours
        : Math.max(slot.duree_max_max_jours, p.duree_max_jours);
    }
  }

  // Calcule coût moyen
  for (const domaine of Object.values(index)) {
    for (const ville of Object.values(domaine)) {
      if (ville._couts && ville._couts.length) {
        ville.cout_moyen_fcfa = Math.round(
          ville._couts.reduce((a, b) => a + b, 0) / ville._couts.length
        );
      }
      delete ville._couts;
    }
  }

  return index;
}

// ── Main ──────────────────────────────────────────────────────────────────────

function main() {
  console.log('Chargement des sources…');

  const garoua  = JSON.parse(fs.readFileSync(path.join(__dirname, 'export.json'),              'utf8'));
  const yaounde = JSON.parse(fs.readFileSync(path.join(__dirname, 'procedures_yaounde.json'),  'utf8'));
  const douala  = JSON.parse(fs.readFileSync(path.join(__dirname, 'procedures_douala.json'),   'utf8'));

  console.log(`  Garoua   : ${garoua.length} procédures`);
  console.log(`  Yaoundé  : ${yaounde.length} procédures`);
  console.log(`  Douala   : ${douala.length} procédures`);

  const merged = [
    ...garoua.map((r) => normaliserGaroua(r)),
    ...yaounde.map((r) => normaliserNouveauFormat(r, 'Yaoundé')),
    ...douala.map((r)  => normaliserNouveauFormat(r, 'Douala')),
  ];

  console.log(`\nTotal fusionné : ${merged.length} procédures`);

  // Tri : domaine → ville → titre
  merged.sort((a, b) =>
    a.domaine.localeCompare(b.domaine, 'fr') ||
    a.ville.localeCompare(b.ville, 'fr') ||
    a.titre.localeCompare(b.titre, 'fr')
  );

  // JSON complet
  fs.writeFileSync(OUT_JSON, JSON.stringify(merged, null, 2), 'utf8');
  console.log(`JSON écrit    → ${OUT_JSON}`);

  // CSV plat
  fs.writeFileSync(OUT_CSV, '\uFEFF' + toCSV(merged), 'utf8');
  console.log(`CSV  écrit    → ${OUT_CSV}`);

  // Synthèse comparative
  const synth = synthese(merged);
  fs.writeFileSync(OUT_SYNTH, JSON.stringify(synth, null, 2), 'utf8');
  console.log(`Synthèse écrite → ${OUT_SYNTH}`);

  // Affichage récap console
  console.log('\n╔══════════════════════════════════════════════════════════════╗');
  console.log('║          DATASET COMPARATIF — 3 VILLES DU CAMEROUN          ║');
  console.log('╠══════════════════════════════════════════════════════════════╣');

  const parVille = merged.reduce((acc, p) => {
    acc[p.ville] = (acc[p.ville] ?? 0) + 1; return acc;
  }, {});
  for (const [ville, nb] of Object.entries(parVille)) {
    console.log(`║  ${ville.padEnd(12)} : ${String(nb + ' procédures').padEnd(48)}║`);
  }
  console.log('╠══════════════════════════════════════════════════════════════╣');

  const domaines = [...new Set(merged.map((p) => p.domaine))].sort((a, b) => a.localeCompare(b, 'fr'));
  const villes   = ['Douala', 'Garoua', 'Yaoundé'];
  const header   = `║  ${'Domaine'.padEnd(32)} ${villes.map((v) => v.padEnd(8)).join(' ')}║`;
  console.log(header);
  console.log('╠══════════════════════════════════════════════════════════════╣');
  for (const dom of domaines) {
    const cols = villes.map((v) => {
      const nb = synth[dom]?.[v]?.nb_procedures ?? 0;
      return String(nb === 0 ? '–' : nb).padEnd(8);
    });
    console.log(`║  ${dom.padEnd(32)} ${cols.join(' ')}║`);
  }
  console.log('╚══════════════════════════════════════════════════════════════╝');
  console.log(`\nTotal : ${merged.length} procédures (${Object.keys(parVille).length} villes, ${domaines.length} domaines)`);
}

main();
