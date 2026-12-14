export interface RateLimitOptions {
  /** Requests allowed per key per window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /** How many distinct keys to remember before evicting the oldest. */
  maxKeys: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export const DEFAULT_RATE_LIMIT: RateLimitOptions = { limit: 60, windowMs: 60_000, maxKeys: 2_000 };

/**
 * Best-effort per-key (per-IP) limiter.
 *
 * It lives in process memory, so it is per instance: on Cloudflare Workers each
 * isolate keeps its own counters and a new isolate starts empty. That is the
 * deliberate trade for a stateless, scale-to-zero endpoint with no Durable
 * Objects: the limit blunts a single runaway client, it is not a security
 * boundary. The endpoint holds no user state and calls no model, so the worst a
 * dropped counter costs is a cold burst.
 */
export class MemoryRateLimiter {
  private readonly buckets = new Map<string, { windowStart: number; count: number }>();
  private readonly options: RateLimitOptions;

  constructor(options: Partial<RateLimitOptions> = {}) {
    this.options = { ...DEFAULT_RATE_LIMIT, ...options };
  }

  check(key: string, now: number = Date.now()): RateLimitDecision {
    const { limit, windowMs, maxKeys } = this.options;
    const existing = this.buckets.get(key);
    let bucket = existing;

    if (!bucket || now - bucket.windowStart >= windowMs) {
      bucket = { windowStart: now, count: 0 };
      this.buckets.delete(key);
      this.buckets.set(key, bucket);
      if (this.buckets.size > maxKeys) this.evictOldest();
    }

    bucket.count += 1;
    const allowed = bucket.count <= limit;
    const retryAfterSeconds = allowed
      ? 0
      : Math.max(1, Math.ceil((bucket.windowStart + windowMs - now) / 1000));

    return { allowed, remaining: Math.max(0, limit - bucket.count), retryAfterSeconds };
  }

  private evictOldest(): void {
    const overflow = this.buckets.size - this.options.maxKeys;
    let removed = 0;
    for (const key of this.buckets.keys()) {
      if (removed >= overflow) break;
      this.buckets.delete(key);
      removed += 1;
    }
  }
}

export function clientKey(request: Request): string {
  const cf = request.headers.get("cf-connecting-ip");
  if (cf) return cf;
  const real = request.headers.get("x-real-ip");
  if (real) return real;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return "unknown";
}
