// Per-key token bucket (key = client IP). In-memory and per process: with several instances each keeps its own
// buckets (a shared store such as Redis would be needed for a global limit; see README, PLANNED).
//
// Each key starts with `burst` tokens and gains `perSec` tokens per second up to `burst`. A request costs one
// token. Idle full buckets are dropped when the table grows past `maxKeys`, so memory stays bounded.

export function createRateLimiter({ burst, perSec, now = () => Date.now(), maxKeys = 10000 } = {}) {
  const buckets = new Map(); // key -> { tokens, at }

  function prune(t) {
    for (const [key, b] of buckets) {
      if (b.tokens + ((t - b.at) / 1000) * perSec >= burst) buckets.delete(key);
    }
    // Still too big (many active keys): drop the oldest-touched half so an attacker cannot grow memory forever.
    if (buckets.size > maxKeys) {
      const oldest = [...buckets.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, Math.ceil(buckets.size / 2));
      for (const [key] of oldest) buckets.delete(key);
    }
  }

  return {
    /** @returns {{ allowed: boolean, retryAfterSec: number, remaining: number }} */
    take(key) {
      const t = now();
      let b = buckets.get(key);
      if (!b) {
        if (buckets.size >= maxKeys) prune(t);
        b = { tokens: burst, at: t };
        buckets.set(key, b);
      }
      b.tokens = Math.min(burst, b.tokens + ((t - b.at) / 1000) * perSec);
      b.at = t;
      if (b.tokens >= 1) {
        b.tokens -= 1;
        return { allowed: true, retryAfterSec: 0, remaining: Math.floor(b.tokens) };
      }
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((1 - b.tokens) / perSec)), remaining: 0 };
    },
    get size() {
      return buckets.size;
    },
  };
}
