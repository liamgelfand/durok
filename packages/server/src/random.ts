import type { Rng } from '@durok/engine';

/** Room code alphabet: upper-case letters without the easily confused I and O. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 5;

/** Uniform random integers in [0, n) from the platform CSPRNG (rejection sampling, no modulo bias). */
function secureInts(count: number, n: number): number[] {
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  const out: number[] = [];
  while (out.length < count) {
    for (const value of crypto.getRandomValues(new Uint32Array(count))) {
      if (value < limit && out.length < count) out.push(value % n);
    }
  }
  return out;
}

export function generateRoomCode(): string {
  return secureInts(ROOM_CODE_LENGTH, ROOM_CODE_ALPHABET.length)
    .map((i) => ROOM_CODE_ALPHABET[i])
    .join('');
}

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Public player id, visible to everyone in the room. */
export const randomPlayerId = (): string => randomHex(6);

/** Secret reconnect token, only ever sent to its owner. */
export const randomToken = (): string => randomHex(24);

/** An `Rng` backed by the platform CSPRNG, for shuffling. Never seeded from client input. */
export function cryptoRng(): Rng {
  return () => (crypto.getRandomValues(new Uint32Array(1))[0] as number) / 0x1_0000_0000;
}
