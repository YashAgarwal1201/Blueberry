import { Hono } from "hono";
import db from "../db";
import { requireOAuthScope } from "../middleware/oauthMiddleware";
import { resolveImage } from "../utils/imageUtils";
import { buildOAuthOpenApiSpec, OAUTH_API_VERSION } from "../schemas/oauthApi";
import type { AppEnv } from "../types";

const oauthApiRouter = new Hono<AppEnv>();

oauthApiRouter.get("/openapi.json", (c) => {
  c.header("X-Blueberry-Api-Version", OAUTH_API_VERSION);
  return c.json(buildOAuthOpenApiSpec(process.env.BETTER_AUTH_URL || "https://localhost:8100"));
});

function encodeCursor(addedAt: string, id: number): string {
  return Buffer.from(JSON.stringify({ addedAt, id }), "utf8").toString("base64url");
}

function decodeCursor(raw: string): { addedAt: string; id: number } | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (typeof parsed?.addedAt === "string" && typeof parsed?.id === "number") {
      return { addedAt: parsed.addedAt, id: parsed.id };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * GET /api/v1/oauth/profile
 * Requires `profile:read`. Returns `sub` for generic OAuth2/OIDC compatibility.
 * Only includes `email` and `emailVerified` if `email:read` is also granted.
 * Explicitly excludes `role`, `banned`, `banReason`, `banExpires`, `preferences`.
 */
oauthApiRouter.get("/profile", requireOAuthScope("profile:read"), (c) => {
  const oauth = c.get("oauth")!;
  const row = db
    .prepare(
      `SELECT "id", "name", "email", "emailVerified", "image", "createdAt"
       FROM "user"
       WHERE "id" = ?
       LIMIT 1`,
    )
    .get(oauth.userId) as
    | {
        id: string;
        name: string;
        email: string;
        emailVerified: number;
        image?: string | null;
        createdAt: number | string;
      }
    | undefined;

  if (!row) {
    return c.json({ error: { code: "not_found", message: "User not found" } }, 404);
  }

  const createdAtIso =
    typeof row.createdAt === "number"
      ? new Date(row.createdAt).toISOString()
      : new Date(row.createdAt).toISOString();

  const hasEmailScope = oauth.scopes.includes("email:read");

  return c.json({
    sub: row.id,
    name: row.name,
    image: row.image ?? null,
    createdAt: createdAtIso,
    ...(hasEmailScope
      ? {
          email: row.email,
          emailVerified: Boolean(row.emailVerified),
        }
      : {}),
  });
});

/**
 * GET /api/v1/oauth/watchlist
 * Requires `watchlist:read`.
 * Joins `movies` and `tv_shows`, paginates deterministically on `(added_at DESC, id DESC)`,
 * and applies an explicit allowlist serializer excluding `notes`, `review_text`, `source`.
 */
oauthApiRouter.get("/watchlist", requireOAuthScope("watchlist:read"), (c) => {
  const oauth = c.get("oauth")!;
  const limitRaw = parseInt(c.req.query("limit") || "20", 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 100) : 20;
  const status = c.req.query("status");
  const type = c.req.query("type");
  const cursorRaw = c.req.query("cursor");
  const cursor = cursorRaw ? decodeCursor(cursorRaw) : null;

  if (cursorRaw && !cursor) {
    return c.json({ error: { code: "invalid_request", message: "Invalid cursor" } }, 400);
  }

  const conditions: string[] = ["w.user_id = ?"];
  const params: Array<string | number> = [oauth.userId];

  if (status) {
    conditions.push("w.status = ?");
    params.push(status);
  }
  if (type === "movie") {
    conditions.push("w.movie_id IS NOT NULL");
  } else if (type === "tv") {
    conditions.push("w.show_id IS NOT NULL");
  }
  if (cursor) {
    conditions.push("(w.added_at < ? OR (w.added_at = ? AND w.id < ?))");
    params.push(cursor.addedAt, cursor.addedAt, cursor.id);
  }

  const whereClause = conditions.join(" AND ");
  const sql = `
    SELECT
      w.id,
      w.movie_id,
      w.show_id,
      w.status,
      w.user_rating,
      w.liked,
      w.added_at,
      w.updated_at,
      m.title AS movie_title,
      m.uuid AS movie_uuid,
      m.release_year AS movie_release_year,
      m.tmdb_poster_path AS movie_tmdb_poster_path,
      m.local_poster_url AS movie_local_poster_url,
      m.poster_url AS movie_poster_url,
      s.title AS show_title,
      s.uuid AS show_uuid,
      s.first_air_date AS show_first_air_date,
      s.tmdb_poster_path AS show_tmdb_poster_path,
      s.poster_url AS show_poster_url
    FROM watchlist w
    LEFT JOIN movies m ON w.movie_id = m.id
    LEFT JOIN tv_shows s ON w.show_id = s.id
    WHERE ${whereClause}
    ORDER BY w.added_at DESC, w.id DESC
    LIMIT ?
  `;

  const rows = db.prepare(sql).all(...params, limit + 1) as Array<{
    id: number;
    movie_id: number | null;
    show_id: number | null;
    status: string;
    user_rating: number | null;
    liked: number | null;
    added_at: string;
    updated_at: string | null;
    movie_title: string | null;
    movie_uuid: string | null;
    movie_release_year: number | null;
    movie_tmdb_poster_path: string | null;
    movie_local_poster_url: string | null;
    movie_poster_url: string | null;
    show_title: string | null;
    show_uuid: string | null;
    show_first_air_date: string | null;
    show_tmdb_poster_path: string | null;
    show_poster_url: string | null;
  }>;

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;

  const frontendURL = (
    process.env.FRONTEND_URL?.split(",")[0]?.trim() || "http://localhost:5130"
  ).replace(/\/$/, "");

  // Explicit allowlist serializer — excludes `notes`, `review_text`, `source`
  const items = pageRows.map((row) => {
    const isMovie = row.movie_id !== null;
    const itemUuid = isMovie ? row.movie_uuid : row.show_uuid;
    const url = itemUuid
      ? `${frontendURL}/${isMovie ? "movies" : "shows"}/${itemUuid}`
      : null;
    const releaseYear = isMovie
      ? row.movie_release_year
      : row.show_first_air_date
        ? parseInt(row.show_first_air_date.substring(0, 4), 10) || null
        : null;
    const posterUrl = isMovie
      ? resolveImage(row.movie_tmdb_poster_path, row.movie_local_poster_url) ||
        row.movie_poster_url ||
        null
      : resolveImage(row.show_tmdb_poster_path, null) || row.show_poster_url || null;

    return {
      id: row.id,
      mediaType: isMovie ? ("movie" as const) : ("tv" as const),
      mediaId: isMovie ? row.movie_id! : row.show_id!,
      title: isMovie ? row.movie_title : row.show_title,
      releaseYear,
      posterUrl,
      url,
      status: row.status,
      userRating: row.user_rating,
      liked: Boolean(row.liked),
      addedAt: row.added_at,
      updatedAt: row.updated_at,
    };
  });

  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor = hasMore && lastRow ? encodeCursor(lastRow.added_at, lastRow.id) : null;

  return c.json({
    items,
    pagination: {
      nextCursor,
      hasMore,
    },
  });
});

export default oauthApiRouter;

