// src/index.ts
// Backward-compatible default entrypoint for Node/VPS and existing test imports.
// App definition lives in src/app.ts; runtime-specific entrypoints live in src/entrypoints/.
export { app, listener, startNodeServer, default } from "./entrypoints/node";
