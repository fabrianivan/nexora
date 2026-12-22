const windows = new Map<string, { count: number; resetAt: number }>();

/** Upper bound on tracked callers. Past it, the oldest windows are dropped. */
const MAX_KEYS = 5_000;
let nextSweepAt = 0;

function sweep(now: number): void {
  for (const [key, entry] of windows) if (entry.resetAt <= now) windows.delete(key);
  // A Map iterates in insertion order, so this sheds the oldest windows first.
  for (const key of windows.keys()) {
    if (windows.size <= MAX_KEYS) break;
    windows.delete(key);
  }
}

export function rateLimit(key: string, limit = 10, windowMs = 60_000): boolean {
  const now = Date.now();
  // Expired windows used to stay forever, one per distinct caller.
  if (now >= nextSweepAt || windows.size > MAX_KEYS) {
    sweep(now);
    nextSweepAt = now + windowMs;
  }
  const current = windows.get(key);
  if (!current || current.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}

/**
 * The caller's address, for rate-limit keys. Proxies append to X-Forwarded-For,
 * so the right-most hop is the one the platform in front of us added (Vercel
 * sends a single value; Cloud Run appends the real client). The left-most hop
 * is whatever the caller typed: keying on it lets anyone mint a fresh bucket
 * per request.
 */
export function clientAddress(headers: Headers): string {
  const hops = (headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((hop) => hop.trim())
    .filter(Boolean);
  return hops[hops.length - 1] ?? 'local';
}

/** Test hook: forget every window. */
export function resetRateLimits(): void {
  windows.clear();
  nextSweepAt = 0;
}
