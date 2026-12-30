// Each instance owns one policy. Use a monotonic clock so wall-clock changes
// cannot grant extra requests or prolong the window.
export function createSlidingWindow({ limit, windowMs, now = () => performance.now() }) {
  if (![limit, windowMs].every(n => Number.isSafeInteger(n) && n > 0))
    throw new RangeError('limit and windowMs must be positive safe integers');

  const logs = new Map();

  function sweep(cutoff) {
    // Map order follows the last admitted request. Stop at the first live key.
    for (const [key, times] of logs) {
      if (times.at(-1) > cutoff) break;
      logs.delete(key);
    }
  }

  function consume(key) {
    const time = now();
    const cutoff = time - windowMs;
    sweep(cutoff);
    const times = logs.get(key) ?? [];
    let expired = 0;
    while (expired < times.length && times[expired] <= cutoff) expired++;
    if (expired) times.splice(0, expired);

    const allowed = times.length < limit;
    if (allowed) {
      times.push(time);
      logs.delete(key);
      logs.set(key, times);
    }
    // Seconds until the oldest counted request leaves this rolling window.
    const reset = Math.ceil((windowMs - (time - times[0])) / 1000);
    return { allowed, remaining: limit - times.length, reset };
  }

  return { consume, get size() { return logs.size; } };
}

export function createRateLimiter({ key = req => req.ip, ...policy }) {
  const window = createSlidingWindow(policy);
  return function rateLimit(req, res, next) {
    const { allowed, remaining, reset } = window.consume(key(req));
    res.set({
      'RateLimit-Limit': String(policy.limit),
      'RateLimit-Remaining': String(remaining),
      'RateLimit-Reset': String(reset)
    });
    if (allowed) return next();
    res.set('Retry-After', String(reset));
    return res.status(429).json({ error: 'Too many requests', retryAfter: reset });
  };
}
