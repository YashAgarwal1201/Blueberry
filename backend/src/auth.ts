import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { admin, jwt, magicLink } from "better-auth/plugins";
import { oauthProvider } from "@better-auth/oauth-provider";
import db from "./db";
import fs from "fs";
import path from "path";

const certPath = path.join(process.cwd(), "certs", "localhost.pem");
const keyPath = path.join(process.cwd(), "certs", "localhost-key.pem");
const hasCerts = fs.existsSync(certPath) && fs.existsSync(keyPath);
const defaultBaseUrl = hasCerts ? "https://localhost:8100" : "http://localhost:8100";
const baseURL = process.env.BETTER_AUTH_URL || defaultBaseUrl;
const frontendURL =
  process.env.FRONTEND_URL?.split(",")[0]?.trim() || "http://localhost:5130";

const isProduction = process.env.NODE_ENV === "production";
if (isProduction && !process.env.BETTER_AUTH_SECRET) {
  throw new Error(
    "BETTER_AUTH_SECRET must be set to a stable value in production (used to encrypt JWKS signing keys; rotating it invalidates stored keys).",
  );
}

const envOrigins = [
  ...(process.env.FRONTEND_URL ? process.env.FRONTEND_URL.split(",").map((u) => u.trim()) : []),
  ...(process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL.trim()] : []),
  ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS
    ? process.env.BETTER_AUTH_TRUSTED_ORIGINS.split(",").map((u) => u.trim())
    : []),
];

const trustedOrigins = Array.from(
  new Set([
    ...envOrigins,
    "http://localhost:5130",
    "http://127.0.0.1:5130",
    "https://localhost:5130",
    "https://127.0.0.1:5130",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:80",
    "http://localhost",
  ]),
);

/**
 * Returns true if the given user row is actively banned right now.
 * Expired bans (`banExpires <= now`) are NOT treated as active.
 */
export function isUserActivelyBanned(userRow: {
  banned?: number | boolean | null;
  banExpires?: number | Date | string | null;
}): boolean {
  if (!userRow.banned) return false;
  if (!userRow.banExpires) return true;
  const expiresMs =
    userRow.banExpires instanceof Date
      ? userRow.banExpires.getTime()
      : typeof userRow.banExpires === "number"
        ? userRow.banExpires
        : Date.parse(userRow.banExpires);
  if (Number.isNaN(expiresMs)) return true;
  return expiresMs > Date.now();
}

/**
 * Enforces `user.banned` / `user.banExpires` on OAuth `/oauth2/token` for both
 * `authorization_code` and `refresh_token` grants because
 * `@better-auth/oauth-provider@1.7.31` has no built-in banned check.
 */
export const oauthBanCheckHook = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== "/oauth2/token") return;

  const body = (ctx.body || {}) as Record<string, unknown>;
  const grantType = typeof body.grant_type === "string" ? body.grant_type : "";
  let userId: string | undefined;

  if (grantType === "refresh_token" && typeof body.refresh_token === "string") {
    // Better Auth hashes refresh tokens with SHA-256 base64url or stores raw depending on config;
    // try exact lookup first, then SHA-256 hex/base64url hashes.
    const crypto = await import("crypto");
    const raw = body.refresh_token;
    const shaHex = crypto.createHash("sha256").update(raw).digest("hex");
    const shaB64u = crypto.createHash("sha256").update(raw).digest("base64url");
    const row = db
      .prepare(
        `SELECT "userId" FROM "oauthRefreshToken" WHERE "token" IN (?, ?, ?) LIMIT 1`,
      )
      .get(raw, shaHex, shaB64u) as { userId?: string } | undefined;
    userId = row?.userId;
  } else if (grantType === "authorization_code" && typeof body.code === "string") {
    // Authorization codes are stored in `verification` table as JSON value containing `userId`.
    const crypto = await import("crypto");
    const raw = body.code;
    const shaB64u = crypto.createHash("sha256").update(raw).digest("base64url");
    const row = db
      .prepare(
        `SELECT "value" FROM "verification" WHERE "identifier" IN (?, ?) LIMIT 1`,
      )
      .get(raw, shaB64u) as { value?: string } | undefined;
    if (row?.value) {
      try {
        const parsed = JSON.parse(row.value) as { userId?: string };
        userId = parsed.userId;
      } catch {
        // Ignore unparseable verification rows; token endpoint will validate the code.
      }
    }
  }

  if (!userId) return;

  const userRow = db
    .prepare(`SELECT "banned", "banExpires" FROM "user" WHERE "id" = ? LIMIT 1`)
    .get(userId) as
    | { banned?: number | null; banExpires?: number | string | null }
    | undefined;

  if (userRow && isUserActivelyBanned(userRow)) {
    throw new APIError("FORBIDDEN", {
      error: "access_denied",
      error_description: "User account is suspended",
    });
  }
});

const trustedProxyHeaders = process.env.TRUSTED_PROXY_HEADERS
  ? process.env.TRUSTED_PROXY_HEADERS.split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
  : [];

const accessTokenExpiresIn = Number(process.env.OAUTH_ACCESS_TOKEN_TTL || 900);
const refreshTokenExpiresIn = Number(process.env.OAUTH_REFRESH_TOKEN_TTL || 2592000);
const oauthScopes = (
  process.env.OAUTH_SCOPES ||
  "openid,offline_access,profile:read,watchlist:read,email:read"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const rateLimitWindow = Number(process.env.OAUTH_RATE_LIMIT_WINDOW || 60);
const authorizeRateLimitMax = Number(process.env.OAUTH_AUTHORIZE_RATE_LIMIT_MAX || 30);
const tokenRateLimitMax = Number(process.env.OAUTH_TOKEN_RATE_LIMIT_MAX || 20);

export const auth = betterAuth({
  database: db,
  baseURL,
  trustedOrigins,
  advanced: {
    ipAddress: {
      // Only trust forwarded IP headers when explicitly configured for a proxy deployment
      // (e.g., TRUSTED_PROXY_HEADERS="x-forwarded-for,cf-connecting-ip").
      ipAddressHeaders: trustedProxyHeaders,
    },
  },
  rateLimit: {
    // Explicitly enabled (Better Auth disables rate limiting outside production by default)
    enabled: true,
    customRules: {
      "/oauth2/authorize": { window: rateLimitWindow, max: authorizeRateLimitMax },
      "/oauth2/token": { window: rateLimitWindow, max: tokenRateLimitMax },
    },
  },
  hooks: {
    before: oauthBanCheckHook,
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    sendResetPassword: async ({ user, url, token }) => {
      // [TODO - EMAIL SERVER SETUP]: Integrate a real SMTP/Email provider (e.g., Resend, SendGrid, AWS SES).
      if (process.env.NODE_ENV !== "production") {
        console.log(`\n=== 🔐 PASSWORD RESET REQUEST ===`);
        console.log(`For: ${user.email}`);
        console.log(`Token: ${token}`);
        console.log(`Reset Link: ${url}`);
        console.log(`=================================\n`);
      }
    },
  },
  plugins: [
    admin(),
    jwt(),
    oauthProvider({
      loginPage: `${frontendURL}/login`,
      consentPage: `${frontendURL}/oauth/consent`,
      scopes: oauthScopes,
      resources: [`${baseURL}/api/v1/oauth`],
      accessTokenExpiresIn,
      refreshTokenExpiresIn,
      refreshTokenReuseInterval: 0, // strict: any reuse revokes grant
      allowDynamicClientRegistration: false,
    }),
    magicLink({
      sendMagicLink: async ({ email, token, url }) => {
        // [TODO - EMAIL SERVER SETUP]: Integrate a real SMTP/Email provider (e.g., Resend, SendGrid, AWS SES).
        if (process.env.NODE_ENV !== "production") {
          console.log(`\n=== ✉️ MAGIC LINK REQUEST ===`);
          console.log(`For: ${email}`);
          console.log(`Token: ${token}`);
          console.log(`Magic Link: ${url}`);
          console.log(`=============================\n`);
        }
      },
    }),
  ],
});
