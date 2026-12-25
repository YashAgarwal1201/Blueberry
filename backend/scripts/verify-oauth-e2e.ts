/**
 * End-to-end OAuth 2.0 Provider verification script against the real Hono `app`.
 *
 * Uses a fresh temporary SQLite DB (`DATABASE_PATH` must point to a temp file).
 * Usage (from `backend/`):
 *   npm run verify:oauth-e2e
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tempDb = path.join(os.tmpdir(), `blueberry-oauth-e2e-${Date.now()}.db`);
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = tempDb;
process.env.BETTER_AUTH_URL = "http://localhost:8100";
process.env.TRUSTED_PROXY_HEADERS = "x-forwarded-for";

const BASE = "http://localhost:8100";
const REDIRECT_URI = "https://app.example.com/callback";
const RESOURCE = `${BASE}/api/v1/oauth`;
const CLIENT_ID = "test-client-a";
const CLIENT_SECRET = "test-client-a-super-secret-e2e-123456";

function makePkce() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

async function main() {
  const { default: db } = await import("../src/db");
  const { app } = await import("../src/index");
  const { auth } = await import("../src/auth");
  const { registerConfidentialClient } = await import("./register-oauth-client");
  const { OAuthProfileResponseSchema, OAuthWatchlistResponseSchema, OAuthErrorResponseSchema } =
    await import("../src/schemas/oauthApi");

  async function signUpAndSignIn(email: string, password: string, name: string, ip: string) {
    await auth.api.signUpEmail({ body: { email, password, name } });
    const signInRes = await app.request(`${BASE}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(signInRes.status, 200);
    const cookie = (signInRes.headers.get("set-cookie") || "").split(";")[0];
    const body = (await signInRes.json()) as { user: { id: string } };
    return { userId: body.user.id, cookie };
  }

  async function authorizeAndConsent(cookie: string, scopes: string, challenge: string) {
    const params = new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      scope: scopes,
      state: "state-123",
      code_challenge: challenge,
      code_challenge_method: "S256",
      resource: RESOURCE,
    });
    const authRes = await app.request(`${BASE}/api/auth/oauth2/authorize?${params}`, {
      headers: { cookie },
      redirect: "manual",
    });
    const loc = authRes.headers.get("location") || "";
    const locUrl = new URL(loc, BASE);
    const directCode = locUrl.searchParams.get("code");
    if (directCode) return directCode;
    const consentRes = await app.request(`${BASE}/api/auth/oauth2/consent`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie,
        origin: "http://localhost:5130",
      },
      body: JSON.stringify({ accept: true, oauth_query: locUrl.search.slice(1) }),
    });
    const consentBody = (await consentRes.json()) as { url?: string };
    const code = new URL(consentBody.url || "").searchParams.get("code");
    assert.ok(code, `Expected code from consent, got ${JSON.stringify(consentBody)}`);
    return code;
  }

  async function issueTokens(cookie: string, scopes: string) {
    const { verifier, challenge } = makePkce();
    const code = await authorizeAndConsent(cookie, scopes, challenge);
    const tokenRes = await app.request(`${BASE}/api/auth/oauth2/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT_URI,
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        code_verifier: verifier,
        resource: RESOURCE,
      }),
    });
    const tokenJson = (await tokenRes.json()) as any;
    assert.equal(tokenRes.status, 200, `Token exchange failed: ${JSON.stringify(tokenJson)}`);
    return tokenJson as { access_token: string; refresh_token?: string };
  }

  // 1. Flag OFF returns 404 on plugin, all 3 discovery paths, and /api/v1/oauth/*
  process.env.OAUTH_PROVIDER_ENABLED = "false";
  for (const p of [
    "/api/auth/oauth2/authorize",
    "/api/auth/oauth2/token",
    "/api/auth/.well-known/oauth-authorization-server",
    "/api/auth/.well-known/openid-configuration",
    "/.well-known/oauth-authorization-server/api/auth",
    "/api/v1/oauth/profile",
    "/api/v1/oauth/watchlist",
  ]) {
    assert.equal((await app.request(`${BASE}${p}`)).status, 404, `Flag OFF: ${p}`);
  }
  console.log("PASS: Flag OFF returns 404 everywhere");

  process.env.OAUTH_PROVIDER_ENABLED = "true";

  // 2. Register client via operator script
  registerConfidentialClient({
    clientId: CLIENT_ID,
    name: "Test Client A",
    clientSecret: CLIENT_SECRET,
    redirectUris: [REDIRECT_URI],
    scopes: ["openid", "offline_access", "profile:read", "watchlist:read", "email:read"],
  });

  // 3. Seed users & media
  const u1 = await signUpAndSignIn("u1@blueberry.test", "Password123!", "User One", "198.51.100.1");
  const u2 = await signUpAndSignIn("u2@blueberry.test", "Password123!", "User Two", "198.51.100.2");
  db.prepare(`INSERT INTO movies (id, title, release_year, poster_url) VALUES (1, 'Movie A', 2020, 'https://img/a.jpg')`).run();
  db.prepare(`INSERT INTO movies (id, title, release_year, poster_url) VALUES (2, 'Movie B', 2021, 'https://img/b.jpg')`).run();
  db.prepare(`INSERT INTO tv_shows (id, title, first_air_date, poster_url) VALUES (10, 'Show X', '2022-05-01', 'https://img/x.jpg')`).run();
  db.prepare(`INSERT INTO watchlist (id, user_id, movie_id, status, added_at, notes, review_text, source) VALUES (101, ?, 1, 'watched', '2026-01-01T10:00:00Z', 'SECRET_NOTE', 'SECRET_REVIEW', 'manual')`).run(u1.userId);
  db.prepare(`INSERT INTO watchlist (id, user_id, show_id, status, added_at, notes, review_text, source) VALUES (102, ?, 10, 'watching', '2026-01-02T10:00:00Z', 'SECRET_NOTE_2', 'SECRET_REVIEW_2', 'import')`).run(u1.userId);
  db.prepare(`INSERT INTO watchlist (id, user_id, movie_id, status, added_at) VALUES (201, ?, 2, 'want_to_watch', '2026-01-03T10:00:00Z')`).run(u2.userId);

  // 4. Mismatched redirect_uri at authorize & token, unknown client_id, invalid PKCE verifier
  const badAuthRedirect = await app.request(
    `${BASE}/api/auth/oauth2/authorize?` +
      new URLSearchParams({
        response_type: "code",
        client_id: CLIENT_ID,
        redirect_uri: "https://evil.example/cb",
        scope: "profile:read",
        state: "s",
        code_challenge: makePkce().challenge,
        code_challenge_method: "S256",
        resource: RESOURCE,
      }),
    { headers: { cookie: u1.cookie }, redirect: "manual" },
  );
  const badAuthLoc = badAuthRedirect.headers.get("location") || "";
  assert.ok(
    !badAuthLoc.startsWith("https://evil.example"),
    `Must NEVER redirect to unregistered redirect_uri, got ${badAuthRedirect.status} ${badAuthLoc}`,
  );
  assert.ok(
    badAuthRedirect.status >= 400 || badAuthLoc.includes("error="),
    `Expected error on bad redirect_uri, got ${badAuthRedirect.status} ${badAuthLoc}`,
  );

  const unknownClientRes = await app.request(
    `${BASE}/api/auth/oauth2/authorize?` +
      new URLSearchParams({
        response_type: "code",
        client_id: "does-not-exist",
        redirect_uri: REDIRECT_URI,
        scope: "profile:read",
        state: "s",
        code_challenge: makePkce().challenge,
        code_challenge_method: "S256",
      }),
    { headers: { cookie: u1.cookie }, redirect: "manual" },
  );
  const unknownClientLoc = unknownClientRes.headers.get("location") || "";
  assert.ok(
    !unknownClientLoc.startsWith(REDIRECT_URI),
    `Must NEVER redirect to client URI for unknown client_id, got ${unknownClientRes.status} ${unknownClientLoc}`,
  );
  assert.ok(
    unknownClientRes.status >= 400 || unknownClientLoc.includes("error="),
    `Expected error on unknown client_id, got ${unknownClientRes.status} ${unknownClientLoc}`,
  );

  const { verifier: goodVerifier, challenge: goodChallenge } = makePkce();
  const mismatchCode = await authorizeAndConsent(u1.cookie, "profile:read", goodChallenge);
  const badTokenRedirect = await app.request(`${BASE}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: mismatchCode,
      redirect_uri: "https://app.example.com/wrong-callback",
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      code_verifier: goodVerifier,
      resource: RESOURCE,
    }),
  });
  assert.ok(badTokenRedirect.status >= 400, `Expected token redirect_uri mismatch rejection, got ${badTokenRedirect.status}`);

  const { challenge: pkceChallenge } = makePkce();
  const pkceCode = await authorizeAndConsent(u1.cookie, "profile:read", pkceChallenge);
  const badPkceRes = await app.request(`${BASE}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: pkceCode,
      redirect_uri: REDIRECT_URI,
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      code_verifier: "completely-wrong-verifier-value-that-fails-pkce",
      resource: RESOURCE,
    }),
  });
  assert.ok(badPkceRes.status >= 400, `Expected invalid PKCE verifier rejection, got ${badPkceRes.status}`);
  console.log("PASS: redirect_uri mismatch (authorize & token), unknown client_id, invalid PKCE verifier rejected");

  // 5. End-to-end Code + PKCE exchange
  const t1ProfileOnly = await issueTokens(u1.cookie, "profile:read");
  const t1Full = await issueTokens(u1.cookie, "profile:read watchlist:read email:read");
  const t2Full = await issueTokens(u2.cookie, "offline_access profile:read watchlist:read");
  console.log("PASS: End-to-end code + PKCE exchange");

  // 6. Expired opaque access token & wrong audience rejection
  const expiredRaw = "expired-opaque-token-123";
  const expiredHash = crypto.createHash("sha256").update(expiredRaw).digest("base64url");
  db.prepare(
    `INSERT INTO "oauthAccessToken" ("id", "token", "clientId", "userId", "resources", "scopes", "expiresAt")
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(crypto.randomUUID(), expiredHash, CLIENT_ID, u1.userId, JSON.stringify([RESOURCE]), JSON.stringify(["profile:read"]), Date.now() - 60_000);
  assert.equal((await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${expiredRaw}` } })).status, 401);

  const wrongAudRaw = "wrong-aud-opaque-token-123";
  const wrongAudHash = crypto.createHash("sha256").update(wrongAudRaw).digest("base64url");
  db.prepare(
    `INSERT INTO "oauthAccessToken" ("id", "token", "clientId", "userId", "resources", "scopes", "expiresAt")
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(crypto.randomUUID(), wrongAudHash, CLIENT_ID, u1.userId, JSON.stringify(["https://other-api.example"]), JSON.stringify(["profile:read"]), Date.now() + 60_000);
  assert.equal((await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${wrongAudRaw}` } })).status, 401);
  console.log("PASS: Expired access token & wrong audience rejected (401)");

  // 7. Blocked /api/auth/token & session-minted JWT rejected
  assert.equal((await app.request(`${BASE}/api/auth/token`, { headers: { cookie: u1.cookie } })).status, 404);
  const directJwt = ((await (await auth.handler(new Request(`${BASE}/api/auth/token`, { headers: { cookie: u1.cookie } }))).json()) as any).token;
  assert.equal((await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${directJwt}` } })).status, 401);
  console.log("PASS: /api/auth/token blocked & session-minted JWT rejected (401)");

  // 8. Session cookie vs OAuth token separation
  assert.equal((await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { cookie: u1.cookie } })).status, 401);
  assert.equal((await app.request(`${BASE}/watchlist`, { headers: { authorization: `Bearer ${t1Full.access_token}` } })).status, 401);
  assert.equal((await app.request(`${BASE}/api/preferences`, { headers: { authorization: `Bearer ${t1Full.access_token}` } })).status, 401);
  console.log("PASS: Session cookie vs OAuth bearer separation");

  // 9. Scope enforcement, email:read gating, watchlist allowlist, cursor stability & cross-user isolation
  const pNoEmailRes = await app.request(`${BASE}/api/v1/oauth/profile`, {
    headers: { authorization: `Bearer ${t1ProfileOnly.access_token}` },
  });
  assert.equal(pNoEmailRes.headers.get("x-blueberry-api-version"), "1");
  const pNoEmail = OAuthProfileResponseSchema.parse(await pNoEmailRes.json());
  assert.equal("email" in pNoEmail, false);
  assert.equal("id" in pNoEmail, false);
  assert.equal("email_verified" in pNoEmail, false);
  assert.equal("picture" in pNoEmail, false);

  const pWithEmailRes = await app.request(`${BASE}/api/v1/oauth/profile`, {
    headers: { authorization: `Bearer ${t1Full.access_token}` },
  });
  const pWithEmail = OAuthProfileResponseSchema.parse(await pWithEmailRes.json());
  assert.equal(pWithEmail.email, "u1@blueberry.test");
  assert.equal(typeof pWithEmail.emailVerified, "boolean");

  const forbiddenWlRes = await app.request(`${BASE}/api/v1/oauth/watchlist`, {
    headers: { authorization: `Bearer ${t1ProfileOnly.access_token}` },
  });
  assert.equal(forbiddenWlRes.status, 403);
  assert.ok((forbiddenWlRes.headers.get("www-authenticate") || "").includes('error="insufficient_scope"'));
  const forbiddenErr = OAuthErrorResponseSchema.parse(await forbiddenWlRes.json());
  assert.equal(forbiddenErr.error.code, "insufficient_scope");

  const wl1 = OAuthWatchlistResponseSchema.parse(
    await (await app.request(`${BASE}/api/v1/oauth/watchlist?limit=1`, { headers: { authorization: `Bearer ${t1Full.access_token}` } })).json(),
  );
  assert.equal(wl1.items[0].title, "Show X");
  assert.equal("notes" in wl1.items[0], false);
  assert.equal("review_text" in wl1.items[0], false);
  assert.equal("source" in wl1.items[0], false);
  db.prepare(`INSERT INTO watchlist (id, user_id, movie_id, status, added_at) VALUES (103, ?, 2, 'watching', '2026-01-05T10:00:00Z')`).run(u1.userId);
  const wl2 = OAuthWatchlistResponseSchema.parse(
    await (await app.request(`${BASE}/api/v1/oauth/watchlist?limit=1&cursor=${wl1.pagination.nextCursor}`, { headers: { authorization: `Bearer ${t1Full.access_token}` } })).json(),
  );
  assert.equal(wl2.items[0].title, "Movie A");
  const wlU2 = OAuthWatchlistResponseSchema.parse(
    await (await app.request(`${BASE}/api/v1/oauth/watchlist`, { headers: { authorization: `Bearer ${t2Full.access_token}` } })).json(),
  );
  assert.equal(wlU2.items.length, 1);
  assert.equal(wlU2.items[0].id, 201);
  console.log("PASS: Contract schemas, scopes, email:read, allowlist, cursor stability & cross-user isolation");

  // 10. Live DB checks: active ban, expired ban, disabled client, revoked grant
  db.prepare(`UPDATE "user" SET banned = 1, banExpires = ? WHERE id = ?`).run(Date.now() + 3600_000, u1.userId);
  assert.equal((await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${t1Full.access_token}` } })).status, 403);
  db.prepare(`UPDATE "user" SET banned = 1, banExpires = ? WHERE id = ?`).run(Date.now() - 3600_000, u1.userId);
  assert.equal((await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${t1Full.access_token}` } })).status, 200);
  db.prepare(`UPDATE "oauthClient" SET disabled = 1 WHERE clientId = ?`).run(CLIENT_ID);
  assert.equal((await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${t1Full.access_token}` } })).status, 401);
  db.prepare(`UPDATE "oauthClient" SET disabled = 0 WHERE clientId = ?`).run(CLIENT_ID);
  db.prepare(`DELETE FROM "oauthConsent" WHERE clientId = ? AND userId = ?`).run(CLIENT_ID, u1.userId);
  assert.equal((await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${t1Full.access_token}` } })).status, 401);
  console.log("PASS: Live DB mid-token checks");

  // 11. Refresh rotation & reuse detection
  const rt1 = t2Full.refresh_token!;
  const ref1 = await app.request(`${BASE}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: rt1, client_id: CLIENT_ID, client_secret: CLIENT_SECRET, resource: RESOURCE }),
  });
  assert.equal(ref1.status, 200);
  const ref1Json = (await ref1.json()) as any;
  const rt2 = ref1Json.refresh_token;
  // Confirm refreshed access token still carries valid audience and works on /api/v1/oauth/profile
  assert.equal(
    (await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${ref1Json.access_token}` } })).status,
    200,
    "Refreshed token must still have valid aud and work on /api/v1/oauth/profile",
  );
  assert.ok(rt2 && rt2 !== rt1);
  assert.ok((await app.request(`${BASE}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: rt1, client_id: CLIENT_ID, client_secret: CLIENT_SECRET, resource: RESOURCE }),
  })).status >= 400);
  assert.ok((await app.request(`${BASE}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: rt2, client_id: CLIENT_ID, client_secret: CLIENT_SECRET, resource: RESOURCE }),
  })).status >= 400);
  console.log("PASS: Refresh rotation, refreshed aud check & reuse detection");

  // 11b. Connected Apps delete-consent kills BOTH live access token and refresh token,
  // and MUST NOT allow cross-user deletion of another user's consent.
  const u3 = await signUpAndSignIn("u3@blueberry.test", "Password123!", "User Three", "198.51.100.30");
  const t3 = await issueTokens(u3.cookie, "offline_access profile:read");
  assert.equal((await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${t3.access_token}` } })).status, 200);
  const consentsU3 = (await (await app.request(`${BASE}/api/auth/oauth2/get-consents`, { headers: { cookie: u3.cookie } })).json()) as Array<{ id: string }>;
  assert.equal(consentsU3.length, 1);

  // Cross-user negative test: u2 tries to delete u3's consent (even if spoofing userId in body)
  await app.request(`${BASE}/api/auth/oauth2/delete-consent`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: u2.cookie, origin: "http://localhost:5130" },
    body: JSON.stringify({ id: consentsU3[0].id, userId: u3.userId }),
  });
  assert.equal(
    (await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${t3.access_token}` } })).status,
    200,
    "Another user must NEVER be able to revoke u3's tokens",
  );

  const delConsentRes = await app.request(`${BASE}/api/auth/oauth2/delete-consent`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: u3.cookie, origin: "http://localhost:5130" },
    body: JSON.stringify({ id: consentsU3[0].id }),
  });
  assert.equal(delConsentRes.status, 200);
  assert.equal((await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${t3.access_token}` } })).status, 401);
  assert.ok((await app.request(`${BASE}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t3.refresh_token!, client_id: CLIENT_ID, client_secret: CLIENT_SECRET, resource: RESOURCE }),
  })).status >= 400);
  console.log("PASS: delete-consent is session-scoped & kills both live access token (401) and refresh token");

  // 11c. RFC 7009 /oauth2/revoke: cross-client negative test + owner revoke kills both tokens
  const CLIENT_B_ID = "test-client-b";
  const CLIENT_B_SECRET = "test-client-b-super-secret-123456";
  registerConfidentialClient({
    clientId: CLIENT_B_ID,
    name: "Test Client B",
    clientSecret: CLIENT_B_SECRET,
    redirectUris: ["https://other.example.com/cb"],
    scopes: ["openid", "offline_access", "profile:read"],
  });

  const u4 = await signUpAndSignIn("u4@blueberry.test", "Password123!", "User Four", "198.51.100.40");
  const t4 = await issueTokens(u4.cookie, "offline_access profile:read");
  assert.equal((await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${t4.access_token}` } })).status, 200);

  // Client B with valid credentials tries to revoke Client A's refresh token (form & Basic auth)
  await app.request(`${BASE}/api/auth/oauth2/revoke`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      token: t4.refresh_token!,
      token_type_hint: "refresh_token",
      client_id: CLIENT_B_ID,
      client_secret: CLIENT_B_SECRET,
    }),
  });
  await app.request(`${BASE}/api/auth/oauth2/revoke`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      authorization: `Basic ${Buffer.from(`${CLIENT_B_ID}:${CLIENT_B_SECRET}`).toString("base64")}`,
    },
    body: new URLSearchParams({
      token: t4.refresh_token!,
      token_type_hint: "refresh_token",
    }),
  });
  assert.equal(
    (await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${t4.access_token}` } })).status,
    200,
    "Client B must NEVER be able to revoke Client A's grant",
  );

  // Right client_id with missing or wrong secret must NOT revoke anything
  await app.request(`${BASE}/api/auth/oauth2/revoke`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      token: t4.refresh_token!,
      token_type_hint: "refresh_token",
      client_id: CLIENT_ID,
    }),
  });
  await app.request(`${BASE}/api/auth/oauth2/revoke`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      token: t4.refresh_token!,
      token_type_hint: "refresh_token",
      client_id: CLIENT_ID,
      client_secret: "wrong-client-secret-value-123456",
    }),
  });
  assert.equal(
    (await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${t4.access_token}` } })).status,
    200,
    "Missing or wrong client_secret must NEVER revoke Client A's grant",
  );

  // Owner Client A revokes its own refresh token
  const revokeRes = await app.request(`${BASE}/api/auth/oauth2/revoke`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      token: t4.refresh_token!,
      token_type_hint: "refresh_token",
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
    }),
  });
  assert.equal(revokeRes.status, 200);
  assert.equal((await app.request(`${BASE}/api/v1/oauth/profile`, { headers: { authorization: `Bearer ${t4.access_token}` } })).status, 401);
  assert.ok((await app.request(`${BASE}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: t4.refresh_token!, client_id: CLIENT_ID, client_secret: CLIENT_SECRET, resource: RESOURCE }),
  })).status >= 400);
  console.log("PASS: /oauth2/revoke blocks cross-client revoke & owner revoke kills both live access token (401) and refresh token");

  // 12. Rate limiting fires 429 on /oauth2/token
  let saw429 = false;
  for (let i = 0; i < 25; i++) {
    const r = await app.request(`${BASE}/api/auth/oauth2/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": "203.0.113.99" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: "invalid", client_id: CLIENT_ID, client_secret: CLIENT_SECRET }),
    });
    if (r.status === 429) {
      saw429 = true;
      break;
    }
  }
  assert.equal(saw429, true);
  console.log("PASS: Rate limiter fires 429 on /oauth2/token");

  db.close();
  fs.rmSync(tempDb, { force: true });
  console.log("\nALL OAUTH E2E CHECKS PASSED!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
