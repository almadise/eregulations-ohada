# eRegulations OHADA

Plateforme unifiee pour les entrepreneurs au Cameroun : **simulateur de forme juridique OHADA** (AUSCGIE 2014) et **annuaire des procedures administratives** issues d'eRegulations (Garoua, Yaounde, Douala).

## Fonctionnalites

- **Simulateur OHADA** : recommandation de forme juridique (SARL, SA, SAS, etc.) selon capital, associes et objectifs
- **Annuaire eRegulations** : consultation des procedures avec delais, couts, etapes et documents
- **API REST** : exposition des donnees eRegulations (mode freemium par cle API)
- **Pipeline de scraping** : collecte Playwright des portails UNCTAD eRegulations
- **Analyse LF 2026** : croisement loi de finances / procedures (script Claude)

## Architecture (option B)

| Composant | Port | Technologie |
|-----------|------|-------------|
| API eRegulations | 3000 | Express 5, PostgreSQL |
| Interface web | 3001 | Next.js 16, React 19, Tailwind 4 |

```
simulateur/
├── api_server.js          # API REST eRegulations
├── crawler.js             # Scraping Playwright
├── db.js / pg_pool.js     # PostgreSQL
├── web/                   # Application Next.js (OHADA + procedures)
│   ├── app/               # Pages et routes API
│   ├── src/modules/       # Moteur OHADA, IA
│   └── migration.sql      # Table simulations
└── scripts/               # Utilitaires base de donnees
```

## Prerequis

- Node.js >= 22
- PostgreSQL 14+
- Playwright Chromium (pour le scraping : `npx playwright install chromium`)

## Installation

```bash
git clone https://github.com/almadise/eregulations-ohada.git
cd eregregulations-ohada

npm install
cd web && npm install && cd ..

cp .env.example .env
# Editer .env : PG_*, DATABASE_URL, EREGULATIONS_API_KEY, ANTHROPIC_API_KEY
```

### Base de donnees

```bash
# Schema eRegulations (procedures, villes, etapes...)
npm run migrate

# Table simulations OHADA
psql -U postgres -d eregregulations_cameroun -f web/migration.sql
```

### Cle API eRegulations

```bash
curl -X POST http://localhost:3000/register \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"vous@exemple.com\",\"nom\":\"Votre nom\"}"
```

Copiez la `api_key` retournee dans `.env` :

```
EREGULATIONS_API_KEY=ercam_...
```

## Demarrage

```bash
# API (3000) + interface web (3001)
npm run dev
```

- Interface : http://localhost:3001
- API : http://localhost:3000
- Documentation API : http://localhost:3000/

### Scripts utiles

| Commande | Description |
|----------|-------------|
| `npm run dev` | Lance API + web en parallele |
| `npm run dev:api` | API seule (port 3000) |
| `npm run dev:web` | Next.js seul (port 3001) |
| `npm run build:web` | Build production du frontend |
| `npm run crawl` | Scraping Garoua (urls.json) |
| `npm run export` | Export JSON/CSV |
| `node scrape_yaounde.js` | Scraping Yaounde |
| `node scrape_douala.js` | Scraping Douala |

## Variables d'environnement

| Variable | Description |
|----------|-------------|
| `PG_HOST`, `PG_PORT`, `PG_DATABASE`, `PG_USER`, `PG_PASSWORD` | Connexion PostgreSQL |
| `DATABASE_URL` | URL complete (prioritaire pour le module web) |
| `API_PORT` | Port API Express (defaut 3000) |
| `EREGULATIONS_API_URL` | URL interne API (defaut http://localhost:3000) |
| `EREGULATIONS_API_KEY` | Cle pour les routes protegees |
| `ANTHROPIC_API_KEY` | Explications IA OHADA et analyse LF |

## Deploiement

### API (Railway / Render)

Le fichier `railway.json` configure le demarrage : `node api_server.js`.

Variables requises en production : `PG_*`, `API_PORT`.

### Frontend (Vercel)

```bash
cd web
npm run build
```

Configurer sur Vercel :
- Root directory : `web`
- Variables : `DATABASE_URL`, `EREGULATIONS_API_URL`, `EREGULATIONS_API_KEY`, `ANTHROPIC_API_KEY`

## Licence et avertissement

Les resultats du simulateur OHADA et les donnees eRegulations sont fournis **a titre informatif**. Ils ne constituent pas un conseil juridique. Consultez un professionnel du droit avant toute decision.

## Auteur

Projet [almadise](https://github.com/almadise) — MINPMEESA / espace OHADA / Cameroun.
