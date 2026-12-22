import type { AuthUser } from "./middleware/authMiddleware";

export interface OAuthContext {
  userId: string;
  clientId: string;
  scopes: string[];
  tokenType: "jwt" | "opaque";
}

export type AppEnv = {
  Variables: {
    user?: AuthUser;
    oauth?: OAuthContext;
  };
};
