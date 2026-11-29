/**
 * Best-effort in-memory rate limit for research runs.
 *
 * Vercel may run several instances, so this is a per-instance guard, not a
 * global quota. Requests that carry any BYOK header are not counted.
 *
 * The limit is read from `RATE_LIMIT_PER_HOUR` on every call (default 20) so
 * an operator can tune it without a code change. Values outside 1..1000 are
 * clamped rather than trusted.
 */

const WINDOW_MS = 60 * 60 * 1000;
export const DEFAULT_RATE_LIMIT_PER_HOUR = 20;
const MIN_LIMIT = 1;
const MAX_LIMIT = 1_000;

const buckets = new Map<string, number[]>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  limit: number;
}

/** Configured hourly limit, clamped to a sane range. */
export function rateLimitPerHour(): number {
  const raw = Number(process.env.RATE_LIMIT_PER_HOUR);
  if (!Number.isFinite(raw)) return DEFAULT_RATE_LIMIT_PER_HOUR;
  return Math.max(MIN_LIMIT, Math.min(MAX_LIMIT, Math.floor(raw)));
}

function prune(list: number[], now: number): number[] {
  const cutoff = now - WINDOW_MS;
  let index = 0;
  while (index < list.length && (list[index] ?? 0) <= cutoff) index += 1;
  return index > 0 ? list.slice(index) : list;
}

export function checkResearchRate(ip: string, now = Date.now()): RateLimitResult {
  const limit = rateLimitPerHour();
  const key = ip.trim().slice(0, 80) || "unknown";
  const list = prune(buckets.get(key) ?? [], now);

  if (list.length >= limit) {
    buckets.set(key, list);
    const oldest = list[0] ?? now;
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000)),
      limit,
    };
  }

  list.push(now);
  buckets.set(key, list);

  // Opportunistic cleanup so a long-lived instance does not leak keys.
  if (buckets.size > 5_000) {
    for (const [bucketKey, timestamps] of buckets) {
      if (prune(timestamps, now).length === 0) buckets.delete(bucketKey);
    }
  }

  return {
    allowed: true,
    remaining: limit - list.length,
    retryAfterSeconds: 0,
    limit,
  };
}

/**
 * Read-only view of the caller's quota. It never consumes a run, so the health
 * endpoint can report `remaining` without affecting the limit.
 */
export function peekResearchRate(ip: string, now = Date.now()): RateLimitResult {
  const limit = rateLimitPerHour();
  const key = ip.trim().slice(0, 80) || "unknown";
  const list = prune(buckets.get(key) ?? [], now);
  if (list.length >= limit) {
    const oldest = list[0] ?? now;
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000)),
      limit,
    };
  }
  return {
    allowed: true,
    remaining: limit - list.length,
    retryAfterSeconds: 0,
    limit,
  };
}

export function resetRateLimit(): void {
  buckets.clear();
}

/** Resolve the best available client IP from proxy headers. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first && first.length <= 64) return first;
  }
  const real = headers.get("x-real-ip")?.trim();
  if (real && real.length <= 64) return real;
  return "unknown";
}
