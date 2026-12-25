export class APIError extends Error {
  status: string;
  body?: unknown;
  constructor(status: string, body?: unknown) {
    super(typeof body === "object" && body !== null && "error_description" in body ? String((body as any).error_description) : status);
    this.status = status;
    this.body = body;
  }
}

export const createAuthMiddleware = <T>(fn: T): T => fn;

