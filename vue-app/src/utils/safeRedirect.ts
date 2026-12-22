export const API_URL =
  import.meta.env.VITE_API_URL !== undefined && import.meta.env.VITE_API_URL !== ''
    ? import.meta.env.VITE_API_URL
    : import.meta.env.DEV
      ? 'http://localhost:8100'
      : typeof window !== 'undefined'
        ? window.location.origin
        : 'http://localhost:8100'

export interface SafeRedirectTarget {
  url: string
  external: boolean
}

/**
 * Validates a post-login `?redirect=` target to prevent open redirects.
 * - Allows safe relative internal paths (e.g. `/watchlist`, `/oauth/consent?...`).
 * - Rejects protocol-relative URLs (`//`), backslash variants (`/\`), percent-encoded
 *   slashes (`/%2f`), and arbitrary external origins or wrong ports.
 * - Allows backend OAuth authorize URLs only when parsed `origin === apiUrl.origin`
 *   and `pathname === '/api/auth/oauth2/authorize'`.
 */
export function resolveSafeRedirect(raw: unknown): SafeRedirectTarget {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { url: '/', external: false }
  }
  const value = raw.trim()

  // Reject backslashes (browsers normalize `/\evil.com` to `//evil.com`)
  if (value.includes('\\')) {
    return { url: '/', external: false }
  }

  // Allow relative internal paths only (reject `//` and percent-encoded `//` at start)
  if (value.startsWith('/')) {
    if (value.startsWith('//') || /^\/%2f/i.test(value)) {
      return { url: '/', external: false }
    }
    return { url: value, external: false }
  }

  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { url: '/', external: false }
    }
    const apiOrigin = new URL(API_URL).origin
    if (
      parsed.origin === apiOrigin &&
      parsed.pathname === '/api/auth/oauth2/authorize'
    ) {
      return { url: parsed.toString(), external: true }
    }
  } catch {
    // Fall through to safe default
  }

  return { url: '/', external: false }
}

export const OAUTH_SCOPE_LABELS: Record<string, { title: string; description: string }> = {
  openid: {
    title: 'Verify your identity',
    description: 'Confirm that you are signed in to this Blueberry account.',
  },
  'profile:read': {
    title: 'Read your basic profile',
    description: 'View your display name, avatar, and account ID.',
  },
  'watchlist:read': {
    title: 'Read your watchlist',
    description: 'View your saved movies and TV shows (excludes private notes and reviews).',
  },
  'email:read': {
    title: 'Read your email address',
    description: 'View your email address and verification status.',
  },
  offline_access: {
    title: 'Stay connected',
    description: 'Keep this connection active when you are not using the app (you can revoke it anytime).',
  },
}
