// server/utils/upstream.js
export const KAIQIU_BASE = 'https://kaiqiuwang.cc/xcx/public/index.php/api'

/** 上游 WAF 拦截非浏览器 UA（Python-urllib 实测 403），必须伪装浏览器 */
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
const UPSTREAM_TIMEOUT_MS = 15000
export const MIN_INTERVAL_MS = 500

export const MAX_UPSTREAM_QUEUE_SIZE = 50
export const UPSTREAM_QUEUE_TIMEOUT_MS = 30000

/** 串行限速器：排队上限不含在途任务，等待间隔也计入排队时间。 */
export function createRateLimiter(intervalMs = MIN_INTERVAL_MS, {
  maxQueueSize = MAX_UPSTREAM_QUEUE_SIZE,
  queueTimeoutMs = UPSTREAM_QUEUE_TIMEOUT_MS
} = {}) {
  if (!Number.isFinite(intervalMs) || intervalMs < 0 ||
      !Number.isSafeInteger(maxQueueSize) || maxQueueSize < 0 ||
      !Number.isFinite(queueTimeoutMs) || queueTimeoutMs <= 0 || queueTimeoutMs > 2147483647) {
    throw new Error('上游请求限速配置无效')
  }
  const queue = []
  let active = false
  let lastAt = null
  let intervalTimer = null

  function removeExpired(now) {
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].deadline > now) continue
      const [expired] = queue.splice(i, 1)
      clearTimeout(expired.timer)
      expired.reject(new UpstreamError('上游请求排队超时'))
    }
    if (!queue.length && intervalTimer !== null) {
      clearTimeout(intervalTimer)
      intervalTimer = null
    }
  }

  function drain() {
    if (active || queue.length === 0) return
    const now = Date.now()
    removeExpired(now)
    if (!queue.length) return
    const wait = lastAt === null ? 0 : Math.max(0, lastAt + intervalMs - now)
    if (wait > 0) {
      if (intervalTimer === null) intervalTimer = setTimeout(() => { intervalTimer = null; drain() }, wait)
      return
    }
    const entry = queue.shift()
    clearTimeout(entry.timer)
    active = true
    Promise.resolve().then(() => {
      lastAt = Date.now()
      return entry.task()
    }).then(
      (value) => { active = false; drain(); entry.resolve(value) },
      (error) => { active = false; drain(); entry.reject(error) }
    )
  }

  return function schedule(task) {
    removeExpired(Date.now())
    const canStart = !active && queue.length === 0 &&
      (lastAt === null || Date.now() >= lastAt + intervalMs)
    if (!canStart && queue.length >= maxQueueSize) {
      return Promise.reject(new UpstreamError('上游请求排队已满'))
    }
    return new Promise((resolve, reject) => {
      const entry = { task, resolve, reject, deadline: Date.now() + queueTimeoutMs, timer: null }
      entry.timer = setTimeout(() => {
        const index = queue.indexOf(entry)
        if (index === -1) return
        queue.splice(index, 1)
        reject(new UpstreamError('上游请求排队超时'))
        if (!queue.length && intervalTimer !== null) {
          clearTimeout(intervalTimer)
          intervalTimer = null
        }
      }, queueTimeoutMs)
      queue.push(entry)
      drain()
    })
  }
}

/** 模块级单例：全进程对上游串行 500ms */
export const upstreamLimiter = createRateLimiter(MIN_INTERVAL_MS)

export class UpstreamError extends Error {
  constructor(message, { status = 0, body = '', code = null } = {}) {
    super(message)
    this.name = 'UpstreamError'
    this.status = status
    this.body = body
    this.code = code
  }
}

/**
 * 请求开球网上游接口并解开信封（code===1 → data）。
 * @param {string} path 如 '/match/lists'（大小写敏感）
 * @param {{method?: 'GET'|'POST', params?: Record<string,unknown>, form?: Record<string,unknown>, headers?: Record<string,string>}} [opts]
 * @param {(fn: () => Promise<any>) => Promise<any>} [limiterFn] 测试可注入 identity
 */
export async function fetchKaiqiu(path, opts = {}, limiterFn = upstreamLimiter) {
  const url = new URL(KAIQIU_BASE + path)
  if (opts.params) {
    for (const [k, v] of Object.entries(opts.params)) url.searchParams.set(k, String(v))
  }
  /** @type {RequestInit} */
  const init = {
    method: opts.method ?? 'GET',
    redirect: 'error',
    headers: {
      'User-Agent': BROWSER_UA,
      Referer: 'https://kaiqiuwang.cc/',
      ...(opts.headers ?? {})
    }
  }
  if (init.method === 'POST' && opts.form) {
    init.headers['Content-Type'] = 'application/x-www-form-urlencoded'
    init.body = new URLSearchParams(Object.entries(opts.form).map(([k, v]) => [k, String(v)])).toString()
  }
  return limiterFn(async () => {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) })
    const text = await res.text()
    if (!res.ok) throw new UpstreamError(`上游 HTTP ${res.status}`, { status: res.status, body: text.slice(0, 200) })
    let json
    try { json = JSON.parse(text) } catch {
      throw new UpstreamError('上游返回非 JSON', { status: res.status, body: text.slice(0, 200) })
    }
    if (json.code !== 1) throw new UpstreamError(`上游业务错误：${json.msg || 'code=' + json.code}`, { status: res.status, code: json.code })
    return json.data
  })
}
