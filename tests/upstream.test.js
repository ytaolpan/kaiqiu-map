// tests/upstream.test.js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRateLimiter, fetchKaiqiu, UpstreamError, KAIQIU_BASE } from '../server/utils/upstream.js'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
const identity = (fn) => fn() // 测试里跳过限速延迟

beforeEach(() => { vi.stubGlobal('fetch', vi.fn()) })
afterEach(() => { vi.unstubAllGlobals() })

function jsonResponse(payload, init = {}) {
  return new Response(JSON.stringify(payload), {
    status: 200, headers: { 'content-type': 'application/json' }, ...init
  })
}

describe('createRateLimiter', () => {
  it('串行执行且相邻间隔 >= intervalMs', async () => {
    vi.useFakeTimers()
    const limiter = createRateLimiter(500)
    const starts = []
    const p1 = limiter(async () => { starts.push(Date.now()); return 1 })
    const p2 = limiter(async () => { starts.push(Date.now()); return 2 })
    await vi.advanceTimersByTimeAsync(0)
    expect(starts.length).toBe(1)
    await vi.advanceTimersByTimeAsync(500)
    expect(starts.length).toBe(2)
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(500)
    expect(await p1).toBe(1)
    expect(await p2).toBe(2)
    vi.useRealTimers()
  })
  it('等待队列满时拒绝新任务且不执行', async () => {
    vi.useFakeTimers()
    try {
      const limiter = createRateLimiter(0, { maxQueueSize: 1, queueTimeoutMs: 1000 })
      let release
      const first = limiter(() => new Promise((resolve) => { release = resolve }))
      await vi.advanceTimersByTimeAsync(0)
      const second = limiter(async () => 'second').catch(() => {})
      const rejectedTask = vi.fn()
      const rejected = limiter(rejectedTask)
      const rejection = expect(rejected).rejects.toThrow('上游请求排队已满')
      await vi.advanceTimersByTimeAsync(1000)
      await rejection
      release('first')
      await first
      await second.catch(() => {})
      expect(rejectedTask).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('排队超时后移除任务并释放排队名额，且不会执行', async () => {
    vi.useFakeTimers()
    try {
      const limiter = createRateLimiter(0, { maxQueueSize: 1, queueTimeoutMs: 50 })
      let release
      const first = limiter(() => new Promise((resolve) => { release = resolve }))
      await vi.advanceTimersByTimeAsync(0)
      const expiredTask = vi.fn()
      const expired = limiter(expiredTask)
      const rejection = expect(expired).rejects.toThrow('上游请求排队超时')
      await vi.advanceTimersByTimeAsync(50)
      await rejection
      const next = limiter(async () => 'next')
      release('first')
      expect(await first).toBe('first')
      await vi.advanceTimersByTimeAsync(0)
      expect(await next).toBe('next')
      expect(expiredTask).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('从任务实际启动时刻计算相邻间隔', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(10000)
      const limiter = createRateLimiter(500)
      const starts = []
      const first = limiter(() => { starts.push(Date.now()) })
      vi.setSystemTime(11000)
      await first
      const second = limiter(() => { starts.push(Date.now()) })
      await vi.advanceTimersByTimeAsync(499)
      expect(starts).toEqual([11000])
      await vi.advanceTimersByTimeAsync(1)
      await second
      expect(starts).toEqual([11000, 11500])
    } finally {
      vi.useRealTimers()
    }
  })

  it('任务完成对外返回前释放在途名额', async () => {
    const limiter = createRateLimiter(0, { maxQueueSize: 0 })
    expect(await limiter(() => 'first')).toBe('first')
    expect(await limiter(() => 'second')).toBe('second')
  })

  it('入队前清除已到期但计时器尚未触发的任务', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(10000)
      const limiter = createRateLimiter(0, { maxQueueSize: 1, queueTimeoutMs: 50 })
      let release
      const first = limiter(() => new Promise((resolve) => { release = resolve }))
      await vi.advanceTimersByTimeAsync(0)
      const expiredTask = vi.fn()
      const expired = limiter(expiredTask)
      const rejection = expect(expired).rejects.toThrow('上游请求排队超时')
      vi.setSystemTime(10051)
      const next = limiter(() => 'next')
      await rejection
      release()
      await first
      expect(await next).toBe('next')
      expect(expiredTask).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('前一个失败不阻塞后一个', async () => {
    const limiter = createRateLimiter(1)
    await expect(limiter(async () => { throw new Error('x') })).rejects.toThrow('x')
    expect(await limiter(async () => 'ok')).toBe('ok')
  })
})

describe('fetchKaiqiu', () => {
  it('GET：拼 query、带浏览器 UA（WAF 要求）、返回 data', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 1, msg: '', data: { name: '杭州市' } }))
    const data = await fetchKaiqiu('/publicc/GetCurrentcity', { params: { lat: 30.2, lng: 120.2 } }, identity)
    expect(data).toEqual({ name: '杭州市' })
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe(`${KAIQIU_BASE}/publicc/GetCurrentcity?lat=30.2&lng=120.2`)
    expect(init.headers['User-Agent']).toBe(UA)
    expect(init.headers['Referer']).toBe('https://kaiqiuwang.cc/')
  })
  it('POST：form-urlencoded 编码', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 1, data: { data: [] } }))
    await fetchKaiqiu('/match/lists', { method: 'POST', form: { lat: '30.2', city: '杭州市', page: 1 } }, identity)
    const [, init] = fetch.mock.calls[0]
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded')
    expect(init.body).toBe('lat=30.2&city=' + encodeURIComponent('杭州市') + '&page=1')
  })
  it('登录与认证请求不自动跟随重定向', async () => {
    fetch.mockImplementation(async () => jsonResponse({ code: 1, data: {} }))
    await fetchKaiqiu('/user/login', { method: 'POST', form: { account: 'a', password: 'p' } }, identity)
    await fetchKaiqiu('/User/getUserScores', { headers: { token: 'tk' } }, identity)
    expect(fetch.mock.calls[0][1].redirect).toBe('error')
    expect(fetch.mock.calls[1][1].redirect).toBe('error')
  })
  it('排队等待不消耗上游请求的网络超时时间', async () => {
    let run
    const limiter = (task) => new Promise((resolve, reject) => { run = () => task().then(resolve, reject) })
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    fetch.mockResolvedValue(jsonResponse({ code: 1, data: {} }))
    try {
      const pending = fetchKaiqiu('/test', {}, limiter)
      expect(timeout).not.toHaveBeenCalled()
      run()
      await pending
      expect(timeout).toHaveBeenCalledWith(15000)
    } finally {
      timeout.mockRestore()
    }
  })
  it('HTTP 非 200 → UpstreamError', async () => {
    fetch.mockResolvedValue(new Response('forbidden', { status: 403 }))
    await expect(fetchKaiqiu('/match/lists', {}, identity)).rejects.toMatchObject({
      name: 'UpstreamError', status: 403
    })
  })
  it('返回非 JSON → UpstreamError', async () => {
    fetch.mockResolvedValue(new Response('<html>', { status: 200 }))
    await expect(fetchKaiqiu('/match/lists', {}, identity)).rejects.toMatchObject({ name: 'UpstreamError' })
  })
  it('code != 1 → UpstreamError', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 0, msg: '参数错误' }))
    await expect(fetchKaiqiu('/x', {}, identity)).rejects.toThrow('参数错误')
  })
  it('GET：合并自定义 headers，且默认头保留', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 1, data: {} }))
    await fetchKaiqiu('/enter/get_member_detail', {
      params: { id: 7034638, match_id: 116260 },
      headers: { token: 'tk', user_id: '42' }
    }, identity)
    const [, init] = fetch.mock.calls[0]
    expect(init.headers.token).toBe('tk')
    expect(init.headers.user_id).toBe('42')
    expect(init.headers['User-Agent']).toBe(UA)
    expect(init.headers.Referer).toBe('https://kaiqiuwang.cc/')
  })
})
