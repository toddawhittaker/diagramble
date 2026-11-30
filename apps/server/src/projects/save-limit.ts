// A per-account limit on the save and editing routes (SPEC.md section 3.9), kept in
// this process like the sign-in counts. A token bucket: an account may send a burst at
// once and then a steady rate, so a class replaying an offline queue after the network
// comes back is never refused, while one account cannot flood the database.

/** The most requests an account may send at once. */
export const SAVE_BURST = 60;

/** How many requests an account may send each second after a burst. */
export const SAVE_PER_SECOND = 20;

/** The most accounts held at once, so memory stays bounded. */
export const MAX_ACCOUNTS = 100_000;

export type SaveCheck = { allowed: true } | { allowed: false; retryAfterSeconds: number };

export interface SaveLimiter {
  /** Count one request for the account, or refuse it when its allowance is spent. */
  take(accountId: string): SaveCheck;
}

interface Bucket {
  tokens: number;
  at: number;
}

export function createSaveLimiter({ now, maxAccounts = MAX_ACCOUNTS }: { now: () => number; maxAccounts?: number }): SaveLimiter {
  const buckets = new Map<string, Bucket>();

  function refilled(bucket: Bucket, at: number): number {
    return Math.min(SAVE_BURST, bucket.tokens + ((at - bucket.at) / 1000) * SAVE_PER_SECOND);
  }

  /** A full bucket is the same as none, so a full map first drops those. */
  function makeRoom(at: number): void {
    if (buckets.size < maxAccounts) return;
    for (const [key, bucket] of buckets) if (refilled(bucket, at) >= SAVE_BURST) buckets.delete(key);
  }

  return {
    take(accountId) {
      const at = now();
      const held = buckets.get(accountId);
      const tokens = held === undefined ? SAVE_BURST : refilled(held, at);
      if (tokens < 1) {
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((1 - tokens) / SAVE_PER_SECOND)) };
      }
      if (held === undefined) makeRoom(at);
      // When every held account is busy, a new one is let through without being held.
      if (held !== undefined || buckets.size < maxAccounts) buckets.set(accountId, { tokens: tokens - 1, at });
      return { allowed: true };
    },
  };
}
