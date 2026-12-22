// src/db.ts
import { createDatabaseAdapter, type DrizzleDb } from "./db/client";
import type { Database as BetterSqliteDatabase } from "better-sqlite3";
import * as schema from "./db/schema";

const { sqlite: db, orm } = createDatabaseAdapter();

// Helper: safely add a column if it doesn't already exist (SQLite has no IF NOT EXISTS for ALTER)
function addColumnIfMissing(table: string, column: string, definition: string) {
  const cols = db.pragma(`table_info(${table})`) as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

// ── Core tables ─────────────────────────────────────────────────────────────
db.exec(`
  -- ── Better Auth ───────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" integer not null, "image" text, "createdAt" date not null, "updatedAt" date not null, "role" text, "banned" integer, "banReason" text, "banExpires" date);
  CREATE TABLE IF NOT EXISTS "session" ("id" text not null primary key, "expiresAt" date not null, "token" text not null unique, "createdAt" date not null, "updatedAt" date not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade, "impersonatedBy" text);
  CREATE TABLE IF NOT EXISTS "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" date, "refreshTokenExpiresAt" date, "scope" text, "password" text, "createdAt" date not null, "updatedAt" date not null);
  CREATE TABLE IF NOT EXISTS "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" date not null, "createdAt" date not null, "updatedAt" date not null);

  -- ── Better Auth JWT + OAuth 2.0 Provider (pinned @better-auth/oauth-provider@1.7.31) ──
  CREATE TABLE IF NOT EXISTS "jwks" (
    "id" text not null primary key,
    "publicKey" text not null,
    "privateKey" text not null,
    "createdAt" integer not null,
    "expiresAt" integer,
    "alg" text,
    "crv" text
  );
  CREATE TABLE IF NOT EXISTS "oauthClient" (
    "id" text not null primary key,
    "clientId" text not null unique,
    "clientSecret" text,
    "clientDiscoveryId" text,
    "disabled" integer,
    "skipConsent" integer,
    "enableEndSession" integer,
    "subjectType" text,
    "scopes" text,
    "clientCredentialsScopes" text,
    "userId" text references "user" ("id") on delete cascade,
    "createdAt" integer,
    "updatedAt" integer,
    "name" text,
    "uri" text,
    "icon" text,
    "contacts" text,
    "tos" text,
    "policy" text,
    "softwareId" text,
    "softwareVersion" text,
    "softwareStatement" text,
    "redirectUris" text not null,
    "postLogoutRedirectUris" text,
    "backchannelLogoutUri" text,
    "backchannelLogoutSessionRequired" integer,
    "tokenEndpointAuthMethod" text,
    "applicationType" text,
    "jwks" text,
    "jwksUri" text,
    "grantTypes" text,
    "responseTypes" text,
    "requirePKCE" integer,
    "dpopBoundAccessTokens" integer,
    "referenceId" text,
    "metadata" text
  );
  CREATE TABLE IF NOT EXISTS "oauthResource" (
    "id" text not null primary key,
    "identifier" text not null unique,
    "name" text not null,
    "accessTokenTtl" integer,
    "refreshTokenTtl" integer,
    "signingAlgorithm" text,
    "signingKeyId" text,
    "allowedScopes" text,
    "customClaims" text,
    "dpopBoundAccessTokensRequired" integer,
    "disabled" integer,
    "createdAt" integer,
    "updatedAt" integer,
    "policyVersion" integer,
    "metadata" text
  );
  CREATE TABLE IF NOT EXISTS "oauthClientResource" (
    "id" text not null primary key,
    "clientId" text not null references "oauthClient" ("clientId") on delete cascade,
    "resourceId" text not null references "oauthResource" ("identifier") on delete cascade,
    "metadata" text,
    "createdAt" integer
  );
  CREATE TABLE IF NOT EXISTS "oauthRefreshToken" (
    "id" text not null primary key,
    "token" text not null unique,
    "clientId" text not null references "oauthClient" ("clientId") on delete cascade,
    "sessionId" text references "session" ("id") on delete set null,
    "userId" text not null references "user" ("id") on delete cascade,
    "referenceId" text,
    "authorizationCodeId" text,
    "resources" text,
    "requestedUserInfoClaims" text,
    "expiresAt" integer,
    "createdAt" integer,
    "revoked" integer,
    "rotatedAt" integer,
    "rotationReplayResponse" text,
    "rotationReplayExpiresAt" integer,
    "authTime" integer,
    "confirmation" text,
    "scopes" text not null
  );
  CREATE TABLE IF NOT EXISTS "oauthAccessToken" (
    "id" text not null primary key,
    "token" text unique,
    "clientId" text not null references "oauthClient" ("clientId") on delete cascade,
    "sessionId" text references "session" ("id") on delete set null,
    "userId" text references "user" ("id") on delete cascade,
    "referenceId" text,
    "authorizationCodeId" text,
    "resources" text,
    "requestedUserInfoClaims" text,
    "refreshId" text references "oauthRefreshToken" ("id") on delete cascade,
    "expiresAt" integer,
    "createdAt" integer,
    "revoked" integer,
    "confirmation" text,
    "scopes" text not null
  );
  CREATE TABLE IF NOT EXISTS "oauthConsent" (
    "id" text not null primary key,
    "clientId" text not null references "oauthClient" ("clientId") on delete cascade,
    "userId" text references "user" ("id") on delete cascade,
    "referenceId" text,
    "resources" text,
    "requestedUserInfoClaims" text,
    "scopes" text not null,
    "createdAt" integer,
    "updatedAt" integer
  );
  CREATE TABLE IF NOT EXISTS "oauthClientAssertion" (
    "id" text not null primary key,
    "expiresAt" integer not null
  );

  CREATE TABLE IF NOT EXISTS movies (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid         TEXT UNIQUE,
    title        TEXT    NOT NULL,
    description  TEXT    DEFAULT '',
    release_year INTEGER,
    director     TEXT,
    poster_url   TEXT,
    runtime      INTEGER,
    created_at   TEXT    DEFAULT (datetime('now')),
    updated_at   TEXT    DEFAULT (datetime('now'))
  );


  CREATE TABLE IF NOT EXISTS languages (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL UNIQUE,
    code          TEXT NOT NULL UNIQUE,
    native_script TEXT
  );


  CREATE TABLE IF NOT EXISTS movie_languages (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    movie_id    INTEGER NOT NULL REFERENCES movies(id)    ON DELETE CASCADE,
    language_id INTEGER NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    UNIQUE(movie_id, language_id)
  );


  CREATE TABLE IF NOT EXISTS watchlist (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    TEXT    NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    movie_id   INTEGER REFERENCES movies(id) ON DELETE CASCADE,
    show_id    INTEGER REFERENCES tv_shows(id) ON DELETE CASCADE,
    status     TEXT    NOT NULL CHECK(status IN ('want_to_watch','watching','watched')),
    added_at   TEXT    DEFAULT (datetime('now')),
    watched_at TEXT,
    notes      TEXT,
    updated_at TEXT,
    user_rating INTEGER CHECK(user_rating IS NULL OR (user_rating >= 1 AND user_rating <= 10)),
    liked      INTEGER DEFAULT 0,
    review_text TEXT,
    watch_count INTEGER DEFAULT 0,
    last_watched_at TEXT,
    source     TEXT,
    CHECK (movie_id IS NOT NULL OR show_id IS NOT NULL),
    UNIQUE(user_id, movie_id),
    UNIQUE(user_id, show_id)
  );


  -- ── Genres ────────────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS genres (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL UNIQUE,
    slug        TEXT NOT NULL UNIQUE,
    description TEXT,
    created_at  TEXT DEFAULT (datetime('now'))
  );


  CREATE TABLE IF NOT EXISTS movie_genres (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    movie_id INTEGER NOT NULL REFERENCES movies(id)  ON DELETE CASCADE,
    genre_id INTEGER NOT NULL REFERENCES genres(id)  ON DELETE CASCADE,
    UNIQUE(movie_id, genre_id)
  );


  -- ── People (cast & crew) ──────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS people (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid          TEXT UNIQUE,
    name          TEXT NOT NULL,
    also_known_as TEXT,
    bio           TEXT,
    birth_date    TEXT,
    birth_place   TEXT,
    profile_url   TEXT,
    tmdb_id       INTEGER UNIQUE,
    imdb_id       TEXT UNIQUE,
    created_at    TEXT DEFAULT (datetime('now'))
  );


  CREATE TABLE IF NOT EXISTS movie_cast (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    movie_id      INTEGER NOT NULL REFERENCES movies(id)  ON DELETE CASCADE,
    person_id     INTEGER NOT NULL REFERENCES people(id)  ON DELETE CASCADE,
    role          TEXT NOT NULL DEFAULT 'actor'
                  CHECK(role IN ('actor','director','writer','producer',
                                 'cinematographer','composer','editor')),
    character     TEXT,
    display_order INTEGER NOT NULL DEFAULT 0,
    UNIQUE(movie_id, person_id, role)
  );


  -- ── Companies ─────────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS companies (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL UNIQUE,
    type       TEXT NOT NULL DEFAULT 'production'
               CHECK(type IN ('production','distribution','streaming')),
    logo_url   TEXT,
    country    TEXT,
    tmdb_id    INTEGER UNIQUE,
    created_at TEXT DEFAULT (datetime('now'))
  );


  CREATE TABLE IF NOT EXISTS movie_companies (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    movie_id   INTEGER NOT NULL REFERENCES movies(id)    ON DELETE CASCADE,
    company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    role       TEXT NOT NULL DEFAULT 'production'
               CHECK(role IN ('production','distribution','streaming')),
    UNIQUE(movie_id, company_id, role)
  );


  -- ── Collections ───────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS collections (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
    name        TEXT NOT NULL,
    slug        TEXT NOT NULL,
    description TEXT,
    poster_url  TEXT,
    privacy     TEXT NOT NULL DEFAULT 'private' CHECK(privacy IN ('private', 'public', 'unlisted')),
    created_at  TEXT DEFAULT (datetime('now')),
    UNIQUE(user_id, slug)
  );


  CREATE TABLE IF NOT EXISTS collection_items (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    movie_id      INTEGER REFERENCES movies(id) ON DELETE CASCADE,
    show_id       INTEGER REFERENCES tv_shows(id) ON DELETE CASCADE,
    display_order INTEGER NOT NULL DEFAULT 0,
    CHECK (movie_id IS NOT NULL OR show_id IS NOT NULL),
    UNIQUE(collection_id, movie_id),
    UNIQUE(collection_id, show_id)
  );

  -- ── TV Shows ─────────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS tv_shows (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid             TEXT UNIQUE,
    title            TEXT NOT NULL,
    description      TEXT DEFAULT '',
    status           TEXT DEFAULT 'returning_series'
                     CHECK(status IN ('returning_series','planned','in_production','ended','canceled','pilot')),
    first_air_date   TEXT,
    last_air_date    TEXT,
    poster_url       TEXT,
    backdrop_url     TEXT,
    tmdb_id          INTEGER UNIQUE,
    imdb_id          TEXT UNIQUE,
    letterboxd_id    TEXT UNIQUE,
    network          TEXT,
    created_at       TEXT DEFAULT (datetime('now')),
    updated_at       TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS tv_seasons (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid             TEXT UNIQUE,
    show_id          INTEGER NOT NULL REFERENCES tv_shows(id) ON DELETE CASCADE,
    season_number    INTEGER NOT NULL,
    title            TEXT NOT NULL,
    overview         TEXT,
    poster_url       TEXT,
    episode_count    INTEGER DEFAULT 0,
    air_date         TEXT,
    tmdb_id          INTEGER UNIQUE,
    UNIQUE(show_id, season_number)
  );

  CREATE TABLE IF NOT EXISTS tv_episodes (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid             TEXT UNIQUE,
    season_id        INTEGER NOT NULL REFERENCES tv_seasons(id) ON DELETE CASCADE,
    show_id          INTEGER NOT NULL REFERENCES tv_shows(id) ON DELETE CASCADE,
    episode_number   INTEGER NOT NULL,
    title            TEXT NOT NULL,
    overview         TEXT,
    air_date         TEXT,
    runtime          INTEGER,
    still_url        TEXT,
    tmdb_id          INTEGER UNIQUE,
    imdb_id          TEXT UNIQUE,
    UNIQUE(season_id, episode_number)
  );

  CREATE TABLE IF NOT EXISTS tv_genres (
    show_id   INTEGER NOT NULL REFERENCES tv_shows(id) ON DELETE CASCADE,
    genre_id  INTEGER NOT NULL REFERENCES genres(id)   ON DELETE CASCADE,
    PRIMARY KEY (show_id, genre_id)
  );

  CREATE TABLE IF NOT EXISTS tv_languages (
    show_id     INTEGER NOT NULL REFERENCES tv_shows(id)    ON DELETE CASCADE,
    language_id INTEGER NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    PRIMARY KEY (show_id, language_id)
  );

  CREATE TABLE IF NOT EXISTS tv_cast (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    show_id       INTEGER NOT NULL REFERENCES tv_shows(id) ON DELETE CASCADE,
    person_id     INTEGER NOT NULL REFERENCES people(id)   ON DELETE CASCADE,
    role          TEXT NOT NULL DEFAULT 'actor'
                  CHECK(role IN ('actor','director','writer','producer',
                                 'cinematographer','composer','editor','creator')),
    character     TEXT,
    display_order INTEGER NOT NULL DEFAULT 0,
    UNIQUE(show_id, person_id, role)
  );

  CREATE TABLE IF NOT EXISTS tv_companies (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    show_id    INTEGER NOT NULL REFERENCES tv_shows(id)    ON DELETE CASCADE,
    company_id INTEGER NOT NULL REFERENCES companies(id)   ON DELETE CASCADE,
    role       TEXT NOT NULL DEFAULT 'production'
               CHECK(role IN ('production','distribution','streaming')),
    UNIQUE(show_id, company_id, role)
  );

  CREATE TABLE IF NOT EXISTS user_watched_episodes (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id          TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
    show_id          INTEGER NOT NULL REFERENCES tv_shows(id) ON DELETE CASCADE,
    season_id        INTEGER REFERENCES tv_seasons(id) ON DELETE CASCADE,
    episode_id       INTEGER NOT NULL REFERENCES tv_episodes(id) ON DELETE CASCADE,
    season_number    INTEGER NOT NULL,
    episode_number   INTEGER NOT NULL,
    watched_at       TEXT DEFAULT (datetime('now')),
    UNIQUE(user_id, episode_id)
  );


  -- ── Indexes ───────────────────────────────────────────────────────────────
  CREATE INDEX IF NOT EXISTS idx_user_watched_show            ON user_watched_episodes(user_id, show_id);
  CREATE INDEX IF NOT EXISTS idx_movie_languages_movie        ON movie_languages(movie_id);
  CREATE INDEX IF NOT EXISTS idx_movie_languages_language     ON movie_languages(language_id);
  CREATE INDEX IF NOT EXISTS idx_watchlist_movie              ON watchlist(movie_id);
  CREATE INDEX IF NOT EXISTS idx_watchlist_show               ON watchlist(show_id);
  CREATE INDEX IF NOT EXISTS idx_watchlist_status             ON watchlist(status);
  CREATE INDEX IF NOT EXISTS idx_movie_genres_movie           ON movie_genres(movie_id);
  CREATE INDEX IF NOT EXISTS idx_movie_genres_genre           ON movie_genres(genre_id);
  CREATE INDEX IF NOT EXISTS idx_movie_cast_movie             ON movie_cast(movie_id);
  CREATE INDEX IF NOT EXISTS idx_movie_cast_person            ON movie_cast(person_id);
  CREATE INDEX IF NOT EXISTS idx_movie_companies_movie        ON movie_companies(movie_id);
  CREATE INDEX IF NOT EXISTS idx_tv_genres_show               ON tv_genres(show_id);
  CREATE INDEX IF NOT EXISTS idx_tv_genres_genre              ON tv_genres(genre_id);
  CREATE INDEX IF NOT EXISTS idx_tv_languages_show            ON tv_languages(show_id);
  CREATE INDEX IF NOT EXISTS idx_tv_languages_language        ON tv_languages(language_id);
  CREATE INDEX IF NOT EXISTS idx_tv_cast_show                 ON tv_cast(show_id);
  CREATE INDEX IF NOT EXISTS idx_tv_cast_person               ON tv_cast(person_id);
  CREATE INDEX IF NOT EXISTS idx_tv_companies_show            ON tv_companies(show_id);
  CREATE INDEX IF NOT EXISTS idx_collection_items_collection ON collection_items(collection_id);
  CREATE INDEX IF NOT EXISTS idx_collection_items_movie      ON collection_items(movie_id);
  CREATE INDEX IF NOT EXISTS idx_collection_items_show       ON collection_items(show_id);

  CREATE TABLE IF NOT EXISTS media_events (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    media_type TEXT NOT NULL,
    media_id   INTEGER NOT NULL,
    user_id    TEXT REFERENCES user(id) ON DELETE CASCADE,
    device_id  TEXT,
    event_type TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_media_events_lookup ON media_events(media_type, media_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_media_events_created ON media_events(created_at);
  CREATE INDEX IF NOT EXISTS idx_media_events_device ON media_events(device_id);

  CREATE INDEX IF NOT EXISTS "session_userId_idx" on "session" ("userId");
  CREATE INDEX IF NOT EXISTS "account_userId_idx" on "account" ("userId");
  CREATE INDEX IF NOT EXISTS "verification_identifier_idx" on "verification" ("identifier");



  -- ── Default seed data ─────────────────────────────────────────────────────
  INSERT OR IGNORE INTO languages (name, code, native_script) VALUES
    ('English',    'en', 'English'),
    ('Hindi',      'hi', 'हिन्दी'),
    ('Spanish',    'es', 'Español'),
    ('French',     'fr', 'Français'),
    ('German',     'de', 'Deutsch'),
    ('Japanese',   'ja', '日本語'),
    ('Korean',     'ko', '한국어'),
    ('Mandarin',   'zh', '中文'),
    ('Tamil',      'ta', 'தமிழ்'),
    ('Telugu',     'te', 'తెలుగు'),
    ('Arabic',     'ar', 'العربية'),
    ('Portuguese', 'pt', 'Português'),
    ('Russian',    'ru', 'Русский'),
    ('Italian',    'it', 'Italiano'),
    ('Turkish',    'tr', 'Türkçe'),
    ('Bengali',    'bn', 'বাংলা'),
    ('Polish',     'pl', 'Polski'),
    ('Dutch',      'nl', 'Nederlands'),
    ('Swedish',    'sv', 'Svenska'),
    ('Indonesian', 'id', 'Bahasa Indonesia'),
    ('Vietnamese', 'vi', 'Tiếng Việt'),
    ('Thai',       'th', 'ไทย'),
    ('Greek',      'el', 'Ελληνικά'),
    ('Hebrew',     'he', 'עברית'),
    ('Danish',     'da', 'Dansk'),
    ('Finnish',    'fi', 'Suomi'),
    ('Norwegian',  'no', 'Norsk'),
    ('Malayalam',  'ml', 'മലയാളം'),
    ('Kannada',    'kn', 'ಕನ್ನಡ'),
    ('Marathi',    'mr', 'मराठी'),
    ('Punjabi',    'pa', 'ਪੰਜਾਬੀ'),
    ('Gujarati',   'gu', 'ગુજરાતી');


  INSERT OR IGNORE INTO genres (name, slug) VALUES
    ('Action',      'action'),
    ('Adventure',   'adventure'),
    ('Animation',   'animation'),
    ('Biography',   'biography'),
    ('Comedy',      'comedy'),
    ('Crime',       'crime'),
    ('Documentary', 'documentary'),
    ('Drama',       'drama'),
    ('Family',      'family'),
    ('Fantasy',     'fantasy'),
    ('History',     'history'),
    ('Horror',      'horror'),
    ('Music',       'music'),
    ('Musical',     'musical'),
    ('Mystery',     'mystery'),
    ('News',        'news'),
    ('Reality-TV',  'reality-tv'),
    ('Romance',     'romance'),
    ('Sci-Fi',      'sci-fi'),
    ('Short',       'short'),
    ('Sport',       'sport'),
    ('Talk-Show',   'talk-show'),
    ('Thriller',    'thriller'),
    ('War',         'war'),
    ('Western',     'western');
`);

// ── Migrations: add new columns to existing tables safely ───────────────────
// Rule: indexes on migrated columns must live AFTER addColumnIfMissing,
//       never inside the db.exec() block above — CREATE TABLE is skipped for
//       existing tables but indexes would still run against the old schema.

addColumnIfMissing("movies", "tagline", "TEXT");
addColumnIfMissing("movies", "status", "TEXT DEFAULT 'released'");
addColumnIfMissing("movies", "origin_country", "TEXT");
addColumnIfMissing("movies", "original_language", "TEXT");
addColumnIfMissing("movies", "age_rating", "TEXT");
addColumnIfMissing("movies", "imdb_id", "TEXT");
addColumnIfMissing("movies", "tmdb_id", "INTEGER");
addColumnIfMissing("movies", "budget", "INTEGER");
addColumnIfMissing("movies", "box_office", "INTEGER");
addColumnIfMissing("movies", "rating_imdb", "REAL");
addColumnIfMissing("movies", "rating_rt", "INTEGER");
addColumnIfMissing("movies", "rating_metacritic", "INTEGER");
addColumnIfMissing("movies", "trailer_url", "TEXT");
addColumnIfMissing("movies", "backdrop_url", "TEXT");
addColumnIfMissing("movies", "uuid", "TEXT");
addColumnIfMissing("movies", "letterboxd_id", "TEXT");
addColumnIfMissing("movies", "wikidata_id", "TEXT");
addColumnIfMissing("movies", "rottentomatoes_id", "TEXT");
addColumnIfMissing("movies", "spoken_languages", "TEXT");
addColumnIfMissing("movies", "production_countries", "TEXT");
addColumnIfMissing("movies", "keywords", "TEXT");
addColumnIfMissing("movies", "content_advisory", "TEXT");

addColumnIfMissing("tv_shows", "tagline", "TEXT");
addColumnIfMissing("tv_shows", "origin_country", "TEXT");
addColumnIfMissing("tv_shows", "original_language", "TEXT");
addColumnIfMissing("tv_shows", "age_rating", "TEXT");
addColumnIfMissing("tv_shows", "keywords", "TEXT");
addColumnIfMissing("tv_shows", "wikidata_id", "TEXT");
addColumnIfMissing("tv_shows", "rating_imdb", "REAL");
addColumnIfMissing("tv_shows", "rating_rt", "INTEGER");
addColumnIfMissing("tv_shows", "rating_metacritic", "INTEGER");
addColumnIfMissing("tv_shows", "episode_count", "INTEGER DEFAULT 0");
addColumnIfMissing("tv_shows", "season_count", "INTEGER DEFAULT 0");
addColumnIfMissing("tv_shows", "runtime_per_episode", "INTEGER");
addColumnIfMissing("tv_shows", "budget", "INTEGER");
addColumnIfMissing("tv_shows", "box_office", "INTEGER");

addColumnIfMissing("movies", "tmdb_poster_path", "TEXT");
addColumnIfMissing("movies", "tmdb_backdrop_path", "TEXT");
addColumnIfMissing("movies", "tmdb_trailer_key", "TEXT");
addColumnIfMissing("movies", "local_poster_url", "TEXT");
addColumnIfMissing("movies", "local_backdrop_url", "TEXT");
addColumnIfMissing("movies", "image_source", "TEXT DEFAULT 'local' CHECK(image_source IN ('tmdb', 'local', 'custom'))");

addColumnIfMissing("people", "tmdb_profile_path", "TEXT");
addColumnIfMissing("people", "local_profile_url", "TEXT");

addColumnIfMissing("companies", "tmdb_logo_path", "TEXT");

addColumnIfMissing("tv_shows", "tmdb_poster_path", "TEXT");
addColumnIfMissing("tv_shows", "tmdb_backdrop_path", "TEXT");
addColumnIfMissing("tv_shows", "trailer_url", "TEXT");
addColumnIfMissing("tv_shows", "tmdb_trailer_key", "TEXT");
addColumnIfMissing("tv_shows", "image_source", "TEXT DEFAULT 'local' CHECK(image_source IN ('tmdb', 'local', 'custom'))");

addColumnIfMissing("tv_seasons", "tmdb_poster_path", "TEXT");

addColumnIfMissing("tv_episodes", "tmdb_still_path", "TEXT");

addColumnIfMissing("people", "uuid", "TEXT");

db.exec(`UPDATE movies SET uuid = lower(hex(randomblob(16))) WHERE uuid IS NULL`);
db.exec(`UPDATE people SET uuid = lower(hex(randomblob(16))) WHERE uuid IS NULL`);

addColumnIfMissing("languages", "native_script", "TEXT");

const languageScripts: Record<string, string> = {
  en: 'English', hi: 'हिन्दी', es: 'Español', fr: 'Français',
  de: 'Deutsch', ja: '日本語', ko: '한국어', zh: '中文',
  ta: 'தமிழ்', te: 'తెలుగు', ar: 'العربية', pt: 'Português',
  ru: 'Русский', it: 'Italiano', tr: 'Türkçe', bn: 'বাংলা',
  pl: 'Polski', nl: 'Nederlands', sv: 'Svenska', id: 'Bahasa Indonesia',
  vi: 'Tiếng Việt', th: 'ไทย', el: 'Ελληνικά', he: 'עברית',
  da: 'Dansk', fi: 'Suomi', no: 'Norsk', ml: 'മലയാളം',
  kn: 'ಕನ್ನಡ', mr: 'मराठी', pa: 'ਪੰਜਾਬੀ', gu: 'ગુજરાતી'
};

const updateLangStmt = db.prepare(`UPDATE languages SET native_script = ? WHERE code = ? AND (native_script IS NULL OR native_script = '')`);
db.transaction(() => {
  for (const [code, script] of Object.entries(languageScripts)) {
    updateLangStmt.run(script, code);
  }
})();

// people metadata columns
addColumnIfMissing("people", "death_date", "TEXT");
addColumnIfMissing("people", "gender", "TEXT CHECK(gender IN ('male','female','non_binary','not_specified') OR gender IS NULL)");
addColumnIfMissing("people", "known_for_department", "TEXT");
addColumnIfMissing("people", "wikidata_id", "TEXT");
addColumnIfMissing("people", "homepage", "TEXT");
addColumnIfMissing("people", "popularity", "REAL");

db.exec(`
CREATE TABLE IF NOT EXISTS person_known_for (
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  movie_id INTEGER REFERENCES movies(id) ON DELETE SET NULL,
  show_id INTEGER REFERENCES tv_shows(id) ON DELETE SET NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (person_id, movie_id, show_id)
)
`);

// Multi-tenant watchlist migration
const watchlistCols = db.prepare("PRAGMA table_info('watchlist')").all() as { name: string }[];
const hasUserId = watchlistCols.some((c) => c.name === "user_id");
const watchlistIndexes = db.prepare("PRAGMA index_list('watchlist')").all() as { name: string; unique: number }[];
const hasOldGlobalUniq = watchlistIndexes.some((idx) => {
  if (!idx.unique) return false;
  const info = db.prepare(`PRAGMA index_info('${idx.name}')`).all() as { name: string }[];
  return info.length === 1 && (info[0].name === "movie_id" || info[0].name === "show_id");
});

if (!hasUserId || hasOldGlobalUniq) {
  const firstUser = db.prepare("SELECT id FROM user LIMIT 1").get() as { id: string } | undefined;
  let defaultUserId = firstUser?.id;
  if (!defaultUserId) {
    defaultUserId = "default_user";
    db.prepare(`
      INSERT OR IGNORE INTO "user" (id, name, email, emailVerified, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
    `).run(defaultUserId, "Default User", "default@blueberry.local", 1);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS watchlist_tenant_migration (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id         TEXT    NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      movie_id        INTEGER REFERENCES movies(id) ON DELETE CASCADE,
      show_id         INTEGER REFERENCES tv_shows(id) ON DELETE CASCADE,
      status          TEXT    NOT NULL CHECK(status IN ('want_to_watch','watching','watched')),
      added_at        TEXT    DEFAULT (datetime('now')),
      watched_at      TEXT,
      notes           TEXT,
      updated_at      TEXT,
      user_rating     INTEGER CHECK(user_rating IS NULL OR (user_rating >= 1 AND user_rating <= 10)),
      liked           INTEGER DEFAULT 0,
      review_text     TEXT,
      watch_count     INTEGER DEFAULT 0,
      last_watched_at TEXT,
      source          TEXT,
      CHECK (movie_id IS NOT NULL OR show_id IS NOT NULL),
      UNIQUE(user_id, movie_id),
      UNIQUE(user_id, show_id)
    );

    INSERT OR IGNORE INTO watchlist_tenant_migration (
      id, user_id, movie_id, show_id, status, added_at, watched_at, notes,
      updated_at, user_rating, liked, review_text, watch_count, last_watched_at, source
    )
    SELECT 
      id, 
      ${hasUserId ? "COALESCE(user_id, '" + defaultUserId + "')" : "'" + defaultUserId + "'"}, 
      movie_id, show_id, status, added_at, watched_at, notes,
      updated_at, user_rating, liked, review_text, watch_count, last_watched_at, source
    FROM watchlist;

    DROP TABLE watchlist;
    ALTER TABLE watchlist_tenant_migration RENAME TO watchlist;
  `);
}

db.exec(`CREATE INDEX IF NOT EXISTS idx_watchlist_user ON watchlist(user_id)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_watchlist_movie ON watchlist(movie_id)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_watchlist_show ON watchlist(show_id)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_watchlist_status ON watchlist(status)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_watchlist_user_status ON watchlist(user_id, status)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_watchlist_updated_at ON watchlist(updated_at)`);

// better-auth missing columns
addColumnIfMissing("account", "issuer", "TEXT");
addColumnIfMissing("user", "preferences", "TEXT DEFAULT '{}'");

// Unique + post-migration indexes — all safe to re-run (IF NOT EXISTS)
db.exec(
  `CREATE UNIQUE INDEX IF NOT EXISTS uniq_movies_imdb_id      ON movies(imdb_id)`,
);
db.exec(
  `CREATE UNIQUE INDEX IF NOT EXISTS uniq_movies_tmdb_id      ON movies(tmdb_id)`,
);
db.exec(
  `CREATE UNIQUE INDEX IF NOT EXISTS uniq_movies_wikidata_id  ON movies(wikidata_id) WHERE wikidata_id IS NOT NULL`,
);
db.exec(
  `CREATE        INDEX IF NOT EXISTS idx_watchlist_updated_at  ON watchlist(updated_at)`,
);
db.exec(
  `CREATE UNIQUE INDEX IF NOT EXISTS uniq_tv_shows_wikidata_id ON tv_shows(wikidata_id) WHERE wikidata_id IS NOT NULL`,
);
db.exec(
  `CREATE UNIQUE INDEX IF NOT EXISTS uniq_people_wikidata_id ON people(wikidata_id) WHERE wikidata_id IS NOT NULL`,
);

// Sorting & list query indexes
db.exec(
  `CREATE        INDEX IF NOT EXISTS idx_movies_rating_imdb    ON movies(rating_imdb DESC)`,
);
db.exec(
  `CREATE        INDEX IF NOT EXISTS idx_movies_release_year   ON movies(release_year DESC)`,
);
db.exec(
  `CREATE        INDEX IF NOT EXISTS idx_movies_created_at     ON movies(created_at DESC)`,
);
db.exec(
  `CREATE        INDEX IF NOT EXISTS idx_tv_rating             ON tv_shows(rating_imdb DESC)`,
);
db.exec(
  `CREATE        INDEX IF NOT EXISTS idx_tv_air_date           ON tv_shows(first_air_date DESC)`,
);
db.exec(
  `CREATE        INDEX IF NOT EXISTS idx_tv_status             ON tv_shows(status)`,
);
db.exec(
  `CREATE        INDEX IF NOT EXISTS idx_tv_episode_count      ON tv_shows(episode_count DESC)`,
);

export type HybridDatabase = BetterSqliteDatabase & {
  orm: DrizzleDb;
  drizzle: DrizzleDb;
  select: DrizzleDb["select"];
  insert: DrizzleDb["insert"];
  update: DrizzleDb["update"];
  delete: DrizzleDb["delete"];
  query: DrizzleDb["query"];
};

const hybridDb = Object.assign(db, {
  orm,
  drizzle: orm,
  select: orm.select.bind(orm),
  insert: orm.insert.bind(orm),
  update: orm.update.bind(orm),
  delete: orm.delete.bind(orm),
  query: orm.query,
}) as HybridDatabase;

export function pruneStaleMediaEvents(days = 30): number {
  try {
    const result = db.prepare(`DELETE FROM media_events WHERE created_at < datetime('now', '-' || ? || ' days')`).run(days);
    return result.changes;
  } catch {
    return 0;
  }
}

// Automatic maintenance: prune media events older than 30 days on startup
try {
  const pruned = pruneStaleMediaEvents(30);
  if (pruned > 0) {
    console.log(`[db] Pruned ${pruned} stale media_events (> 30 days old)`);
  }
} catch {
  // Ignore in environments where table was just created
}

console.log("✅ Database ready (SQLite + Drizzle ORM)");

export { orm as drizzleDb, db as sqliteDb };
export * from "./db/schema";
export default hybridDb;

