// src/entrypoints/vercel.ts
// Vercel Web-Standards entrypoint for Blueberry API.
// NOTE: Requires swapping the synchronous better-sqlite3 client in src/db/client.ts
// to an async driver (Turso/LibSQL or Postgres) before deploying to Vercel Edge/Serverless.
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

const handler = (request: Request) => app.fetch(request);

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
export default handler;

