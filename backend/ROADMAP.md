# Blueberry Backend — Roadmap & Checklist

Development is organized by feature categories.

---

## Foundation & Architecture
- [x] Scaffold Hono + TypeScript backend architecture
- [x] Configure Web Standards middleware (CORS, Request Logger, Better-Auth handler)
- [x] Multi-engine database abstraction via Drizzle ORM (`src/db/`)
- [x] Implement clean routing architecture (`src/routes/`)
- [x] Integrate shared types workspace (`../shared`)
- [x] Global rate-limiting capabilities for API security
- [x] Centralized error handling and typing utilities
- [ ] API Input Validation (e.g., using Zod for robust request payload checking)
- [x] Testing setup (Jest configured with 10 test suites and 53 passing tests)
- [x] Authoritative API Documentation & Technical Specification (`SPEC.md`)
- [x] Docker & Docker Compose setup for portable homelab and production self-hosting

## Authentication & Security
- [x] Better-Auth Web Standards integration mounted at `/api/auth/*`
- [x] Secure authentication endpoints (registration, login, sessions)
- [x] Implement protected routes middleware (`requireAuth`, `optionalAuth`)
- [x] Setup CORS allowing frontend origins (including HTTPS for local dev via mkcert)
- [x] Reusable OAuth 2.0 Authorization Server (`@better-auth/oauth-provider@1.7.31`, feature-flagged via `OAUTH_PROVIDER_ENABLED`)
- [x] Versioned OAuth Resource API (`/api/v1/oauth/profile`, `/api/v1/oauth/watchlist`, `/api/v1/oauth/openapi.json`) with Zod contract schemas, RFC 6750 headers, and live DB revocation/ban checks
- [x] Operator CLI for confidential OAuth clients (`scripts/register-oauth-client.ts`) and generic integration guide (`docs/OAUTH_PROVIDER.md`)
- [ ] Email Service Integration (for password resets and magic links)
- [ ] Social Logins (Google, GitHub OAuth providers setup)
- [ ] Role-Based Access Control (RBAC) middleware (e.g., Admin vs User roles)

## Media & Data APIs
- [x] Route setup for Movies, TV Shows, and People
- [x] Filtering, sorting, and pagination for media endpoints
- [x] External API Integration (TMDB metadata and image ingestion)
- [x] In-memory TTL caching for hot watchlist queries & list Cache-Control headers
- [x] 100% of route queries ported to Drizzle ORM (Zero raw `better-sqlite3` statements in routes)
- [ ] Advanced Search API endpoints (handling complex queries)
- [ ] Personalized Recommendations Engine (Algorithm to suggest media based on user's watchlist)

## User Interactions & Custom Content
- [x] Watchlists API (CRUD operations for a user's watchlist with TV episode progress)
- [x] Custom Movies API (Endpoints to add and manage user-generated movies)
- [x] Custom Cast/People API (Endpoints to manage custom cast profiles)
- [x] Custom Collections API (Create, manage, and follow curated lists of media)
- [ ] Ratings & Reviews API (Store user reviews and calculate average ratings)

## AI Brain & Model Context Protocol (MCP)
- [ ] Model Context Protocol (MCP) Server (Generic tool endpoints over HTTP/SSE for AI orchestrators, Tulip, Claude Desktop, and agent clients)
- [ ] Header-based API Authentication (`X-User-Id` / `Authorization: Bearer <token>` / `X-API-Key`)

## Architectural Evolution: Express → Hono → Drizzle
- [x] Phase 1: Migrate Backend Framework from Express to Hono (preserve SQLite & existing business logic)
- [x] Phase 2: Ruthless Testing & Parity Verification (All 10 Jest test suites / 53 tests passing against Hono with SQLite)
- [x] Phase 3: Multi-Engine Database Abstraction via Drizzle ORM (Declare schemas, multi-engine adapter, port all queries)
- [x] Directory Rebrand: Rebrand workspace from `express/` to `backend/`
- [x] Self-Hosted Deployment: Docker Compose, multi-stage Dockerfiles, and Nginx reverse proxy
- [ ] Phase 4: Production Cloudflare Edge Deployment ($0/month on Pages & Workers)
- [x] CI/CD pipeline setup (GitHub Actions for linting, testing, deploying)

---

## Pre-Deployment Hardening & Architecture (Required Before Production)
- [x] Generate versioned Drizzle baseline migration (`backend/drizzle/0000_initial_schema.sql`) and `db:generate` / `db:migrate` / `db:studio` scripts (note: remove `db.ts` `CREATE TABLE IF NOT EXISTS` bootstrap once async edge driver migration completes)
- [x] Gate hardcoded `http://localhost` entries in `allowedOrigins` (`src/app.ts`) and `trustedOrigins` (`src/auth.ts`) to `NODE_ENV !== "production"`
- [ ] Replace in-memory rate limiting with a distributed store (e.g., Redis / KV / Upstash / Cloudflare Rate Limiting) for multi-replica deployments and per-client buckets
- [ ] Cache the JWKS keyset in memory in `src/middleware/oauthMiddleware.ts` (short TTL + refresh on unknown `kid`) instead of calling `auth.handler(.../jwks)` on every JWT request
- [ ] Reuse `isUserActivelyBanned()` in `requireAuth` (`src/middleware/authMiddleware.ts`) so normal session auth enforces `banExpires` consistently with OAuth
- [ ] Wire a real email provider (Resend / SMTP / SES) for password reset and magic-link flows (currently `console.log` stubs gated to non-production)
- [x] Move `pruneStaleMediaEvents(30)` out of `src/db.ts` module import into server boot (`src/entrypoints/node.ts`) so CLI scripts and tests do not mutate the DB on import
- [ ] Evaluate async DB access if request concurrency grows (avoid blocking the Node event loop with heavy synchronous `better-sqlite3` queries)
- [ ] Clean up any untracked snapshots (e.g., `backend/repomix-output.xml`) and stray repo-root `data/` directories before release

## Cloudflare Workers / Edge Readiness (Turso / LibSQL or D1)
- [ ] Replace synchronous `better-sqlite3` (`src/db/client.ts` and raw `.prepare()` calls in `src/db.ts`, `auth.ts`, `oauthMiddleware.ts`, `oauthApi.ts`, `app.ts`) with async `@libsql/client` (Turso) or Cloudflare D1 binding
- [x] Switch Better Auth to `drizzleAdapter(...)` (`src/auth.ts`)
- [x] Decouple Node-only server wiring (`@hono/node-server`, `fs`, `https`, `path`) into `src/app.ts` and `src/entrypoints/{node,cloudflare,vercel}.ts`
- [x] Replace `node:crypto` hashing with Web Crypto (`src/utils/crypto.ts`) across OAuth, telemetry, and Wikidata helpers
- [ ] Configure distributed rate limiting (KV / Durable Objects / Upstash / Cloudflare WAF rules) since Workers isolates do not share memory
