// src/entrypoints/node.ts
// Node.js / VPS / Docker entrypoint for Blueberry API.
import "dotenv/config";
import { serve, getRequestListener } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import fs from "fs";
import https from "https";
import path from "path";
import { app } from "../app";
import { pruneStaleMediaEvents } from "../db";

const PORT = process.env.PORT || 8100;

// Serve static files from public/ when running on Node/VPS
app.use("/*", serveStatic({ root: "./public" }));

// 404 handler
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

const certPath = path.join(process.cwd(), "certs", "localhost.pem");
const keyPath = path.join(process.cwd(), "certs", "localhost-key.pem");
const hasCerts = fs.existsSync(certPath) && fs.existsSync(keyPath);

export const listener = getRequestListener(app.fetch);
Object.assign(listener, app);

export function startNodeServer() {
  try {
    const pruned = pruneStaleMediaEvents(30);
    if (pruned > 0) {
      console.log(`[db] Pruned ${pruned} stale media_events (> 30 days old)`);
    }
  } catch {
    // Ignore if table has not been initialized yet
  }

  if (hasCerts) {
    const options = {
      key: fs.readFileSync(keyPath),
      cert: fs.readFileSync(certPath),
    };
    https.createServer(options, listener).listen(PORT, () => {
      console.log(`Server running securely on https://localhost:${PORT}`);
      console.log(`Database: SQLite (data/app.db)`);
      console.log(`Routes: /movies, /languages, /watchlist`);
    });
  } else {
    serve({ fetch: app.fetch, port: Number(PORT) }, () => {
      console.log(`Server running on http://localhost:${PORT}`);
      console.log(`Database: SQLite (data/app.db)`);
      console.log(`Routes: /movies, /languages, /watchlist`);
    });
  }
}

if (process.env.NODE_ENV !== "test") {
  startNodeServer();
}

export { app };
export default listener;

