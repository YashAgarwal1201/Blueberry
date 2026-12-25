export interface DefaultAvatar {
  id: string
  label: string
  path: string
}

export const DEFAULT_AVATARS: DefaultAvatar[] = [
  { id: 'avatar-1', label: 'Indigo', path: '/avatars/avatar-1.svg' },
  { id: 'avatar-2', label: 'Sunset', path: '/avatars/avatar-2.svg' },
  { id: 'avatar-3', label: 'Cyan', path: '/avatars/avatar-3.svg' },
  { id: 'avatar-4', label: 'Emerald', path: '/avatars/avatar-4.svg' },
  { id: 'avatar-5', label: 'Amber', path: '/avatars/avatar-5.svg' },
  { id: 'avatar-6', label: 'Violet', path: '/avatars/avatar-6.svg' },
  { id: 'avatar-7', label: 'Ocean', path: '/avatars/avatar-7.svg' },
  { id: 'avatar-8', label: 'Rose', path: '/avatars/avatar-8.svg' },
]

/**
 * Returns a full absolute URL for a preset avatar so external OAuth clients
 * can render it directly without knowing Blueberry's frontend origin.
 */
export function toAbsoluteAvatarUrl(pathOrUrl: string): string {
  const trimmed = pathOrUrl.trim()
  if (!trimmed) return ''
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  if (!origin) return trimmed
  return `${origin}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`
}

export function isValidAvatarUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return true
  if (trimmed.startsWith('/avatars/')) return true
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

export function getRandomDefaultAvatarUrl(): string {
  const pick = DEFAULT_AVATARS[Math.floor(Math.random() * DEFAULT_AVATARS.length)]!
  return toAbsoluteAvatarUrl(pick.path)
}

