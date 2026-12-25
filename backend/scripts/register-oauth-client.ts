/**
 * Operator CLI to manage confidential OAuth 2.0 clients in Blueberry.
 *
 * Security invariants:
 * - `userId` is ALWAYS `NULL` so deleting an operator account never cascades
 *   and deletes the client or active user grants.
 * - `clientSecret` is hashed with SHA-256 base64url (matching
 *   `@better-auth/oauth-provider`'s default `storeClientSecret: "hashed"`).
 * - `skipConsent` is ALWAYS `false` and `requirePKCE` is ALWAYS `true`.
 * - `redirectUris` are exact, non-wildcard URLs; `https:` is required except
 *   for `http://localhost` / `http://127.0.0.1`.
 *
 * Usage (from `backend/`):
 *   npx tsx scripts/register-oauth-client.ts --name "Example App" --redirect-uri https://app.example.com/callback
 *   npx tsx scripts/register-oauth-client.ts --list
 *   npx tsx scripts/register-oauth-client.ts --disable <client_id>
 *   npx tsx scripts/register-oauth-client.ts --enable <client_id>
 *   npx tsx scripts/register-oauth-client.ts --rotate-secret <client_id>
 */
import crypto from "crypto";
import db from "../src/db";

export const DEFAULT_OAUTH_SCOPES = [
  "openid",
  "offline_access",
  "profile:read",
  "watchlist:read",
  "email:read",
];

export function hashClientSecret(secret: string): string {
  return crypto.createHash("sha256").update(secret).digest("base64url");
}

export function validateRedirectUri(uri: string): void {
  if (!uri || uri.includes("*")) {
    throw new Error(`Wildcard or empty redirectUri is forbidden: ${uri}`);
  }
  const parsed = new URL(uri);
  const isLocalhost =
    parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocalhost)) {
    throw new Error(
      `redirectUri must use https:// (except http://localhost or http://127.0.0.1): ${uri}`,
    );
  }
}

export interface RegisterClientInput {
  clientId?: string;
  name: string;
  clientSecret?: string;
  redirectUris: string[];
  scopes?: string[];
  resources?: string[];
  tokenEndpointAuthMethod?: "client_secret_post" | "client_secret_basic";
}

export function registerConfidentialClient(input: RegisterClientInput) {
  if (!input.name?.trim()) throw new Error("--name is required");
  if (!input.redirectUris.length) {
    throw new Error("At least one --redirect-uri is required");
  }
  for (const uri of input.redirectUris) {
    validateRedirectUri(uri);
  }

  const clientId =
    input.clientId?.trim() ||
    `${input.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")}-${crypto.randomBytes(4).toString("hex")}`;

  const rawSecret = input.clientSecret || crypto.randomBytes(32).toString("base64url");
  if (rawSecret.length < 16) {
    throw new Error("clientSecret must be at least 16 characters");
  }

  const now = Date.now();
  const hashedSecret = hashClientSecret(rawSecret);
  const scopes = input.scopes?.length ? input.scopes : DEFAULT_OAUTH_SCOPES;
  const grantTypes = ["authorization_code", "refresh_token"];
  const responseTypes = ["code"];
  const authMethod = input.tokenEndpointAuthMethod ?? "client_secret_post";

  const existing = db
    .prepare(`SELECT "id" FROM "oauthClient" WHERE "clientId" = ? LIMIT 1`)
    .get(clientId) as { id: string } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE "oauthClient"
       SET "name" = ?,
           "clientSecret" = ?,
           "userId" = NULL,
           "disabled" = 0,
           "skipConsent" = 0,
           "redirectUris" = ?,
           "scopes" = ?,
           "grantTypes" = ?,
           "responseTypes" = ?,
           "tokenEndpointAuthMethod" = ?,
           "requirePKCE" = 1,
           "updatedAt" = ?
       WHERE "clientId" = ?`,
    ).run(
      input.name.trim(),
      hashedSecret,
      JSON.stringify(input.redirectUris),
      JSON.stringify(scopes),
      JSON.stringify(grantTypes),
      JSON.stringify(responseTypes),
      authMethod,
      now,
      clientId,
    );
  } else {
    db.prepare(
      `INSERT INTO "oauthClient" (
        "id", "clientId", "clientSecret", "userId", "name",
        "disabled", "skipConsent", "redirectUris", "scopes",
        "grantTypes", "responseTypes", "tokenEndpointAuthMethod",
        "requirePKCE", "createdAt", "updatedAt"
      ) VALUES (?, ?, ?, NULL, ?, 0, 0, ?, ?, ?, ?, ?, 1, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      clientId,
      hashedSecret,
      input.name.trim(),
      JSON.stringify(input.redirectUris),
      JSON.stringify(scopes),
      JSON.stringify(grantTypes),
      JSON.stringify(responseTypes),
      authMethod,
      now,
      now,
    );
  }

  const baseURL = (process.env.BETTER_AUTH_URL || "http://localhost:8100").replace(/\/$/, "");
  const resources = input.resources?.length ? input.resources : [`${baseURL}/api/v1/oauth`];
  for (const resourceId of resources) {
    const existingRes = db
      .prepare(`SELECT "id" FROM "oauthResource" WHERE "identifier" = ? LIMIT 1`)
      .get(resourceId) as { id: string } | undefined;
    if (!existingRes) {
      db.prepare(
        `INSERT INTO "oauthResource" ("id", "identifier", "name", "allowedScopes", "disabled", "createdAt", "updatedAt")
         VALUES (?, ?, ?, ?, 0, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        resourceId,
        "Blueberry OAuth API",
        JSON.stringify(scopes),
        now,
        now,
      );
    }
    const existingLink = db
      .prepare(
        `SELECT "id" FROM "oauthClientResource" WHERE "clientId" = ? AND "resourceId" = ? LIMIT 1`,
      )
      .get(clientId, resourceId) as { id: string } | undefined;
    if (!existingLink) {
      db.prepare(
        `INSERT INTO "oauthClientResource" ("id", "clientId", "resourceId", "createdAt")
         VALUES (?, ?, ?, ?)`,
      ).run(crypto.randomUUID(), clientId, resourceId, now);
    }
  }

  return {
    action: existing ? ("updated" as const) : ("created" as const),
    clientId,
    clientSecret: rawSecret,
    userId: null,
    resources,
    scopes,
  };
}

function setClientDisabled(clientId: string, disabled: boolean) {
  const res = db
    .prepare(`UPDATE "oauthClient" SET "disabled" = ?, "updatedAt" = ? WHERE "clientId" = ?`)
    .run(disabled ? 1 : 0, Date.now(), clientId);
  if (res.changes === 0) {
    throw new Error(`Client not found: ${clientId}`);
  }
}

function rotateClientSecret(clientId: string): string {
  const newSecret = crypto.randomBytes(32).toString("base64url");
  const res = db
    .prepare(`UPDATE "oauthClient" SET "clientSecret" = ?, "updatedAt" = ? WHERE "clientId" = ?`)
    .run(hashClientSecret(newSecret), Date.now(), clientId);
  if (res.changes === 0) {
    throw new Error(`Client not found: ${clientId}`);
  }
  return newSecret;
}

function listClients() {
  return db
    .prepare(
      `SELECT "clientId", "name", "disabled", "redirectUris", "scopes", "createdAt"
       FROM "oauthClient"
       ORDER BY "createdAt" DESC`,
    )
    .all();
}

function parseCliArgs(argv: string[]) {
  const redirectUris: string[] = [];
  let name = "";
  let clientId = "";
  let scopes: string[] | undefined;
  let mode: "register" | "list" | "disable" | "enable" | "rotate" = "register";
  let targetClientId = "";

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--list") mode = "list";
    else if (arg === "--disable") {
      mode = "disable";
      targetClientId = argv[++i] || "";
    } else if (arg === "--enable") {
      mode = "enable";
      targetClientId = argv[++i] || "";
    } else if (arg === "--rotate-secret") {
      mode = "rotate";
      targetClientId = argv[++i] || "";
    } else if (arg === "--name") name = argv[++i] || "";
    else if (arg === "--client-id") clientId = argv[++i] || "";
    else if (arg === "--redirect-uri") redirectUris.push(argv[++i] || "");
    else if (arg === "--scopes") {
      scopes = (argv[++i] || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return { mode, targetClientId, name, clientId, redirectUris, scopes };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (parsed.mode === "list") {
    console.table(listClients());
  } else if (parsed.mode === "disable") {
    setClientDisabled(parsed.targetClientId, true);
    console.log(`Disabled OAuth client "${parsed.targetClientId}"`);
  } else if (parsed.mode === "enable") {
    setClientDisabled(parsed.targetClientId, false);
    console.log(`Enabled OAuth client "${parsed.targetClientId}"`);
  } else if (parsed.mode === "rotate") {
    const newSecret = rotateClientSecret(parsed.targetClientId);
    console.log(`Rotated secret for "${parsed.targetClientId}"`);
    console.log(`CLIENT_SECRET (shown once): ${newSecret}`);
  } else {
    const result = registerConfidentialClient({
      clientId: parsed.clientId || undefined,
      name: parsed.name,
      redirectUris: parsed.redirectUris,
      scopes: parsed.scopes,
    });
    console.log(
      `[oauth] ${result.action} confidential client "${result.clientId}" (userId=NULL, skipConsent=false, requirePKCE=true)`,
    );
    console.log(`CLIENT_ID=${result.clientId}`);
    console.log(`CLIENT_SECRET (shown once): ${result.clientSecret}`);
  }
}
