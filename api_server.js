// api_server.js
// API REST eRegulations Cameroun — Modèle freemium
// Usage : node api_server.js
// Prérequis : npm install express pg dotenv express-rate-limit uuid

require('dotenv').config();
const express    = require('express');
const { Pool }   = require('pg');
const rateLimit  = require('express-rate-limit');
const crypto     = require('crypto');

const app  = express();
const PORT = process.env.API_PORT || 3000;

// ─── Pool PostgreSQL ─────────────────────────────────────────────────────────
const pool = new Pool({
  host:     process.env.PG_HOST     || 'localhost',
  port:     parseInt(process.env.PG_PORT || '5432'),
  user:     process.env.PG_USER     || 'postgres',
  password: process.env.PG_PASSWORD || 'postgres',
  database: process.env.PG_DATABASE || 'eregulations_cameroun',
  max: 10,
});

// ─── Plans freemium ──────────────────────────────────────────────────────────
const PLANS = {
  free:       { quota: 100,    prix: '0 FCFA/mois',      label: 'Gratuit' },
  pro:        { quota: 5000,   prix: '15 000 FCFA/mois', label: 'Pro' },
  enterprise: { quota: 999999, prix: 'Sur devis',         label: 'Entreprise' },
};

app.use(express.json());

// ─── Rate limiting global (anti-abus sans clé) ───────────────────────────────
const globalLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 50,
  message: { error: 'Trop de requêtes. Créez une clé API sur /register.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(globalLimit);

// ════════════════════════════════════════════════════════════════════════════
// MIDDLEWARE : Authentification + quota
// ════════════════════════════════════════════════════════════════════════════
async function auth(req, res, next) {
  const apiKey = req.headers['x-api-key'] || req.query.api_key;

  if (!apiKey) {
    return res.status(401).json({
      error: 'Clé API manquante',
      message: 'Ajoutez le header X-Api-Key ou le paramètre ?api_key=',
      inscription: `POST http://localhost:${PORT}/register`,
    });
  }

  const client = await pool.connect();
  try {
    // Récupérer l'utilisateur
    const { rows } = await client.query(
      'SELECT * FROM api_users WHERE api_key = $1 AND actif = true',
      [apiKey]
    );

    if (rows.length === 0) {
      return res.status(403).json({ error: 'Clé API invalide ou désactivée' });
    }

    const user = rows[0];

    // Remettre le compteur à zéro si nouveau jour
    const today = new Date().toISOString().split('T')[0];
    if (user.reset_date !== today) {
      await client.query(
        'UPDATE api_users SET appels_jour = 0, reset_date = $1 WHERE id = $2',
        [today, user.id]
      );
      user.appels_jour = 0;
    }

    // Vérifier le quota
    const quota = PLANS[user.plan]?.quota || 100;
    if (user.appels_jour >= quota) {
      return res.status(429).json({
        error: 'Quota journalier atteint',
        plan: user.plan,
        quota,
        appels_utilises: user.appels_jour,
        reset: 'Demain à minuit',
        upgrade: `POST http://localhost:${PORT}/upgrade`,
      });
    }

    // Incrémenter le compteur
    await client.query(
      'UPDATE api_users SET appels_jour = appels_jour + 1 WHERE id = $1',
      [user.id]
    );

    // Attacher l'utilisateur à la requête
    req.user = user;
    req.quota = { quota, utilises: user.appels_jour + 1, restants: quota - user.appels_jour - 1 };

    // Logger l'appel (async, sans bloquer)
    const start = Date.now();
    res.on('finish', async () => {
      try {
        await pool.query(
          `INSERT INTO api_logs (user_fk, endpoint, methode, params, status_code, duree_ms)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [user.id, req.path, req.method,
           JSON.stringify({ ...req.query, ...req.params }),
           res.statusCode, Date.now() - start]
        );
      } catch (logErr) {
        console.error('Erreur lors du logging API :', logErr.message);
      }
    });

    next();
  } finally {
    client.release();
  }
}

// ─── Headers quota sur chaque réponse ────────────────────────────────────────
function quotaHeaders(req, res, next) {
  if (req.quota) {
    res.set('X-Quota-Limit',     req.quota.quota);
    res.set('X-Quota-Used',      req.quota.utilises);
    res.set('X-Quota-Remaining', req.quota.restants);
    res.set('X-Plan',            req.user?.plan || 'free');
  }
  next();
}

// ════════════════════════════════════════════════════════════════════════════
// ROUTES PUBLIQUES (sans clé API)
// ════════════════════════════════════════════════════════════════════════════

// GET / — Documentation de l'API
app.get('/', (req, res) => {
  res.json({
    nom: 'eRegulations Cameroun API',
    version: '1.0.0',
    description: 'API REST des procédures administratives du Cameroun (MINPMEESA)',
    source: 'eRegulations Garoua, Yaoundé, Douala + Loi de Finances 2026',
    stats: { procedures: 136, villes: 3, domaines: 7 },
    plans: PLANS,
    endpoints: {
      publics: {
        'POST /register':    'Créer une clé API gratuite',
        'GET  /stats':       'Statistiques globales de la base',
      },
      proteges: {
        'GET  /procedures':           'Liste paginée des procédures',
        'GET  /procedures/:id':       'Détail d\'une procédure',
        'GET  /search?q=':            'Recherche full-text',
        'GET  /domaines':             'Liste des domaines',
        'GET  /villes':               'Liste des villes',
        'GET  /comparatif':           'Comparaison inter-villes',
        'GET  /lf2026':               'Procédures mises à jour LF 2026',
        'GET  /me':                   'Infos compte et quota',
      },
    },
    authentification: 'Header X-Api-Key ou paramètre ?api_key=',
    inscription: `POST http://localhost:${PORT}/register`,
  });
});

// POST /register — Créer une clé API gratuite
app.post('/register', async (req, res) => {
  const { email, nom } = req.body;

  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Email valide requis' });
  }

  const client = await pool.connect();
  try {
    // Vérifier si email déjà enregistré
    const existing = await client.query(
      'SELECT api_key, plan FROM api_users WHERE email = $1',
      [email]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({
        error: 'Email déjà enregistré',
        api_key: existing.rows[0].api_key,
        plan: existing.rows[0].plan,
      });
    }

    const apiKey = `ercam_${crypto.randomBytes(24).toString('hex')}`;
    await client.query(
      `INSERT INTO api_users (email, api_key, plan, quota_jour)
       VALUES ($1, $2, 'free', $3)`,
      [email, apiKey, PLANS.free.quota]
    );

    res.status(201).json({
      message: 'Clé API créée avec succès',
      email,
      api_key: apiKey,
      plan: 'free',
      quota_jour: PLANS.free.quota,
      utilisation: `Ajoutez le header: X-Api-Key: ${apiKey}`,
    });
  } catch (err) {
    console.error('Erreur lors de /register :', err);
    res.status(500).json({ error: 'Une erreur interne est survenue lors de l\'enregistrement.' });
  } finally {
    client.release();
  }
});

// GET /stats — Statistiques publiques
app.get('/stats', async (req, res) => {
  const client = await pool.connect();
  try {
    const [procs, villes, etapes, docs, majs] = await Promise.all([
      client.query('SELECT COUNT(*) AS n FROM procedures'),
      client.query('SELECT COUNT(*) AS n FROM villes'),
      client.query('SELECT COUNT(*) AS n FROM etapes'),
      client.query('SELECT COUNT(*) AS n FROM documents'),
      client.query('SELECT COUNT(*) AS n FROM mises_a_jour'),
    ]);
    const parDomaine = await client.query(
      `SELECT domaine, COUNT(*) AS n FROM procedures GROUP BY domaine ORDER BY n DESC`
    );
    const parVille = await client.query(
      `SELECT v.nom, COUNT(p.id) AS n
       FROM procedures p JOIN villes v ON v.id = p.ville_fk
       GROUP BY v.nom ORDER BY v.nom`
    );
    res.json({
      procedures:       parseInt(procs.rows[0].n),
      villes:           parseInt(villes.rows[0].n),
      etapes:           parseInt(etapes.rows[0].n),
      documents:        parseInt(docs.rows[0].n),
      mises_a_jour_lf2026: parseInt(majs.rows[0].n),
      par_domaine:      parDomaine.rows,
      par_ville:        parVille.rows,
      derniere_maj:     new Date().toISOString(),
    });
  } catch (err) {
    console.error('Erreur lors de /stats :', err);
    res.status(500).json({ error: 'Impossible de récupérer les statistiques.' });
  } finally {
    client.release();
  }
});

// ════════════════════════════════════════════════════════════════════════════
// ROUTES PROTÉGÉES (clé API requise)
// ════════════════════════════════════════════════════════════════════════════
app.use(auth, quotaHeaders);

// GET /me — Infos compte
app.get('/me', (req, res) => {
  res.json({
    email:       req.user.email,
    plan:        req.user.plan,
    quota_jour:  PLANS[req.user.plan]?.quota || 100,
    appels_jour: req.user.appels_jour + 1,
    restants:    req.quota.restants,
    created_at:  req.user.created_at,
  });
});

// GET /villes — Liste des villes
app.get('/villes', async (req, res) => {
  const client = await pool.connect();
  try {
    const { rows } = await client.query(
      `SELECT v.*, COUNT(p.id) AS nb_procedures
       FROM villes v
       LEFT JOIN procedures p ON p.ville_fk = v.id
       GROUP BY v.id ORDER BY v.nom`
    );
    res.json({ villes: rows, total: rows.length });
  } finally {
    client.release();
  }
});

// GET /domaines — Liste des domaines
app.get('/domaines', async (req, res) => {
  const { ville } = req.query;
  const client = await pool.connect();
  try {
    let sql = `
      SELECT p.domaine, v.nom AS ville, COUNT(p.id) AS nb_procedures
      FROM procedures p
      JOIN villes v ON v.id = p.ville_fk
    `;
    const params = [];
    if (ville) {
      params.push(ville);
      sql += ` WHERE lower(v.code) = lower($1)`;
    }
    sql += ` GROUP BY p.domaine, v.nom ORDER BY p.domaine, v.nom`;
    const { rows } = await client.query(sql, params);
    res.json({ domaines: rows, total: rows.length });
  } finally {
    client.release();
  }
});

// GET /procedures — Liste paginée avec filtres
app.get('/procedures', async (req, res) => {
  const {
    ville, domaine, page = 1, limit = 20,
    has_update, avec_etapes, avec_documents,
  } = req.query;

  const pageNum  = Math.max(1, parseInt(page) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
  const offset   = (pageNum - 1) * limitNum;

  const client = await pool.connect();
  try {
    const conditions = [];
    const params     = [];
    let   idx        = 1;

    if (ville) {
      conditions.push(`lower(v.code) = lower($${idx++})`);
      params.push(ville);
    }
    if (domaine) {
      conditions.push(`lower(p.domaine) LIKE lower($${idx++})`);
      params.push(`%${domaine}%`);
    }
    if (has_update === 'true') {
      conditions.push(`EXISTS (SELECT 1 FROM mises_a_jour m WHERE m.procedure_fk = p.id)`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const countSql = `
      SELECT COUNT(*) AS n
      FROM procedures p
      JOIN villes v ON v.id = p.ville_fk
      ${where}
    `;
    const dataSql = `
      SELECT
        p.id, p.titre, p.domaine, p.description,
        p.administration, p.delai, p.cout, p.url,
        v.nom AS ville, v.code AS ville_code,
        EXISTS (SELECT 1 FROM mises_a_jour m WHERE m.procedure_fk = p.id) AS has_update_lf2026,
        (SELECT COUNT(*) FROM etapes e WHERE e.procedure_fk = p.id) AS nb_etapes,
        (SELECT COUNT(*) FROM documents d WHERE d.procedure_fk = p.id) AS nb_documents
      FROM procedures p
      JOIN villes v ON v.id = p.ville_fk
      ${where}
      ORDER BY p.domaine, v.nom, p.titre
      LIMIT $${idx++} OFFSET $${idx++}
    `;

    const [countRes, dataRes] = await Promise.all([
      client.query(countSql, params),
      client.query(dataSql, [...params, limitNum, offset]),
    ]);

    const total = parseInt(countRes.rows[0].n);

    res.json({
      procedures:  dataRes.rows,
      pagination: {
        total,
        page:      pageNum,
        limit:     limitNum,
        pages:     Math.ceil(total / limitNum),
        suivant:   pageNum < Math.ceil(total / limitNum) ? pageNum + 1 : null,
        precedent: pageNum > 1 ? pageNum - 1 : null,
      },
    });
  } catch (err) {
    console.error('Erreur lors de /procedures :', err);
    res.status(500).json({ error: 'Une erreur est survenue lors de la récupération des procédures.' });
  } finally {
    client.release();
  }
});

// GET /procedures/:id — Détail complet d'une procédure
app.get('/procedures/:id', async (req, res) => {
  const { id } = req.params;
  const client = await pool.connect();
  try {
    const procRes = await client.query(
      `SELECT p.*, v.nom AS ville, v.code AS ville_code, v.url_base
       FROM procedures p
       JOIN villes v ON v.id = p.ville_fk
       WHERE p.id = $1`,
      [id]
    );
    if (procRes.rows.length === 0) {
      return res.status(404).json({ error: `Procédure #${id} introuvable` });
    }

    const proc = procRes.rows[0];

    const [etapes, documents, mises_a_jour] = await Promise.all([
      client.query(
        'SELECT * FROM etapes WHERE procedure_fk=$1 ORDER BY numero',
        [id]
      ),
      client.query(
        'SELECT * FROM documents WHERE procedure_fk=$1',
        [id]
      ),
      client.query(
        `SELECT m.*, tl.article, tl.source, tl.date_entree_vigueur
         FROM mises_a_jour m
         JOIN textes_legaux tl ON tl.id = m.texte_legal_fk
         WHERE m.procedure_fk = $1`,
        [id]
      ),
    ]);

    res.json({
      ...proc,
      etapes:            etapes.rows,
      documents:         documents.rows,
      has_update_lf2026: mises_a_jour.rows.length > 0,
      mises_a_jour_lf2026: mises_a_jour.rows,
    });
  } catch (err) {
    console.error(`Erreur lors de /procedures/${id} :`, err);
    res.status(500).json({ error: 'Une erreur est survenue lors de la récupération du détail de la procédure.' });
  } finally {
    client.release();
  }
});

// GET /search?q= — Recherche full-text
app.get('/search', async (req, res) => {
  const { q, ville, domaine, limit = 20 } = req.query;

  if (!q || q.trim().length < 2) {
    return res.status(400).json({
      error: 'Paramètre q requis (minimum 2 caractères)',
      exemple: '/search?q=impôt&ville=garoua',
    });
  }

  const limitNum = Math.min(50, parseInt(limit) || 20);
  const client   = await pool.connect();

  try {
    const conditions = [`(lower(p.titre) LIKE lower($1) OR lower(p.description) LIKE lower($1) OR lower(p.administration) LIKE lower($1))`];
    const params     = [`%${q}%`];
    let   idx        = 2;

    if (ville) {
      conditions.push(`lower(v.code) = lower($${idx++})`);
      params.push(ville);
    }
    if (domaine) {
      conditions.push(`lower(p.domaine) LIKE lower($${idx++})`);
      params.push(`%${domaine}%`);
    }

    const sql = `
      SELECT
        p.id, p.titre, p.domaine, p.administration,
        p.delai, p.cout, p.url,
        v.nom AS ville, v.code AS ville_code,
        EXISTS (SELECT 1 FROM mises_a_jour m WHERE m.procedure_fk = p.id) AS has_update_lf2026
      FROM procedures p
      JOIN villes v ON v.id = p.ville_fk
      WHERE ${conditions.join(' AND ')}
      ORDER BY p.domaine, v.nom, p.titre
      LIMIT $${idx}
    `;

    const { rows } = await client.query(sql, [...params, limitNum]);
    res.json({
      query:      q,
      resultats:  rows,
      total:      rows.length,
      filtres:    { ville: ville || 'toutes', domaine: domaine || 'tous' },
    });
  } catch (err) {
    console.error('Erreur lors de /search :', err);
    res.status(500).json({ error: 'Une erreur est survenue lors de la recherche.' });
  } finally {
    client.release();
  }
});

// GET /comparatif — Comparaison inter-villes
app.get('/comparatif', async (req, res) => {
  const { domaine, titre } = req.query;
  const client = await pool.connect();
  try {
    const conditions = [];
    const params     = [];
    let   idx        = 1;

    if (domaine) {
      conditions.push(`lower(p.domaine) LIKE lower($${idx++})`);
      params.push(`%${domaine}%`);
    }
    if (titre) {
      conditions.push(`lower(p.titre) LIKE lower($${idx++})`);
      params.push(`%${titre}%`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const { rows } = await client.query(
      `SELECT * FROM v_comparatif ${where} ORDER BY domaine, titre, ville`,
      params
    );

    // Grouper par titre pour faciliter la comparaison
    const grouped = rows.reduce((acc, row) => {
      const key = `${row.domaine}__${row.titre}`;
      if (!acc[key]) acc[key] = { titre: row.titre, domaine: row.domaine, villes: [] };
      acc[key].villes.push({
        ville:          row.ville,
        delai:          row.delai,
        cout:           row.cout,
        administration: row.administration,
        nb_etapes:      row.nb_etapes,
        nb_documents:   row.nb_documents,
        has_update_lf2026: row.has_update_lf2026,
      });
      return acc;
    }, {});

    const comparatif = Object.values(grouped)
      .filter(g => g.villes.length > 1)
      .sort((a, b) => a.domaine.localeCompare(b.domaine));

    res.json({
      comparatif,
      total_procedures_communes: comparatif.length,
      filtres: { domaine: domaine || 'tous', titre: titre || 'tous' },
    });
  } finally {
    client.release();
  }
});

// GET /lf2026 — Procédures avec mises à jour LF 2026
app.get('/lf2026', async (req, res) => {
  const { ville, priorite } = req.query;
  const client = await pool.connect();
  try {
    const conditions = ['m.id IS NOT NULL'];
    const params     = [];
    let   idx        = 1;

    if (ville) {
      conditions.push(`lower(v.code) = lower($${idx++})`);
      params.push(ville);
    }

    const { rows } = await client.query(
      `SELECT DISTINCT
         p.id, p.titre, p.domaine, p.delai, p.cout,
         v.nom AS ville,
         m.type_changement, m.ancienne_valeur, m.nouvelle_valeur, m.note,
         tl.article, tl.source, tl.date_entree_vigueur
       FROM procedures p
       JOIN villes v ON v.id = p.ville_fk
       JOIN mises_a_jour m ON m.procedure_fk = p.id
       JOIN textes_legaux tl ON tl.id = m.texte_legal_fk
       WHERE ${conditions.join(' AND ')}
       ORDER BY p.domaine, v.nom, p.titre`,
      params
    );

    res.json({
      mises_a_jour: rows,
      total:        rows.length,
      source:       'Loi de Finances 2026',
      filtres:      { ville: ville || 'toutes' },
    });
  } finally {
    client.release();
  }
});

// ─── 404 ─────────────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({
    error: 'Endpoint introuvable',
    documentation: `GET http://localhost:${PORT}/`,
  });
});

// ─── Démarrage ───────────────────────────────────────────────────────────────
pool.query('SELECT NOW()').then(() => {
  app.listen(PORT, () => {
    console.log('');
    console.log('='.repeat(55));
    console.log('  eRegulations Cameroun API — v1.0.0');
    console.log('='.repeat(55));
    console.log(`  URL      : http://localhost:${PORT}`);
    console.log(`  Docs     : http://localhost:${PORT}/`);
    console.log(`  Stats    : http://localhost:${PORT}/stats`);
    console.log(`  Register : POST http://localhost:${PORT}/register`);
    console.log('='.repeat(55));
    console.log('');
  });
}).catch(err => {
  console.error('❌ Connexion PostgreSQL impossible :', err.message);
  process.exit(1);
});