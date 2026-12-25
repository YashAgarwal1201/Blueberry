// src/app.ts
// Pure Web-Standards Hono application (no @hono/node-server, fs, https, path, or dotenv).
// Runtime-specific boot lives in src/entrypoints/{node,cloudflare,vercel}.ts.
import { Hono } from "hono";
import { cors } from "hono/cors";
import { loggerMiddleware } from "./middleware/logger-middleware";

import moviesRouter from "./routes/movies";
import tvRouter from "./routes/tv";
import languagesRouter from "./routes/languages";
import watchlistRouter from "./routes/watchlist";
import genresRouter from "./routes/genres";
import peopleRouter from "./routes/people";
import companiesRouter from "./routes/companies";
import collectionsRouter from "./routes/collections";
import preferencesRouter from "./routes/preferences";
import ingestRouter from "./routes/ingest";
import searchRouter from "./routes/search";
import telemetryRouter from "./routes/telemetry";
import oauthApiRouter from "./routes/oauthApi";
import { auth } from "./auth";
import { requireAuth, requireModerator } from "./middleware/authMiddleware";
import { sha256Base64Url, sha256Hex } from "./utils/crypto";
import type { AppEnv } from "./types";

const isProduction = process.env.NODE_ENV === "production";

// Harmonize allowed origins from FRONTEND_URL, BETTER_AUTH_URL, and BETTER_AUTH_TRUSTED_ORIGINS
const envOrigins = [
  ...(process.env.FRONTEND_URL ? process.env.FRONTEND_URL.split(",").map((url) => url.trim()).filter(Boolean) : []),
  ...(process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL.trim()] : []),
  ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS ? process.env.BETTER_AUTH_TRUSTED_ORIGINS.split(",").map((url) => url.trim()).filter(Boolean) : []),
];

const devOrigins = isProduction
  ? []
  : [
      "http://localhost:5130",
      "http://127.0.0.1:5130",
      "https://localhost:5130",
      "https://127.0.0.1:5130",
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "https://localhost:5173",
      "https://127.0.0.1:5173",
      "http://localhost:80",
      "http://localhost",
    ];

const allowedOrigins = Array.from(new Set([...envOrigins, ...devOrigins]));

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", async (c, next) => {
    // Server-to-server OAuth token & resource API routes are exempt from browser CORS.
    const reqPath = c.req.path;
    if (
      reqPath === "/api/auth/oauth2/token" ||
      reqPath === "/api/v1/oauth" ||
      reqPath.startsWith("/api/v1/oauth/")
    ) {
      return next();
    }
    return cors({
      origin: (origin) => {
        // Allow requests with no origin (like mobile apps or curl requests)
        // or if the origin is in our allowed list
        if (!origin || allowedOrigins.includes(origin)) {
          return origin || "*";
        }
        console.warn(`[CORS] Origin not allowed: ${origin}`);
        return null;
      },
      credentials: true,
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    })(c, next);
  });

  app.use("*", loggerMiddleware);

  // Feature flag gating all OAuth provider, discovery, and v1 OAuth resource routes.
  // Evaluated per-request so tests can toggle OAUTH_PROVIDER_ENABLED without re-registering plugins.
  const requireOAuthProviderEnabled = async (c: any, next: any) => {
    if (process.env.OAUTH_PROVIDER_ENABLED !== "true") {
      return c.json({ success: false, error: "Not found" }, 404);
    }
    return next();
  };

  app.use("/api/auth/oauth2/*", requireOAuthProviderEnabled);
  app.use("/api/auth/.well-known/oauth-authorization-server", requireOAuthProviderEnabled);
  app.use("/api/auth/.well-known/openid-configuration", requireOAuthProviderEnabled);
  app.use("/.well-known/oauth-authorization-server/api/auth", requireOAuthProviderEnabled);
  app.use("/api/v1/oauth", requireOAuthProviderEnabled);
  app.use("/api/v1/oauth/*", requireOAuthProviderEnabled);

  // Block unused jwt() session-to-JWT minting endpoint to keep session & OAuth tokens strictly separate
  app.all("/api/auth/token", (c) => c.json({ success: false, error: "Not found" }, 404));

  // RFC 8414 path-inserted discovery endpoint forwarded to Better Auth
  app.get("/.well-known/oauth-authorization-server/api/auth", (c) => auth.handler(c.req.raw));

  // Ensure deleting a consent also revokes all backing refresh & access tokens
  // (@better-auth/oauth-provider@1.7.31 only deletes the oauthConsent row).
  app.post("/api/auth/oauth2/delete-consent", requireOAuthProviderEnabled, async (c) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) {
      return c.json({ error: "unauthorized" }, 401);
    }
    const cloned = (await c.req.raw.clone().json().catch(() => ({}))) as { id?: string };
    const consentId = typeof cloned?.id === "string" ? cloned.id : "";
    const { default: dbConn } = await import("./db");
    const consentRow = consentId
      ? (dbConn
          .prepare(`SELECT "clientId", "userId" FROM "oauthConsent" WHERE "id" = ? AND "userId" = ? LIMIT 1`)
          .get(consentId, session.user.id) as { clientId: string; userId: string } | undefined)
      : undefined;

    const res = await auth.handler(c.req.raw);
    if (res.ok && consentRow) {
      dbConn
        .prepare(`DELETE FROM "oauthAccessToken" WHERE "clientId" = ? AND "userId" = ?`)
        .run(consentRow.clientId, consentRow.userId);
      dbConn
        .prepare(`DELETE FROM "oauthRefreshToken" WHERE "clientId" = ? AND "userId" = ?`)
        .run(consentRow.clientId, consentRow.userId);
    }
    return res;
  });

  // Ensure revoking a refresh_token via /oauth2/revoke also removes the backing
  // oauthConsent row so any live JWT access tokens immediately return 401.
  app.post("/api/auth/oauth2/revoke", requireOAuthProviderEnabled, async (c) => {
    const formText = await c.req.raw.clone().text().catch(() => "");
    const params = new URLSearchParams(formText);
    const rawToken = params.get("token") || "";

    // Extract authenticated client_id from Basic Auth header or form body
    let authenticatedClientId = params.get("client_id") || "";
    const authHeader = c.req.header("authorization") || "";
    if (!authenticatedClientId && authHeader.startsWith("Basic ")) {
      const decoded = atob(authHeader.slice(6).trim());
      const sepIdx = decoded.indexOf(":");
      if (sepIdx > 0) {
        authenticatedClientId = decodeURIComponent(decoded.slice(0, sepIdx));
      }
    }

    let tokenRow: { clientId: string; userId: string } | undefined;
    if (rawToken && authenticatedClientId) {
      const shaB64u = await sha256Base64Url(rawToken);
      const shaHex = await sha256Hex(rawToken);
      const { default: dbConn } = await import("./db");
      tokenRow = dbConn
        .prepare(
          `SELECT "clientId", "userId" FROM "oauthRefreshToken" WHERE "token" IN (?, ?, ?) LIMIT 1`,
        )
        .get(rawToken, shaB64u, shaHex) as { clientId: string; userId: string } | undefined;
    }

    const res = await auth.handler(c.req.raw);
    if (res.ok && tokenRow && authenticatedClientId && tokenRow.clientId === authenticatedClientId) {
      const { default: dbConn } = await import("./db");
      dbConn
        .prepare(`DELETE FROM "oauthConsent" WHERE "clientId" = ? AND "userId" = ?`)
        .run(tokenRow.clientId, tokenRow.userId);
      dbConn
        .prepare(`DELETE FROM "oauthAccessToken" WHERE "clientId" = ? AND "userId" = ?`)
        .run(tokenRow.clientId, tokenRow.userId);
    }
    return res;
  });

  // Better Auth endpoint mounted directly over Web Standards
  app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  // Health check endpoint
  app.get("/health", (c) => {
    const clientIp =
      c.req.header("x-forwarded-for")?.split(",")[0].trim() ||
      "unknown";

    return c.json({
      status: "ok",
      message: "Server is healthy.",
      ip: clientIp,
      timestamp: new Date().toISOString(),
    });
  });

  // Root endpoint
  app.get("/", (c) => {
    return c.json({
      message: "Blueberry API",
      version: "2.0.0",
      endpoints: {
        movies: "/movies",
        languages: "/languages",
        watchlist: "/watchlist",
        genres: "/genres",
        people: "/people",
        companies: "/companies",
        collections: "/collections",
        health: "/health",
      },
    });
  });

  // Routes
  app.route("/movies", moviesRouter);
  app.route("/tv", tvRouter);
  app.route("/languages", languagesRouter);
  app.use("/watchlist", requireAuth);
  app.use("/watchlist/*", requireAuth);
  app.route("/watchlist", watchlistRouter);
  app.route("/genres", genresRouter);
  app.route("/people", peopleRouter);
  app.route("/companies", companiesRouter);
  app.route("/collections", collectionsRouter);
  app.use("/api/preferences", requireAuth);
  app.use("/api/preferences/*", requireAuth);
  app.route("/api/preferences", preferencesRouter);
  app.use("/ingest", requireModerator);
  app.use("/ingest/*", requireModerator);
  app.route("/ingest", ingestRouter);
  app.route("/search", searchRouter);
  app.route("/api/telemetry", telemetryRouter);
  app.route("/telemetry", telemetryRouter);
  app.route("/api/v1/oauth", oauthApiRouter);

  return app;
}

export const app = createApp();
export default app;

