# Chamidu MD

Chamidu MD currently contains a **web dashboard and temporary WhatsApp pairing gateway** at the repository root.

> **Important:** The repository does not currently contain the bot runtime entrypoint `bot/start.js` or the bot command source files. The `bot/package.json` start script refers to that missing file. This repository can deploy the dashboard, but it is not yet a complete, runnable WhatsApp command bot. Restore the bot runtime source before deploying the bot worker.

## Run locally

Requirements: Node.js 20 or newer.

```bash
npm ci
cp .env.example .env
npm run dev
```

Open http://localhost:3000. For real WhatsApp pairing, select **Live Port** in the pairing screen. Sandbox mode is a demonstration and does not create a usable WhatsApp session.

## Deploy the dashboard to Render

A `render.yaml` Blueprint is included.

1. Push this repository to GitHub and merge the deployment-readiness changes into `main`.
2. In Render, choose **New + → Blueprint**, then select this repository.
3. Render reads `render.yaml`, installs dependencies, builds the Vite client and starts the Express server.
4. Wait for the service to become **Live**, then open its generated URL.

The service uses the host-provided `PORT`; do not hardcode a port in Render settings. Keep `NODE_ENV=production`.

## Environment variables

Set secrets only in the hosting provider's Environment settings, never in Git:

- `SESSION_ID`: only for a real bot runtime that supports it.
- `POSTGRESQL_URL`: private PostgreSQL connection string if the bot runtime needs it.
- `GEMINI_API_KEY`: optional; only needed by Gemini-powered features.
- `APP_URL`: optional public service URL for features that need a canonical callback URL.

Copy `.env.example` for local configuration. Do not commit `.env`, `config.env`, credentials, or session strings.

## Security action required

An earlier version of `bot/config.js` contained hardcoded session/database values. Treat those values as compromised: rotate the database password and revoke/recreate the old WhatsApp session. Removing them from the latest source does not erase them from Git history.

## Build check

```bash
npm ci
npm run build
npm start
```

The GitHub Actions workflow runs dependency installation and the production build on pushes and pull requests.
