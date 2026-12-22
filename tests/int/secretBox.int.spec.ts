import { describe, expect, it } from 'vitest'

import { decryptSecret, encryptSecret } from '@/lib/auth/secretBox'

const SECRET = 'payload-secret-for-tests'
const PLAIN = 'refresh-token-123'

describe('secretBox', () => {
  it('round-trips the input without exposing it', async () => {
    const sealed = await encryptSecret(PLAIN, SECRET)
    expect(sealed).not.toContain(PLAIN)
    expect(await decryptSecret(sealed, SECRET)).toBe(PLAIN)
  })

  it('throws when decrypted with another secret', async () => {
    const sealed = await encryptSecret(PLAIN, SECRET)
    await expect(decryptSecret(sealed, 'another-secret')).rejects.toThrow()
  })

  it('throws on a string that is not in the sealed format', async () => {
    await expect(decryptSecret('not-a-sealed-value', SECRET)).rejects.toThrow()
  })
})
