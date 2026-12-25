/**
 * Schema-diff guard for Better Auth JWT + OAuth 2.0 Provider tables.
 *
 * Imports the real `auth.options` from `src/auth.ts` and compares the schema
 * expected by `getMigrations(auth.options)` against the actual tables, columns,
 * unique constraints, and foreign keys (including ON DELETE CASCADE on `user`)
 * present in a SQLite database bootstrapped by `src/db.ts`.
 *
 * Usage (from `backend/`):
 *   npx tsx scripts/verify-oauth-schema.ts [path/to/app.db]
 */
import Database from "better-sqlite3";
import path from "path";
import { getMigrations } from "better-auth/db/migration";
import { auth } from "../src/auth";

const targetDbPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(process.cwd(), "data", "app.db");

const PLUGIN_TABLES = [
  "jwks",
  "oauthClient",
  "oauthResource",
  "oauthClientResource",
  "oauthRefreshToken",
  "oauthAccessToken",
  "oauthConsent",
  "oauthClientAssertion",
];

// Tables whose `userId` foreign key MUST cascade on user deletion
const USER_CASCADE_TABLES = [
  "oauthClient",
  "oauthRefreshToken",
  "oauthAccessToken",
  "oauthConsent",
];

async function main() {
const memDb = new Database(":memory:");
const { toBeCreated } = await getMigrations({ ...auth.options, database: memDb });
const expected = new Map<string, Set<string>>();
const expectedUnique = new Map<string, Set<string>>();
const expectedFks = new Map<string, Array<{ from: string; table: string; to: string }>>();

for (const entry of toBeCreated) {
  if (!PLUGIN_TABLES.includes(entry.table)) continue;
  expected.set(entry.table, new Set(["id", ...Object.keys(entry.fields)]));
  const uniq = new Set<string>();
  const fks: Array<{ from: string; table: string; to: string }> = [];
  for (const [col, def] of Object.entries(entry.fields) as Array<[string, any]>) {
    if (def.unique) uniq.add(col);
    if (def.references) {
      fks.push({ from: col, table: def.references.model, to: def.references.field });
    }
  }
  expectedUnique.set(entry.table, uniq);
  expectedFks.set(entry.table, fks);
}

const targetDb = new Database(targetDbPath, { readonly: true });
const actualTables = new Set(
  (targetDb.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>).map(
    (r) => r.name,
  ),
);

let driftFound = false;

for (const [table, expectedCols] of expected.entries()) {
  if (!actualTables.has(table)) {
    console.error(`[DRIFT] Missing table in ${targetDbPath}: ${table}`);
    driftFound = true;
    continue;
  }

  const actualCols = new Set(
    (targetDb.pragma(`table_info("${table}")`) as Array<{ name: string }>).map((c) => c.name),
  );
  for (const col of expectedCols) {
    if (!actualCols.has(col)) {
      console.error(`[DRIFT] Missing column ${table}.${col}`);
      driftFound = true;
    }
  }
  for (const col of actualCols) {
    if (!expectedCols.has(col)) {
      console.error(`[DRIFT] Unexpected extra column ${table}.${col}`);
      driftFound = true;
    }
  }

  const uniqueCols = new Set<string>();
  for (const idx of targetDb.pragma(`index_list("${table}")`) as Array<{ name: string; unique: number }>) {
    if (idx.unique) {
      const idxInfo = targetDb.pragma(`index_info("${idx.name}")`) as Array<{ name: string }>;
      if (idxInfo.length === 1) uniqueCols.add(idxInfo[0].name);
    }
  }
  for (const col of expectedUnique.get(table) ?? []) {
    if (!uniqueCols.has(col)) {
      console.error(`[DRIFT] Missing UNIQUE constraint on ${table}.${col}`);
      driftFound = true;
    }
  }

  const actualFks = targetDb.pragma(`foreign_key_list("${table}")`) as Array<{
    from: string;
    table: string;
    to: string;
    on_delete: string;
  }>;
  for (const fk of expectedFks.get(table) ?? []) {
    const match = actualFks.find(
      (a) => a.from === fk.from && a.table === fk.table && a.to === fk.to,
    );
    if (!match) {
      console.error(`[DRIFT] Missing FK ${table}.${fk.from} -> ${fk.table}.${fk.to}`);
      driftFound = true;
    }
  }

  if (USER_CASCADE_TABLES.includes(table)) {
    const userFk = actualFks.find((a) => a.from === "userId" && a.table === "user");
    if (!userFk || userFk.on_delete !== "CASCADE") {
      console.error(`[DRIFT] ${table}.userId FK must have ON DELETE CASCADE`);
      driftFound = true;
    }
  }
}

targetDb.close();
memDb.close();

if (expected.size !== PLUGIN_TABLES.length) {
  console.error(`[DRIFT] Expected ${PLUGIN_TABLES.length} plugin tables, got ${expected.size}`);
  process.exit(1);
}

if (driftFound) {
  console.error("OAuth schema drift detected against real src/auth.ts options.");
  process.exit(1);
}

console.log(
  `OK: All ${expected.size} Better Auth OAuth/JWT tables match real src/auth.ts options in ${targetDbPath}`,
);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
