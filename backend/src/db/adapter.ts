// src/db/adapter.ts
// Runtime-agnostic database driver selection & configuration contract.
// Allows Blueberry to run against better-sqlite3 on VPS/Docker today and swap
// to LibSQL (Turso), Cloudflare D1, or PostgreSQL on serverless/edge runtimes.

export type DatabaseDriver = "better-sqlite3" | "libsql" | "d1" | "postgres";

export interface RuntimeDbEnv {
  DATABASE_DRIVER?: string;
  DATABASE_URL?: string;
  DATABASE_PATH?: string;
  DATABASE_AUTH_TOKEN?: string;
  DB?: unknown; // Cloudflare D1 binding
}

export function resolveDatabaseDriver(env: RuntimeDbEnv = process.env): DatabaseDriver {
  const explicit = env.DATABASE_DRIVER?.trim().toLowerCase();
  if (
    explicit === "better-sqlite3" ||
    explicit === "libsql" ||
    explicit === "d1" ||
    explicit === "postgres"
  ) {
    return explicit;
  }

  if (env.DB) return "d1";
  const url = env.DATABASE_URL?.trim() || "";
  if (url.startsWith("libsql://") || url.startsWith("https://")) return "libsql";
  if (url.startsWith("postgres://") || url.startsWith("postgresql://")) return "postgres";
  return "better-sqlite3";
}

export function isEdgeCompatibleDriver(driver: DatabaseDriver): boolean {
  return driver === "libsql" || driver === "d1" || driver === "postgres";
}

export interface AsyncDbHealthResult {
  driver: DatabaseDriver;
  edgeCompatible: boolean;
  configured: boolean;
}

export function getDbAdapterStatus(env: RuntimeDbEnv = process.env): AsyncDbHealthResult {
  const driver = resolveDatabaseDriver(env);
  const configured =
    driver === "d1"
      ? Boolean(env.DB)
      : driver === "libsql" || driver === "postgres"
        ? Boolean(env.DATABASE_URL)
        : true;
  return {
    driver,
    edgeCompatible: isEdgeCompatibleDriver(driver),
    configured,
  };
}

