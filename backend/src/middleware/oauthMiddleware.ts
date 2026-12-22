import crypto from "crypto";
import type { MiddlewareHandler } from "hono";
import { createLocalJWKSet, jwtVerify } from "jose";
import db from "../db";
import { auth, isUserActivelyBanned } from "../auth";
import { OAUTH_API_VERSION } from "../schemas/oauthApi";
import type { AppEnv, OAuthContext } from "../types";

function oauthErrorResponse(
  c: Parameters<MiddlewareHandler<AppEnv>>[0],
  status: 401 | 403 | 500,
  code:
    | "invalid_token"
    | "token_expired"
    | "insufficient_scope"
    | "account_suspended"
    | "grant_revoked"
    | "client_disabled"
    | "server_error",
  message: string,
  requiredScope?: string,
) {
  c.header("X-Blueberry-Api-Version", OAUTH_API_VERSION);
  if (status === 401) {
    c.header(
      "WWW-Authenticate",
      `Bearer error="invalid_token", error_description="${message.replace(/"/g, "'")}"`,
    );
  } else if (status === 403 && code === "insufficient_scope") {
    c.header(
      "WWW-Authenticate",
      `Bearer error="insufficient_scope", scope="${requiredScope || ""}"`,
    );
  }
  return c.json({ error: { code, message } }, status);
}

export function getExpectedOAuthAudience(): string {
  const baseURL = process.env.BETTER_AUTH_URL || "http://localhost:8100";
  return `${baseURL.replace(/\/$/, "")}/api/v1/oauth`;
}

export function getExpectedOAuthIssuer(): string {
  const baseURL = process.env.BETTER_AUTH_URL || "http://localhost:8100";
  return `${baseURL.replace(/\/$/, "")}/api/auth`;
}

function parseScopes(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((s): s is string => typeof s === "string");
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter((s): s is string => typeof s === "string");
    } catch {
      return raw
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function toTimestampMs(val: unknown): number | null {
  if (val == null) return null;
  if (val instanceof Date) return val.getTime();
  if (typeof val === "number") return val;
  if (typeof val === "string") {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

/**
 * Verifies an OAuth 2.0 Bearer token with LIVE SQLite checks on every request:
 * - Rejects session cookies (requires `Authorization: Bearer <token>`).
 * - Rejects session-minted JWTs from `jwt()` `/api/auth/token` (requires strict `aud`
 *   matching `/api/v1/oauth` AND a `client_id` claim; never allows missing audience).
 * - Verifies `oauthClient` exists and is not `disabled`.
 * - Verifies token / backing refresh grant exists and is not `revoked` or expired.
 * - Verifies `user` exists and is not actively banned (`banned && (!banExpires || banExpires > now)`).
 * - Verifies `requiredScope` is present (returns `403` otherwise).
 */
export function requireOAuthScope(requiredScope: string): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    c.header("X-Blueberry-Api-Version", OAUTH_API_VERSION);
    const authHeader = c.req.header("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return oauthErrorResponse(c, 401, "invalid_token", "Bearer token required");
    }
    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      return oauthErrorResponse(c, 401, "invalid_token", "Empty bearer token");
    }

    const now = Date.now();
    let oauthCtx: OAuthContext | null = null;

    if (token.split(".").length === 3) {
      // JWT access token: verify signature + strict iss/aud + client_id + live DB checks
      try {
        const jwksRes = await auth.handler(
          new Request(`${getExpectedOAuthIssuer()}/jwks`),
        );
        if (!jwksRes.ok) {
          return oauthErrorResponse(c, 500, "server_error", "Unable to load JWKS");
        }
        const jwks = (await jwksRes.json()) as Parameters<typeof createLocalJWKSet>[0];
        const keySet = createLocalJWKSet(jwks);

        const expectedAud = getExpectedOAuthAudience();
        const expectedIss = getExpectedOAuthIssuer();
        const { payload } = await jwtVerify(token, keySet, {
          issuer: expectedIss,
          audience: expectedAud,
        });

        // Explicitly reject session-minted JWTs (from /api/auth/token) that lack OAuth client_id
        const clientId =
          typeof payload.client_id === "string"
            ? payload.client_id
            : typeof payload.azp === "string"
              ? payload.azp
              : "";
        const userId = typeof payload.sub === "string" ? payload.sub : "";
        if (!clientId || !userId) {
          return oauthErrorResponse(
            c,
            401,
            "invalid_token",
            "Token missing required OAuth client_id or sub claim",
          );
        }

        // Strict audience check (belt-and-suspenders: never accept missing aud)
        const audClaim = payload.aud;
        const audMatch = Array.isArray(audClaim)
          ? audClaim.includes(expectedAud)
          : audClaim === expectedAud;
        if (!audMatch) {
          return oauthErrorResponse(c, 401, "invalid_token", "Invalid audience");
        }

        // Live DB check: client must exist and not be disabled
        const clientRow = db
          .prepare(`SELECT "disabled" FROM "oauthClient" WHERE "clientId" = ? LIMIT 1`)
          .get(clientId) as { disabled?: number | null } | undefined;
        if (!clientRow || clientRow.disabled) {
          return oauthErrorResponse(c, 401, "client_disabled", "Client is disabled");
        }

        // Live DB check: active grant must exist in oauthConsent
        const activeConsent = db
          .prepare(
            `SELECT "id" FROM "oauthConsent" WHERE "clientId" = ? AND "userId" = ? LIMIT 1`,
          )
          .get(clientId, userId) as { id?: string } | undefined;
        if (!activeConsent) {
          return oauthErrorResponse(c, 401, "grant_revoked", "Grant has been revoked");
        }

        oauthCtx = {
          userId,
          clientId,
          scopes: parseScopes(payload.scope),
          tokenType: "jwt",
        };
      } catch (err) {
        const isExpired = (err as { code?: string })?.code === "ERR_JWT_EXPIRED";
        return oauthErrorResponse(
          c,
          401,
          isExpired ? "token_expired" : "invalid_token",
          isExpired ? "Access token expired" : "Invalid or expired JWT",
        );
      }
    } else {
      // Opaque access token: live DB lookup in oauthAccessToken
      const shaB64u = crypto.createHash("sha256").update(token).digest("base64url");
      const shaHex = crypto.createHash("sha256").update(token).digest("hex");
      const row = db
        .prepare(
          `SELECT "userId", "clientId", "scopes", "resources", "expiresAt", "revoked", "refreshId"
           FROM "oauthAccessToken"
           WHERE "token" IN (?, ?, ?)
           LIMIT 1`,
        )
        .get(token, shaB64u, shaHex) as
        | {
            userId?: string | null;
            clientId: string;
            scopes: string;
            resources?: string | null;
            expiresAt?: number | string | null;
            revoked?: number | string | null;
            refreshId?: string | null;
          }
        | undefined;

      if (!row || !row.userId) {
        return oauthErrorResponse(c, 401, "invalid_token", "Unknown access token");
      }
      if (row.revoked) {
        return oauthErrorResponse(c, 401, "grant_revoked", "Token revoked");
      }
      const expMs = toTimestampMs(row.expiresAt);
      if (expMs !== null && expMs <= now) {
        return oauthErrorResponse(c, 401, "token_expired", "Access token expired");
      }

      // Strict resource/audience binding (never allowMissingAudience)
      const expectedAud = getExpectedOAuthAudience();
      const resources = parseScopes(row.resources);
      if (!resources.includes(expectedAud)) {
        return oauthErrorResponse(c, 401, "invalid_token", "Invalid token audience");
      }

      // If tied to a refresh token, verify it is not revoked
      if (row.refreshId) {
        const rtRow = db
          .prepare(`SELECT "revoked" FROM "oauthRefreshToken" WHERE "id" = ? LIMIT 1`)
          .get(row.refreshId) as { revoked?: number | string | null } | undefined;
        if (!rtRow || rtRow.revoked) {
          return oauthErrorResponse(c, 401, "grant_revoked", "Grant revoked");
        }
      }

      // Live DB check: client must exist and not be disabled
      const clientRow = db
        .prepare(`SELECT "disabled" FROM "oauthClient" WHERE "clientId" = ? LIMIT 1`)
        .get(row.clientId) as { disabled?: number | null } | undefined;
      if (!clientRow || clientRow.disabled) {
        return oauthErrorResponse(c, 401, "client_disabled", "Client is disabled");
      }

      oauthCtx = {
        userId: row.userId,
        clientId: row.clientId,
        scopes: parseScopes(row.scopes),
        tokenType: "opaque",
      };
    }

    // Live DB check: user must exist and NOT be actively banned (handles banExpires)
    const userRow = db
      .prepare(`SELECT "id", "banned", "banExpires" FROM "user" WHERE "id" = ? LIMIT 1`)
      .get(oauthCtx.userId) as
      | { id: string; banned?: number | null; banExpires?: number | string | null }
      | undefined;
    if (!userRow) {
      return oauthErrorResponse(c, 401, "invalid_token", "User not found");
    }
    if (isUserActivelyBanned(userRow)) {
      return oauthErrorResponse(c, 403, "account_suspended", "User account is suspended");
    }

    // Scope enforcement
    if (!oauthCtx.scopes.includes(requiredScope)) {
      return oauthErrorResponse(
        c,
        403,
        "insufficient_scope",
        `Missing required scope: ${requiredScope}`,
        requiredScope,
      );
    }

    c.set("oauth", oauthCtx);
    await next();
  };
}

