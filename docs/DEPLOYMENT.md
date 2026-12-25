# Blueberry Deployment Guide

This guide covers deploying **Blueberry** across three hosting targets: **VPS (Docker / Node.js)**, **Cloudflare (Pages + Workers)**, and **Vercel**.

> **Current Readiness Status**
> - **VPS (Docker / Node.js):** Production-ready today (`backend/src/entrypoints/node.ts`).
> - **Frontend on Cloudflare Pages / Vercel:** Ready today (`vue-app/public/_redirects`, `vue-app/vercel.json`).
> - **Backend App & Entrypoints:** Decoupled from Node-only imports (`backend/src/app.ts`, Web Crypto in `backend/src/utils/crypto.ts`, Better Auth `drizzleAdapter`, and `backend/src/entrypoints/{node,cloudflare,vercel}.ts`).
> - **Remaining Step for Serverless Backend:** Wire an async edge database driver (Turso/LibSQL or Cloudflare D1) into `backend/src/db/client.ts` and convert remaining synchronous `better-sqlite3` calls before running `wrangler deploy` or deploying the backend to Vercel Edge.

---

## 1. Architecture Matrix

| Layer | VPS (Docker / Node) | Cloudflare (Free Tier) | Vercel |
| :--- | :--- | :--- | :--- |
| **Frontend** | Nginx container (`vue-app/`) | Cloudflare Pages (`vue-app/dist`) | Vercel Static (`vue-app/dist`) |
| **Backend API** | `@hono/node-server` (`backend/src/index.ts`) | Cloudflare Workers (`backend/wrangler.toml`) | Vercel Functions (`backend/vercel.json`) |
| **Database** | SQLite (`data/app.db`) or Postgres | Turso (LibSQL) or Cloudflare D1 | Turso (LibSQL) or Postgres |
| **Auth** | Better Auth | Better Auth (`drizzleAdapter`) | Better Auth (`drizzleAdapter`) |
| **Rate Limiting** | Nginx / Caddy / Redis | Cloudflare WAF / KV | Upstash Redis / Vercel Firewall |
| **Maintenance** | Server boot / system cron | Cloudflare Cron Triggers | Vercel Cron |

For serverless deployments, deploy the backend on a dedicated API subdomain (e.g., `api.yourdomain.com`) and point the frontend to it via `VITE_API_URL=https://api.yourdomain.com`. This avoids SPA path collisions with REST routes like `/movies` and `/tv`.

---

## 2. Environment Variables

### Backend (`backend/.env`)

| Variable | Required in Prod | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | Yes | Set to `production`. Gates hardcoded `localhost` CORS/trusted origins off. |
| `PORT` | VPS only | HTTP port for Node server (default `8100`). |
| `BETTER_AUTH_SECRET` | Yes | Stable random secret (`openssl rand -base64 32`). Used to encrypt JWKS signing keys. |
| `BETTER_AUTH_URL` | Yes | Public URL of the backend API (e.g., `https://api.yourdomain.com`). |
| `FRONTEND_URL` | Yes | Comma-separated allowed frontend origins for CORS (e.g., `https://yourdomain.com`). |
| `BETTER_AUTH_TRUSTED_ORIGINS` | No | Extra comma-separated trusted origins for Better Auth. |
| `TRUSTED_PROXY_HEADERS` | Behind proxy | Comma-separated IP headers to trust (e.g., `x-forwarded-for` or `cf-connecting-ip,x-forwarded-for`). |
| `DATABASE_PATH` / `DATABASE_URL` | No | Path/URL for database connection (default: `data/app.db`). |
| `OAUTH_PROVIDER_ENABLED` | No | Set to `true` to enable OAuth 2.0 provider endpoints (default `false`). |
| `TELEMETRY_SECRET` | Recommended | Secret used for hashing anonymous telemetry identifiers. |
| `TMDB_API_KEY` | No | Optional TMDB API key for metadata ingestion. |

### Frontend (`vue-app/.env`)

| Variable | Required in Prod | Description |
| :--- | :--- | :--- |
| `VITE_API_URL` | Yes (separate domains) | Public backend API base URL (e.g., `https://api.yourdomain.com`). Leave empty when proxied under the same origin (Docker/Nginx). |
| `VITE_BASE_API_URL` | No | Optional alternative API path override. |
| `VITE_DEVELOPER_PROFILE_URL` | No | Optional profile link shown in the UI. |

---

## 3. Database Migrations (Drizzle)

Versioned SQLite migrations live in `backend/drizzle/` and are tracked by `backend/drizzle.config.ts`.

```bash
cd backend

# Generate a new migration after modifying src/db/schema/*
npm run db:generate -- --name describe_your_change

# Apply pending migrations to the configured database
npm run db:migrate

# Open Drizzle Studio to inspect tables
npm run db:studio
```

The baseline migration is `backend/drizzle/0000_initial_schema.sql` (34 tables, indexes, and foreign keys).

---

## 4. Target 1: VPS / Self-Hosted (Docker Compose)

1. Copy `.env.docker.example` to `.env` and set `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and `FRONTEND_URL`.
2. Start the stack:
   ```bash
   docker compose up -d --build
   ```
3. Verify health: `curl http://localhost:8100/health`.
4. Put Caddy, Traefik, or Nginx in front of port `5130` for TLS termination.
5. Bootstrap the initial admin user:
   ```bash
   docker compose exec backend node scripts/set-admin.js you@example.com
   ```

---

## 5. Target 2: Cloudflare (Pages + Workers)

### Frontend (Cloudflare Pages)
- **Root directory:** `vue-app`
- **Build command:** `npm run build`
- **Output directory:** `dist`
- **Environment variables:** `VITE_API_URL=https://api.yourdomain.com`
- SPA fallback is preconfigured via `vue-app/public/_redirects`.

### Backend (Cloudflare Workers)
*(Requires completing the Node-decoupling and async DB adapter refactor first.)*
1. Review `backend/wrangler.toml`.
2. Set secrets:
   ```bash
   cd backend
   npx wrangler secret put BETTER_AUTH_SECRET
   npx wrangler secret put BETTER_AUTH_URL
   npx wrangler secret put FRONTEND_URL
   npx wrangler secret put TMDB_API_KEY
   npx wrangler secret put TELEMETRY_SECRET
   ```
3. Deploy: `npx wrangler deploy`.

---

## 6. Target 3: Vercel

### Frontend
- **Root directory:** `vue-app`
- **Framework preset:** Vite (preconfigured in `vue-app/vercel.json`)
- **Environment variables:** `VITE_API_URL=https://api.yourdomain.com`

### Backend
*(Requires completing the Node-decoupling and async DB adapter refactor first.)*
- **Root directory:** `backend`
- Routes are preconfigured in `backend/vercel.json` to forward all traffic to `/api/index`.
- Set the backend environment variables in the Vercel project settings.

---

## 7. Pre-Production Checklist

- [ ] `NODE_ENV=production` is set (ensures `localhost` origins are disabled).
- [ ] `BETTER_AUTH_SECRET` is a strong, stable 32+ byte secret.
- [ ] `TRUSTED_PROXY_HEADERS` matches your reverse proxy / CDN.
- [ ] `TELEMETRY_SECRET` is set to a non-default value.
- [ ] Real email provider configured if password reset or magic link flows are enabled.
- [ ] Rate limiting configured at the edge/proxy layer for multi-instance or serverless deployments.

