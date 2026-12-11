// server/utils/cache.js
/**
 * 进程内存缓存：TTL + SWR（过期后最多再保留一个 TTL 的旧值）+ LRU 淘汰。
 * 进程重启即失效（可接受）。
 * @param {{max?: number}} [opts]
 */
export function createCache(opts = {}) {
  const max = opts.max ?? 500
  /** @type {Map<string, {data: unknown, expiresAt: number, staleUntil: number}>} */
  const store = new Map()
  /** @type {Map<string, Promise<unknown>>} */
  const inflight = new Map()

  function touch(key, hit) {
    store.delete(key)
    store.set(key, hit)
  }

  function get(key) {
    const hit = store.get(key)
    if (!hit) return undefined
    if (Date.now() >= hit.expiresAt) return undefined
    touch(key, hit)
    return hit.data
  }

  function set(key, data, ttlMs) {
    if (!store.has(key) && store.size >= max) {
      const oldest = store.keys().next().value
      if (oldest !== undefined) store.delete(oldest)
    }
    store.delete(key) // 重置插入顺序，保证 LRU 语义
    const expiresAt = Date.now() + ttlMs
    store.set(key, { data, expiresAt, staleUntil: expiresAt + ttlMs })
  }

  async function swr(key, ttlMs, fetcher) {
    const hit = store.get(key)
    const fresh = hit && Date.now() < hit.expiresAt
    if (fresh) {
      touch(key, hit)
      return hit.data
    }

    let p = inflight.get(key)
    if (!p) {
      p = (async () => {
        const data = await fetcher()
        set(key, data, ttlMs)
        return data
      })()
      p.catch(() => {}).finally(() => inflight.delete(key))
      inflight.set(key, p)
    }
    if (hit && Date.now() < hit.staleUntil) return hit.data // 限定时间内返回旧值，后台刷新
    return p // 无旧值或超出陈旧上限：等待刷新，错误向上传播
  }

  return { get, set, swr }
}
