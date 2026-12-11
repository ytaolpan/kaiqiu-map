export function createFreshScoreCache(cache, ttlMs) {
  const inflight = new Map()
  return async (key, fetcher) => {
    const cached = cache.get(key)
    if (cached !== undefined) return cached
    if (!inflight.has(key)) {
      const request = Promise.resolve().then(fetcher).then((data) => {
        if (data?.currentScore != null) cache.set(key, data, ttlMs)
        return data
      }).finally(() => inflight.delete(key))
      inflight.set(key, request)
    }
    return inflight.get(key)
  }
}

export function createPendingLimit(max) {
  let pending = 0
  return async (task) => {
    if (pending >= max) throw new Error('积分查询繁忙，请稍后重试')
    pending += 1
    try {
      return await task()
    } finally {
      pending -= 1
    }
  }
}
