// Identifiers made in the browser (docs/SPEC.md section 3.2): 10 characters of
// lowercase letters and digits from crypto.getRandomValues, never Math.random.
const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const LENGTH = 10;
// 36 does not divide 256, so a byte of 252 or more is thrown away: a plain remainder
// would make the first four characters likelier than the rest.
const UNBIASED_BELOW = 252;

export function newId(): string {
  const bytes = new Uint8Array(LENGTH * 2);
  let id = "";
  while (id.length < LENGTH) {
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (id.length < LENGTH && byte < UNBIASED_BELOW) id += ALPHABET.charAt(byte % ALPHABET.length);
    }
  }
  return id;
}
