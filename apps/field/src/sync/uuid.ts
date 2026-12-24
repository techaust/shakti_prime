import * as Crypto from 'expo-crypto';

/**
 * A UUIDv7 made on the phone (ADR 0006, ADR 0012): the time in milliseconds, then random bits from
 * the phone's secure source, so a record or command made offline keeps one id however often it is
 * sent, and ids sort by when they were made.
 */
export function uuidv7(
  now: number = Date.now(),
  random: (count: number) => Uint8Array = (count) => Crypto.getRandomBytes(count),
): string {
  const bytes = random(16);
  let time = Math.floor(now);
  for (let i = 5; i >= 0; i -= 1) {
    bytes[i] = time % 256;
    time = Math.floor(time / 256);
  }
  bytes[6] = 0x70 | ((bytes[6] ?? 0) & 0x0f);
  bytes[8] = 0x80 | ((bytes[8] ?? 0) & 0x3f);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** When an id of `uuidv7` was made, in milliseconds. */
export const madeAt = (id: string): number => parseInt(id.replace('-', '').slice(0, 12), 16);
