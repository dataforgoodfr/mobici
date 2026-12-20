import { afterEach, describe, expect, it, vi } from 'vitest'

import { getServerURL } from '@/lib/serverURL'

const env = (nodeEnv: string, url?: string) => {
  vi.stubEnv('NODE_ENV', nodeEnv)
  vi.stubEnv('PAYLOAD_PUBLIC_SERVER_URL', url as string)
  if (url === undefined) delete process.env.PAYLOAD_PUBLIC_SERVER_URL
}

describe('getServerURL', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('throws in production when unset', () => {
    env('production')
    expect(() => getServerURL()).toThrow(/PAYLOAD_PUBLIC_SERVER_URL/)
  })

  it.each(['not-a-url', 'ftp://example.org', '/relative'])('throws in production for %s', (url) => {
    env('production', url)
    expect(() => getServerURL()).toThrow(/absolute http\(s\) URL/)
  })

  it('strips trailing slashes', () => {
    env('production', 'https://example.org//')
    expect(getServerURL()).toBe('https://example.org')
  })

  it('falls back to localhost outside production', () => {
    env('development')
    expect(getServerURL()).toBe('http://localhost:3000')
  })

  it('still rejects a malformed value outside production', () => {
    env('development', 'not-a-url')
    expect(() => getServerURL()).toThrow(/absolute http\(s\) URL/)
  })
})
