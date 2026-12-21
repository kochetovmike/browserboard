/**
 * Fair dice from the platform CSPRNG (Web Crypto, also global in Node). A byte is
 * uniform on 0..255; 256 is not a multiple of 6, so bytes >= 252 are rejected and
 * redrawn instead of letting `% 6` favour the low faces.
 */
export function randomDie(
  rand: (buf: Uint8Array<ArrayBuffer>) => void = (b) => crypto.getRandomValues(b),
) {
  const buf = new Uint8Array(1);
  for (;;) {
    rand(buf);
    if (buf[0] < 252) return (buf[0] % 6) + 1;
  }
}

export const rollTwo = (): [number, number] => [randomDie(), randomDie()];
