import { hkdfSync } from 'node:crypto'

import { compactDecrypt, CompactEncrypt } from 'jose'

const ALG = 'dir'
const ENC = 'A256GCM'

const deriveKey = (secret: string): Uint8Array =>
  new Uint8Array(hkdfSync('sha256', secret, '', 'mobici:oidc-refresh-token', 32))

export const encryptSecret = (plain: string, secret: string): Promise<string> =>
  new CompactEncrypt(new TextEncoder().encode(plain))
    .setProtectedHeader({ alg: ALG, enc: ENC })
    .encrypt(deriveKey(secret))

/** Throws when the value was altered or sealed with another secret. */
export const decryptSecret = async (sealed: string, secret: string): Promise<string> => {
  const { plaintext } = await compactDecrypt(sealed, deriveKey(secret), {
    keyManagementAlgorithms: [ALG],
    contentEncryptionAlgorithms: [ENC],
  })
  return new TextDecoder().decode(plaintext)
}
