// src/entrypoints/cloudflare.ts
// Cloudflare Workers entrypoint for Blueberry API.
// NOTE: Requires swapping the synchronous better-sqlite3 client in src/db/client.ts
// to an async edge driver (Turso/LibSQL or Cloudflare D1) before deploying.
import { app } from "../app";

app.notFound((c) => {
  return c.json(
    {
      success: false,
      error: "Route not found",
      path: c.req.path,
    },
    404,
  );
});

export default {
  fetch: app.fetch,
  async scheduled(_event: unknown, _env: unknown, _ctx: unknown) {
    // Hook for daily maintenance (e.g., pruning stale media_events > 30 days)
    // once the async D1/LibSQL driver is wired.
  },
};

