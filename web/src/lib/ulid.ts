const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/** Client-made ids make creates safe to retry. */
export function ulid(now: number = Date.now()): string {
  let out = ''
  let t = now
  for (let i = 0; i < 10; i++) {
    out = ALPHABET[t % 32] + out
    t = Math.floor(t / 32)
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  for (const b of bytes) out += ALPHABET[b % 32]
  return out
}
