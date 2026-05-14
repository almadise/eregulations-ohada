// link_conflits.js
// Injecte les conflits détectés (conflits.json) dans la base PostgreSQL
// Usage : node link_conflits.js
// Prérequis : node migrate.js et node import_loi.js doivent avoir été lancés avant

const fs   = require('fs');
const pool = require('./pg_pool');

const CONFLITS_FILE = 'conflits.json';

if (!fs.existsSync(CONFLITS_FILE)) {
  console.error(`❌ Fichier introuvable : ${CONFLITS_FILE}`);
  console.error("   Lancez d'abord : node auto_conflict.js loi_finances_2026.md");
  process.exit(1);
}

const conflits = JSON.parse(fs.readFileSync(CONFLITS_FILE, 'utf-8'));

async function main() {
  // Vérifier que les tables existent
  const tablesRes = await pool.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name IN ('textes_legaux','mises_a_jour')
  `);
  const tables = tablesRes.rows.map(r => r.table_name);

  if (!tables.includes('textes_legaux') || !tables.includes('mises_a_jour')) {
    console.error("❌ Tables manquantes : lancez d'abord node migrate.js");
    process.exit(1);
  }

  console.log(`📂 ${conflits.length} conflit(s) à traiter depuis ${CONFLITS_FILE}\n`);

  const dateImport = new Date().toISOString();
  let ok = 0;
  let errProcedure = 0;
  let errTexte = 0;
  const avertissements = [];

  for (const c of conflits) {
    // 1. Trouver la procédure (recherche souple)
    const variantes = [
      `%${c.procedure_titre}%`,
      `%${c.procedure_titre.split(' ').slice(0, 3).join(' ')}%`,
      `%${c.procedure_titre.replace(/[''']/g, '%')}%`,
    ];

    let proc = null;
    for (const v of variantes) {
      const res = await pool.query(
        'SELECT id, titre, domaine FROM procedures WHERE titre ILIKE $1 LIMIT 1',
        [v]
      );
      if (res.rows.length) { proc = res.rows[0]; break; }
    }

    if (!proc) {
      avertissements.push({
        type: 'PROCÉDURE NON TROUVÉE',
        valeur: c.procedure_titre,
        article: c.article,
        conseil: 'Vérifiez le titre dans SELECT titre FROM procedures;',
      });
      errProcedure++;
      continue;
    }

    // 2. Insérer le texte légal s'il n'existe pas déjà
    await pool.query(
      `INSERT INTO textes_legaux
         (source, article, domaine, sujet, contenu, date_entree_vigueur, date_import)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT DO NOTHING`,
      [
        c.source || 'Loi de finances 2026',
        c.article,
        c.domaine,
        `${c.type_changement} — ${c.procedure_titre}`,
        `${c.ancienne_valeur}\n→ LF 2026 : ${c.nouvelle_valeur}\n\nNote : ${c.note}`,
        c.date_entree_vigueur || '2026-01-01',
        dateImport,
      ]
    );

    // 3. Récupérer l'ID du texte légal
    const texteRes = await pool.query(
      'SELECT id FROM textes_legaux WHERE source = $1 AND article = $2 LIMIT 1',
      [c.source || 'Loi de finances 2026', c.article]
    );

    if (!texteRes.rows.length) {
      avertissements.push({
        type: 'TEXTE LÉGAL NON TROUVÉ',
        valeur: c.article,
        conseil: 'Erreur inattendue après insertion — vérifiez la table textes_legaux',
      });
      errTexte++;
      continue;
    }

    // 4. Créer le lien procédure ↔ texte légal
    await pool.query(
      `INSERT INTO mises_a_jour
         (procedure_fk, texte_legal_fk, type_changement, ancienne_valeur, nouvelle_valeur, note)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        proc.id,
        texteRes.rows[0].id,
        c.type_changement,
        c.ancienne_valeur,
        c.nouvelle_valeur,
        c.note,
      ]
    );

    console.log(`✅ [${c.priorite || '?'}] "${proc.titre}" ↔ ${c.article}`);
    ok++;
  }

  // Rapport final
  console.log('\n' + '='.repeat(55));
  console.log("📊 RAPPORT D'INJECTION");
  console.log('='.repeat(55));
  console.log(`✅ Liens créés avec succès : ${ok}`);
  console.log(`⚠️  Procédures non trouvées : ${errProcedure}`);
  console.log(`❌ Erreurs textes légaux    : ${errTexte}`);

  if (avertissements.length > 0) {
    console.log('\n⚠️  AVERTISSEMENTS — à corriger manuellement :');
    for (const a of avertissements) {
      console.log(`\n   Type    : ${a.type}`);
      console.log(`   Valeur  : ${a.valeur}`);
      if (a.article) console.log(`   Article : ${a.article}`);
      console.log(`   Conseil : ${a.conseil}`);
    }
    console.log('\n💡 Vérifiez avec :');
    console.log('   psql -d eregulations_cameroun -c "SELECT id, titre FROM procedures;"');
  }

  if (ok > 0) {
    console.log('\n🎯 Étapes suivantes :');
    console.log('   1. node export.js         → générer procedures_full.json enrichi');
    console.log('   2. Injecter dans le prompt Claude Project');
  }
}

main()
  .catch(err => {
    console.error('❌ Erreur fatale :', err.message);
    process.exit(1);
  })
  .finally(() => pool.end());
