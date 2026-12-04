# orca-view

Web UI for [ORCA](../orca). Talks to the ORCA JSON API (`orca serve`, port 8000).

## Screens

| Page | What it shows |
| --- | --- |
| Dashboard | portfolio KPIs, market regime per index (IV, RV, IV-RV, trend, PCR), top candidates, alerts |
| Positions | MTM curve, trade book (open/closed, by underlying), trade detail: stats, exit rules (edit), legs (exit a leg), payoff |
| Scanner | run a scan, ranked candidates, candidate legs + payoff + model features, take a trade |
| Option Chain | calls / strike / puts with OI bars, ATM row, expiry pills |
| Events | central bank decisions, data releases, OPEC+, exchange holidays in IST; overnight-gap flag; source status + refresh |
| Model | model metrics, features, (re)train |
| System | feed / gateway status, instrument universe, broker login links |

Themes: Dark, Charcoal, Light (top bar). Privacy mode (sidebar) blurs every rupee amount.

## Stack

Vite + React + TypeScript, Tailwind CSS + shadcn/ui, TanStack Query (data fetching),
Recharts, React Router, openapi-fetch (typed API client).

## Run

```bash
# ORCA API must be running on 127.0.0.1:8000 (orca serve, or the staging compose)
npm install        # first time only
npm run dev        # http://localhost:5173
```

The dev server proxies `/api/*` to `http://127.0.0.1:8000`, so no CORS setup is needed.
To point the UI at a different ORCA (e.g. a sandbox on another port):

```bash
ORCA_API=http://127.0.0.1:8001 npm run dev
```

### Login

The dashboard opens on a sign-in screen. The account is ORCA's
`ORCA_AUTH_USERNAME` / `ORCA_AUTH_PASSWORD` (default `Admin` / `passwordpassword`).
The token from `POST /api/session/login` is kept in `localStorage` (`orca.session`) and
sent as a bearer header on every API call. Any 401 signs you out. Use **Sign out** at
the bottom of the sidebar to sign out yourself.

## Deploy

Every push to `main`/`master` runs `.github/workflows/docker-publish.yml`:

1. lint and build;
2. build the image (`Dockerfile`: Node build, then `nginx-unprivileged` serving
   `dist/` and proxying `/api` to `$ORCA_API`);
3. push `docker.io/bizzkpm/orca-view:sha-<short>` and `:latest`;
4. smoke-test the pushed image as non-root with a read-only filesystem;
5. write the tag into `ui.image.tag` in botyard's `helm/orca/values.yaml`.

The botyard `helm/orca` chart runs it as the `orca-ui` Deployment (`ui.enabled`).
The chart's README covers the auth requirements.

Repo secrets: `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN`, `BOTYARD_REPO_TOKEN`.

Run the production image locally against a local ORCA:

```bash
docker build -t orca-view .
docker run --rm -p 8080:8080 --add-host=host.docker.internal:host-gateway \
  -e ORCA_API=http://host.docker.internal:8000 orca-view   # http://localhost:8080
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | dev server with live reload |
| `npm run build` | type-check + production build into `dist/` |
| `npm run lint` | lint with oxlint |
| `npm run gen:api` | regenerate `src/api/schema.d.ts` from ORCA's OpenAPI spec (API must be running) |
| `npx shadcn@latest add dialog` | add a shadcn/ui component (dialog, input, select, ...) |

## Layout

```
src/
├── api/
│   ├── schema.d.ts    generated - do not edit; run `npm run gen:api`
│   ├── client.ts      typed ORCA API client
│   ├── types.ts       named response types (+ hand-typed dict endpoints)
│   └── hooks.ts       every API call as a React Query hook
├── components/
│   ├── layout/        app shell: sidebar, top bar, status strip
│   ├── common.tsx     Panel, Stat, Money, Segmented, Pills, Tag, Meter...
│   ├── charts.tsx     MTM curve + payoff chart (Recharts)
│   ├── ConfirmDialog.tsx
│   └── ui/            shadcn/ui components (yours to edit)
├── lib/
│   ├── format.ts      ₹ / lakh / crore formatting, dates in IST, P&L colours
│   ├── payoff.ts      expiry payoff for scan candidates
│   ├── prefs.ts       theme + privacy-mode hook
│   └── theme.tsx      provider that applies them
├── pages/             one file per screen
├── index.css          theme colour tokens (Dark / Charcoal / Light)
├── App.tsx            routes
└── main.tsx           providers (React Query, Router, toasts)
```
