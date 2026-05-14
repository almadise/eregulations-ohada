// auto_conflict.js
// Analyse automatique loi de finances vs procédures eRegulations via API Claude
// Usage : node auto_conflict.js loi_finances_2026.md
// Relancer chaque année avec la nouvelle LF : node auto_conflict.js loi_finances_2027.md

const fs   = require('fs');
const pool = require('./pg_pool');

const LOI_FILE = process.argv[2];
if (!LOI_FILE) {
  console.error('Usage : node auto_conflict.js <fichier_loi.md>');
  process.exit(1);
}
if (!fs.existsSync(LOI_FILE)) {
  console.error(`Fichier introuvable : ${LOI_FILE}`);
  process.exit(1);
}

// --- 1. Lire la loi de finances ---
console.log(`📄 Lecture de ${LOI_FILE}...`);
const loiContent = fs.readFileSync(LOI_FILE, 'utf-8');

// --- 2. Lire les procédures de la DB ---
async function chargerProcedures() {
  console.log('🗄️  Lecture des procédures eRegulations...');
  const res = await pool.query(`
    SELECT p.id, p.titre, p.domaine, p.description, p.cout, p.delai,
           STRING_AGG(d.nom_document, ' | ') AS documents
    FROM procedures p
    LEFT JOIN documents d ON d.procedure_fk = p.id
    GROUP BY p.id
  `);
  await pool.end();
  return res.rows;
}

// --- 3. Analyse Claude ---
function decouper(texte, tailleMax = 80000) {
  const chunks = [];
  for (let i = 0; i < texte.length; i += tailleMax) {
    chunks.push(texte.slice(i, i + tailleMax));
  }
  return chunks;
}

async function analyserChunk(proceduresResume, chunk, chunkNum, total) {
  console.log(`\n🤖 Analyse partie ${chunkNum}/${total} par Claude...`);

  const prompt = `Tu es un expert en droit fiscal et douanier camerounais.

Voici la liste des procédures administratives de la base eRegulations :
${proceduresResume}

Voici un extrait de la Loi de Finances 2026 du Cameroun (partie ${chunkNum}/${total}) :
---
${chunk}
---

Ta mission : identifier TOUS les articles de cet extrait qui modifient, complètent, remplacent ou contredisent une ou plusieurs procédures eRegulations listées ci-dessus.

Pour chaque conflit ou mise à jour détecté, génère un objet JSON avec exactement ces champs :
- "procedure_titre" : titre exact ou approximatif de la procédure eRegulations concernée
- "article" : référence de l'article de la LF 2026 (ex: "Article C 38", "Article 14")
- "domaine" : un des 5 domaines (Création d'entreprise | Paiement des impôts | Permis de construire | Transfert de propriété | Commerce transfrontalier)
- "type_changement" : un parmi (cout | delai | documents | procedure | regime_fiscal | sanction | exoneration | cadre_reglementaire | suppression)
- "ancienne_valeur" : ce que dit eRegulations ou la loi antérieure (sois précis)
- "nouvelle_valeur" : ce que dit la LF 2026 (cite les montants, taux, délais exacts en FCFA ou %)
- "note" : explication claire en français simple pour un entrepreneur non-juriste
- "source" : "Loi de finances 2026"
- "date_entree_vigueur" : "2026-01-01" sauf mention contraire
- "priorite" : "HAUTE" | "MOYENNE" | "BASSE" selon l'impact sur les entrepreneurs

IMPORTANT :
- Si un article ne concerne aucune procédure eRegulations, ne l'inclus pas
- Les articles "sans changement" ou purement budgétaires (dotations, CAS) sont à ignorer
- Sois exhaustif sur les articles fiscaux (CGI), douaniers et ceux fixant des tarifs en FCFA
- Réponds UNIQUEMENT avec un tableau JSON valide, sans texte avant ni après, sans balises markdown

Si aucun conflit n'est détecté dans cet extrait, réponds exactement : []`;

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY manquant dans .env');

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: 8000,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`API Claude erreur ${response.status}: ${err}`);
  }

  const data = await response.json();
  const text = data.content.map(b => b.text || '').join('').trim();
  const clean = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();

  try {
    return JSON.parse(clean);
  } catch {
    console.warn(`⚠️  Réponse non-JSON pour chunk ${chunkNum}, tentative de récupération...`);
    const match = clean.match(/\[[\s\S]*\]/);
    if (match) return JSON.parse(match[0]);
    console.warn('   Chunk ignoré (pas de JSON valide)');
    return [];
  }
}

// --- Pipeline principal ---
async function main() {
  const procedures = await chargerProcedures();
  console.log(`✅ ${procedures.length} procédures chargées`);

  const proceduresResume = procedures
    .map(p => `[ID:${p.id}] ${p.domaine} > "${p.titre}" | Coût: ${p.cout || 'N/D'} | Délai: ${p.delai || 'N/D'}`)
    .join('\n');

  const loiChunks = decouper(loiContent);
  console.log(`📦 Loi découpée en ${loiChunks.length} partie(s) pour analyse`);

  const allConflits = [];

  for (let i = 0; i < loiChunks.length; i++) {
    try {
      const conflits = await analyserChunk(proceduresResume, loiChunks[i], i + 1, loiChunks.length);
      if (Array.isArray(conflits)) {
        allConflits.push(...conflits);
        console.log(`   → ${conflits.length} conflit(s) détecté(s)`);
      }
      if (i < loiChunks.length - 1) {
        console.log('   ⏳ Pause 3s...');
        await new Promise(r => setTimeout(r, 3000));
      }
    } catch (e) {
      console.error(`   ❌ Erreur chunk ${i + 1}: ${e.message}`);
    }
  }

  // Dédoublonner
  const seen = new Set();
  const unique = allConflits.filter(c => {
    const key = `${c.procedure_titre}__${c.article}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Trier
  const prioriteOrdre = { 'HAUTE': 0, 'MOYENNE': 1, 'BASSE': 2 };
  unique.sort((a, b) => {
    const pA = prioriteOrdre[a.priorite] ?? 3;
    const pB = prioriteOrdre[b.priorite] ?? 3;
    if (pA !== pB) return pA - pB;
    return (a.domaine || '').localeCompare(b.domaine || '');
  });

  const outFile = 'conflits.json';
  fs.writeFileSync(outFile, JSON.stringify(unique, null, 2), 'utf-8');

  const parPriorite = { HAUTE: 0, MOYENNE: 0, BASSE: 0 };
  const parDomaine = {};
  for (const c of unique) {
    parPriorite[c.priorite] = (parPriorite[c.priorite] || 0) + 1;
    parDomaine[c.domaine] = (parDomaine[c.domaine] || 0) + 1;
  }

  console.log('\n' + '='.repeat(55));
  console.log('✅ ANALYSE TERMINÉE');
  console.log('='.repeat(55));
  console.log(`📊 Total conflits détectés : ${unique.length}`);
  console.log(`   🔴 Priorité HAUTE   : ${parPriorite.HAUTE || 0}`);
  console.log(`   🟡 Priorité MOYENNE : ${parPriorite.MOYENNE || 0}`);
  console.log(`   🟢 Priorité BASSE   : ${parPriorite.BASSE || 0}`);
  console.log('\n📂 Par domaine :');
  for (const [dom, nb] of Object.entries(parDomaine)) {
    console.log(`   ${dom}: ${nb}`);
  }
  console.log(`\n💾 Fichier généré : ${outFile}`);
  console.log('\nÉtape suivante : node link_conflits.js');
}

main().catch(e => {
  console.error('❌ Erreur fatale:', e.message);
  process.exit(1);
});
