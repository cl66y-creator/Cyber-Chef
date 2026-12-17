export interface RateResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

// In-memory fixed-window counters. They reset on a cold start and are not
// shared between serverless instances. For multi-instance deployments use a
// shared store (for example Upstash Redis). See README "Abuse protection".
const globalStore = globalThis as unknown as { __cyberChefRateBuckets?: Map<string, Bucket> };
const buckets: Map<string, Bucket> = (globalStore.__cyberChefRateBuckets ??= new Map());

function prune(now: number): void {
  if (buckets.size < 2000) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  // Still too large: drop the oldest entries by reset time.
  if (buckets.size > 10_000) {
    const sorted = Array.from(buckets.entries()).sort((a, b) => a[1].resetAt - b[1].resetAt);
    for (let i = 0; i < sorted.length - 5000; i++) buckets.delete(sorted[i][0]);
  }
}

function consume(key: string, limit: number, windowMs: number): RateResult {
  if (limit <= 0) return { allowed: true, limit: 0, remaining: Number.MAX_SAFE_INTEGER, retryAfterSec: 0 };
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
    prune(now);
  }
  bucket.count++;
  const remaining = Math.max(0, limit - bucket.count);
  return {
    allowed: bucket.count <= limit,
    limit,
    remaining,
    retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
}

/** Per-IP short-window rate limit for a route scope. */
export function consumeRateLimit(scope: string, ip: string, limit: number, windowMs: number): RateResult {
  return consume(`rate:${scope}:${ip}`, limit, windowMs);
}

/** Per-IP daily cap. Resets at 00:00 UTC. */
export function consumeDailyCap(ip: string, cap: number): RateResult {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const nextReset = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() + 1);
  return consume(`daily:${day}:${ip}`, cap, Math.max(1000, nextReset - now));
}

/** Counters are intentionally small; exported for tests and diagnostics. */
export function rateLimitStoreSize(): number {
  return buckets.size;
}
