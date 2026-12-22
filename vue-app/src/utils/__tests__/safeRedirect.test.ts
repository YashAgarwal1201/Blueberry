import { describe, it, expect } from 'vitest'
import { resolveSafeRedirect, API_URL } from '../safeRedirect'

describe('resolveSafeRedirect', () => {
  const apiUrl = new URL(API_URL)

  it('allows relative internal paths', () => {
    expect(resolveSafeRedirect('/watchlist')).toEqual({ url: '/watchlist', external: false })
    expect(resolveSafeRedirect('/oauth/consent?client_id=abc')).toEqual({
      url: '/oauth/consent?client_id=abc',
      external: false,
    })
  })

  it('rejects protocol-relative, backslash, percent-encoded, and mixed-case scheme redirects', () => {
    expect(resolveSafeRedirect('//evil.example/phish')).toEqual({ url: '/', external: false })
    expect(resolveSafeRedirect('/\\evil.com')).toEqual({ url: '/', external: false })
    expect(resolveSafeRedirect('/%2f/evil.com')).toEqual({ url: '/', external: false })
    expect(resolveSafeRedirect('/%2Fevil.com')).toEqual({ url: '/', external: false })
    expect(resolveSafeRedirect('JavaScript:alert(1)')).toEqual({ url: '/', external: false })
    expect(resolveSafeRedirect('HtTpS://evil.example/callback')).toEqual({ url: '/', external: false })
  })

  it('rejects lookalike hosts, authorize path prefix spoofing, and wrong ports', () => {
    expect(resolveSafeRedirect('https://api.evil.com/api/auth/oauth2/authorize')).toEqual({
      url: '/',
      external: false,
    })
    expect(resolveSafeRedirect(`${apiUrl.origin}/api/auth/oauth2/authorize.evil`)).toEqual({
      url: '/',
      external: false,
    })
    expect(resolveSafeRedirect(`${apiUrl.origin}/api/auth/oauth2/authorize/extra`)).toEqual({
      url: '/',
      external: false,
    })
    const wrongPort = `${apiUrl.protocol}//${apiUrl.hostname}:9999/api/auth/oauth2/authorize?client_id=x`
    expect(resolveSafeRedirect(wrongPort)).toEqual({ url: '/', external: false })
  })

  it('allows exact same-API-origin /api/auth/oauth2/authorize URLs', () => {
    const valid = `${apiUrl.origin}/api/auth/oauth2/authorize?client_id=example-app`
    expect(resolveSafeRedirect(valid)).toEqual({ url: valid, external: true })
  })
})
