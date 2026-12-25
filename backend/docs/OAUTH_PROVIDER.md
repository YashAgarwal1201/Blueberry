# Blueberry OAuth 2.0 Provider — Integration & Self-Hosting Guide

Each Blueberry deployment acts as its own independent OAuth 2.0 Authorization Server (`issuer`: `${BETTER_AUTH_URL}/api/auth`). Only operator-registered confidential clients are supported; open/dynamic client registration is disabled.

---

## 1. Discovery & Endpoints

- **RFC 8414 Discovery URL:**
  `GET ${BETTER_AUTH_URL}/.well-known/oauth-authorization-server/api/auth`
- **Authorization:** `GET ${BETTER_AUTH_URL}/api/auth/oauth2/authorize` (PKCE `S256` required)
- **Token (exchange & refresh):** `POST ${BETTER_AUTH_URL}/api/auth/oauth2/token`
- **Revocation (RFC 7009):** `POST ${BETTER_AUTH_URL}/api/auth/oauth2/revoke`
- **Resource API (v1):**
  - `GET ${BETTER_AUTH_URL}/api/v1/oauth/profile`
  - `GET ${BETTER_AUTH_URL}/api/v1/oauth/watchlist`

---

## 2. Scopes

| Scope | Description |
|-------|-------------|
| `openid` | Verifies user identity (`sub`). |
| `offline_access` | Issues a rotating `refresh_token` for long-lived access. |
| `profile:read` | Reads basic profile (`sub`, `id`, `name`, `image`, `picture`, `createdAt`). |
| `email:read` | Includes `email` and `emailVerified` on `/profile`. |
| `watchlist:read` | Reads paginated watchlist items (excludes `notes`, `review_text`, `source`). |

---

## 3. Client Integration Requirements

1. **PKCE (`S256`):** Send `code_challenge` + `code_challenge_method=S256` on `/authorize` and `code_verifier` on `/token`.
2. **`resource` parameter:** Send `resource=${BETTER_AUTH_URL}/api/v1/oauth` on **both** `/authorize` and `/token` (including `grant_type=refresh_token` requests) so issued tokens carry the required `aud` claim.
3. **Per-user refresh serialization:** Refresh tokens rotate on every use with strict reuse detection (`refreshTokenReuseInterval=0`). Reusing a rotated refresh token revokes the entire grant. Clients **must** serialize concurrent refreshes per user (e.g., distributed Redis lock) so parallel requests do not double-refresh.
4. **Revocation / Disconnect:** Call `POST /api/auth/oauth2/revoke` with `token=<refresh_token>&token_type_hint=refresh_token` and client credentials. Revoking a refresh token also removes the user's `oauthConsent` and `oauthAccessToken` rows for that client; reconnecting will prompt consent again.

---

## 4. Resource API (`/api/v1/oauth/*`)

Send `Authorization: Bearer <access_token>` (session cookies are rejected with `401`).

### `GET /api/v1/oauth/profile` (`profile:read`)
```json
{
  "sub": "usr_123",
  "name": "Example User",
  "image": null,
  "createdAt": "2026-01-01T00:00:00.000Z",
  "email": "user@example.com",
  "emailVerified": true
}
```
*(Omit `email` and `emailVerified` unless `email:read` is granted.)*

### `GET /api/v1/oauth/watchlist` (`watchlist:read`)
Query params: `limit` (default `20`, max `100`), `cursor`, `status`, `type` (`movie` | `tv`).
```json
{
  "items": [
    {
      "id": 1,
      "mediaType": "movie",
      "mediaId": 170,
      "title": "Example Movie",
      "releaseYear": 2023,
      "posterUrl": "https://...",
      "status": "want_to_watch",
      "userRating": null,
      "liked": false,
      "addedAt": "2026-01-01T00:00:00.000Z",
      "updatedAt": null
    }
  ],
  "pagination": { "nextCursor": null, "hasMore": false }
}
```

---

## 5. Operator CLI (`backend/scripts/register-oauth-client.ts`)

```bash
# Register a new confidential client (prints CLIENT_ID and CLIENT_SECRET once)
npx tsx scripts/register-oauth-client.ts \
  --name "Example App" \
  --redirect-uri https://app.example.com/callback

# List, disable, enable, or rotate secret
npx tsx scripts/register-oauth-client.ts --list
npx tsx scripts/register-oauth-client.ts --disable example-app-1234abcd
npx tsx scripts/register-oauth-client.ts --enable example-app-1234abcd
npx tsx scripts/register-oauth-client.ts --rotate-secret example-app-1234abcd
```

- `redirect-uri` must be exact, have no wildcards, and use `https://` (except `http://localhost` / `http://127.0.0.1`).
- Use `--scopes` to override the default scope set (`openid,offline_access,profile:read,watchlist:read,email:read`).

---

## 6. Production Environment & Upgrades

| Variable | Required | Default | Notes |
|----------|----------|---------|-------|
| `OAUTH_PROVIDER_ENABLED` | No | `false` | Master flag (`404` on all OAuth/discovery/v1 routes when not `"true"`). |
| `BETTER_AUTH_URL` | Yes (prod) | `http(s)://localhost:8100` | Public backend URL; must match behind reverse proxies. |
| `FRONTEND_URL` | Yes (prod) | `http://localhost:5130` | Public Vue app URL(s). |
| `BETTER_AUTH_SECRET` | **Yes (prod)** | — | Stable secret encrypting `jwks` keys. Rotating it invalidates stored keys. |
| `TRUSTED_PROXY_HEADERS` | Behind proxy | `""` | e.g. `x-forwarded-for,cf-connecting-ip`. Leave empty if directly exposed (shared IP bucket). |

- **Upgrades:** `better-auth` and `@better-auth/oauth-provider` are exact-pinned (`1.7.31`). Table creation lives in `src/db.ts`. After any bump, run `npm run verify:oauth-schema`, `npm run verify:oauth-e2e`, and `npm test`.
