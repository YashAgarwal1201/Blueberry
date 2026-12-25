import { z } from "zod";

export const OAUTH_API_VERSION = "1";

export const OAuthErrorCodeSchema = z.enum([
  "invalid_token",
  "token_expired",
  "insufficient_scope",
  "account_suspended",
  "grant_revoked",
  "client_disabled",
  "invalid_request",
  "not_found",
  "server_error",
]);

export const OAuthErrorResponseSchema = z.object({
  error: z.object({
    code: OAuthErrorCodeSchema,
    message: z.string(),
  }),
});

export type OAuthErrorResponse = z.infer<typeof OAuthErrorResponseSchema>;

/**
 * Canonical `/api/v1/oauth/profile` response.
 * - `sub`, `name`, `image`, `createdAt` are returned under `profile:read`.
 * - `email` and `emailVerified` are returned ONLY when `email:read` is granted.
 */
export const OAuthProfileResponseSchema = z.object({
  sub: z.string().min(1),
  name: z.string(),
  image: z.string().nullable(),
  createdAt: z.string().datetime(),
  email: z.string().optional(),
  emailVerified: z.boolean().optional(),
});

export type OAuthProfileResponse = z.infer<typeof OAuthProfileResponseSchema>;

export const OAuthWatchlistMediaTypeSchema = z.enum(["movie", "tv"]);
export const OAuthWatchlistStatusSchema = z.enum([
  "want_to_watch",
  "watching",
  "watched",
]);

export const OAuthWatchlistItemSchema = z.object({
  id: z.number().int(),
  mediaType: OAuthWatchlistMediaTypeSchema,
  mediaId: z.number().int(),
  title: z.string().nullable(),
  releaseYear: z.number().int().nullable(),
  posterUrl: z.string().nullable(),
  url: z.string().nullable().optional(),
  status: OAuthWatchlistStatusSchema,
  userRating: z.number().nullable(),
  liked: z.boolean(),
  addedAt: z.string(),
  updatedAt: z.string().nullable(),
});

export const OAuthWatchlistResponseSchema = z.object({
  items: z.array(OAuthWatchlistItemSchema),
  pagination: z.object({
    nextCursor: z.string().nullable(),
    hasMore: z.boolean(),
  }),
});

export type OAuthWatchlistItem = z.infer<typeof OAuthWatchlistItemSchema>;
export type OAuthWatchlistResponse = z.infer<typeof OAuthWatchlistResponseSchema>;

export function buildOAuthOpenApiSpec(serverUrl = "https://localhost:8100") {
  return {
    openapi: "3.1.0",
    info: {
      title: "Blueberry OAuth Resource API",
      version: "1.0.0",
      description:
        "Versioned, read-only OAuth 2.0 resource endpoints for Blueberry. Additive-only changes within v1.",
    },
    servers: [{ url: `${serverUrl.replace(/\/$/, "")}/api/v1/oauth` }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },
      schemas: {
        OAuthErrorResponse: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: { type: "string", enum: OAuthErrorCodeSchema.options },
                message: { type: "string" },
              },
            },
          },
        },
        OAuthProfileResponse: {
          type: "object",
          required: ["sub", "name", "image", "createdAt"],
          properties: {
            sub: { type: "string" },
            name: { type: "string" },
            image: { type: ["string", "null"] },
            createdAt: { type: "string", format: "date-time" },
            email: { type: "string", format: "email", description: "Requires email:read" },
            emailVerified: { type: "boolean", description: "Requires email:read" },
          },
        },
        OAuthWatchlistResponse: {
          type: "object",
          required: ["items", "pagination"],
          properties: {
            items: {
              type: "array",
              items: {
                type: "object",
                required: [
                  "id",
                  "mediaType",
                  "mediaId",
                  "title",
                  "releaseYear",
                  "posterUrl",
                  "status",
                  "userRating",
                  "liked",
                  "addedAt",
                  "updatedAt",
                ],
                properties: {
                  id: { type: "integer" },
                  mediaType: { type: "string", enum: ["movie", "tv"] },
                  mediaId: { type: "integer" },
                  title: { type: ["string", "null"] },
                  releaseYear: { type: ["integer", "null"] },
                  posterUrl: { type: ["string", "null"] },
                  url: {
                    type: ["string", "null"],
                    description: "Canonical Blueberry frontend URL for this item",
                  },
                  status: { type: "string", enum: ["want_to_watch", "watching", "watched"] },
                  userRating: { type: ["number", "null"] },
                  liked: { type: "boolean" },
                  addedAt: { type: "string" },
                  updatedAt: { type: ["string", "null"] },
                },
              },
            },
            pagination: {
              type: "object",
              required: ["nextCursor", "hasMore"],
              properties: {
                nextCursor: { type: ["string", "null"] },
                hasMore: { type: "boolean" },
              },
            },
          },
        },
      },
    },
    security: [{ bearerAuth: [] }],
    paths: {
      "/profile": {
        get: {
          summary: "Get authorized user profile",
          responses: {
            "200": {
              description: "Canonical user profile",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/OAuthProfileResponse" },
                },
              },
            },
            "401": { description: "Invalid, expired, or revoked token" },
            "403": { description: "Insufficient scope or suspended account" },
          },
        },
      },
      "/watchlist": {
        get: {
          summary: "Get authorized user watchlist (paginated)",
          parameters: [
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100 } },
            { name: "cursor", in: "query", schema: { type: "string" } },
            { name: "status", in: "query", schema: { type: "string", enum: ["want_to_watch", "watching", "watched"] } },
            { name: "type", in: "query", schema: { type: "string", enum: ["movie", "tv"] } },
          ],
          responses: {
            "200": {
              description: "Paginated watchlist",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/OAuthWatchlistResponse" },
                },
              },
            },
            "401": { description: "Invalid, expired, or revoked token" },
            "403": { description: "Insufficient scope or suspended account" },
          },
        },
      },
    },
  };
}

