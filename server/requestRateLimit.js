function requestRateLimit({ limit, windowMs, message, key = req => req.ip, now = Date.now }) {
  const counts = new Map();
  let resetAt = 0;

  return (req, res, next) => {
    const time = now();
    if (time >= resetAt) {
      counts.clear();
      resetAt = time + windowMs;
    }

    const bucket = key(req);
    const count = counts.get(bucket) || 0;
    if (count >= limit || (count === 0 && counts.size >= 10000)) {
      res.set('Retry-After', String(Math.ceil((resetAt - time) / 1000)));
      return res.status(429).json({
        success: false,
        message,
      });
    }

    counts.set(bucket, count + 1);
    next();
  };
}

module.exports = { requestRateLimit };
