import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useMatches } from '../app/composables/useMatches.js'

beforeEach(() => {
  const states = new Map()
  vi.stubGlobal('useState', (key, init) => {
    if (!states.has(key)) states.set(key, ref(init()))
    return states.get(key)
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('赛事搜索分页', () => {
  it('选定新中心时立即使旧查询失效', async () => {
    let release
    vi.stubGlobal('$fetch', vi.fn(() => new Promise((resolve) => { release = resolve })))
    const state = useMatches()
    const pending = state.search({ lat: 30, lng: 104 })
    state.invalidate()
    release({ ok: true, data: { city: '旧城市' } })
    await pending
    expect(state.city.value).toBeNull()
    expect(state.loading.value).toBe(false)
  })
  it('上游中途报错时保留结果并提示错误，不当作正常末页', async () => {
    vi.stubGlobal('$fetch', vi.fn(async (url, opts) => {
      if (url.endsWith('/city')) return { ok: true, data: { city: '' } }
      if (opts.params.page === 1) return { ok: true, data: { matches: [{ eventid: '1' }] } }
      return { ok: false, error: '上游暂时失败' }
    }))
    const state = useMatches()
    await state.search({ lat: 30, lng: 104 })
    expect(state.matches.value).toHaveLength(1)
    expect(state.error.value).toContain('上游暂时失败')
    expect(state.exhausted.value).toBe(false)
  })
  it('旧的加载更多请求不能修改新搜索的结束状态', async () => {
    let releaseOld
    let releaseNew
    vi.stubGlobal('$fetch', vi.fn(async (url, opts) => {
      if (url.endsWith('/city')) return { ok: true, data: { city: '' } }
      if (opts.params.lat === 30) return new Promise((resolve) => { releaseOld = resolve })
      return new Promise((resolve) => { releaseNew = resolve })
    }))
    const state = useMatches()
    state.page.value = 1
    const oldRequest = state.loadMore({ lat: 30, lng: 104 })
    await vi.waitFor(() => expect(releaseOld).toBeTypeOf('function'))
    const newRequest = state.search({ lat: 31, lng: 104 })
    await vi.waitFor(() => expect(releaseNew).toBeTypeOf('function'))
    releaseOld({ ok: true, data: { matches: [] } })
    await oldRequest
    expect(state.exhausted.value).toBe(false)
    releaseNew({ ok: false, error: '网络错误' })
    await newRequest
    expect(state.exhausted.value).toBe(false)
  })
  it('分组重试在途时不会重复提交同一赛事', async () => {
    let release
    const fetch = vi.fn().mockRejectedValueOnce(new Error('失败')).mockImplementationOnce(() => new Promise((resolve) => { release = resolve }))
    vi.stubGlobal('$fetch', fetch)
    const state = useMatches()
    await state.ensureGroups(['1'])
    expect(state.failedGroupIds.value['1']).toBe(true)
    const pending = state.ensureGroups(['1'])
    await vi.waitFor(() => expect(release).toBeTypeOf('function'))
    await state.ensureGroups(['1'])
    expect(fetch).toHaveBeenCalledTimes(2)
    release({ ok: true, data: { items: [{ id: 'x' }] } })
    await pending
    expect(state.groupsByEvent.value['1']).toEqual([{ id: 'x' }])
  })
  it('不同批次的分组请求共用并发上限', async () => {
    const resolvers = []
    let active = 0
    let maxActive = 0
    vi.stubGlobal('$fetch', vi.fn(() => new Promise((resolve) => {
      active += 1
      maxActive = Math.max(maxActive, active)
      resolvers.push(() => { active -= 1; resolve({ ok: true, data: { items: [] } }) })
    })))
    const state = useMatches()
    const first = state.ensureGroups(['1', '2'])
    const second = state.ensureGroups(['3', '4'])
    await vi.waitFor(() => expect(resolvers.length).toBeGreaterThanOrEqual(2))
    expect(maxActive).toBe(2)
    while (resolvers.length) {
      const batch = resolvers.splice(0)
      batch.forEach((resolve) => resolve())
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    await Promise.all([first, second])
    expect(maxActive).toBe(2)
  })
  it('切换搜索后跳过旧地点尚未开始的分组请求', async () => {
    const releases = []
    const fetch = vi.fn((url) => {
      if (url.endsWith('/city')) return Promise.resolve({ ok: true, data: { city: '' } })
      if (url.endsWith('/matches')) return Promise.resolve({ ok: true, data: { matches: [] } })
      return new Promise((resolve) => releases.push(() => resolve({ ok: true, data: { items: [] } })))
    })
    vi.stubGlobal('$fetch', fetch)
    const state = useMatches()
    const first = state.ensureGroups(['1', '2', '3', '4'])
    await vi.waitFor(() => expect(releases).toHaveLength(2))
    await state.search({ lat: 31, lng: 104 })
    releases.forEach((resolve) => resolve())
    await first
    expect(fetch.mock.calls.filter(([url]) => String(url).includes('/match/'))).toHaveLength(2)
    expect(state.groupsByEvent.value['3']).toBeUndefined()
  })
  it('切换搜索时取消旧分组请求，让新地点请求继续', async () => {
    const calls = []
    vi.stubGlobal('$fetch', vi.fn((url, opts = {}) => {
      if (url.endsWith('/city')) return Promise.resolve({ ok: true, data: { city: '' } })
      if (url.endsWith('/matches')) return Promise.resolve({ ok: true, data: { matches: [] } })
      calls.push(url)
      if (url.endsWith('/3')) return Promise.resolve({ ok: true, data: { items: [] } })
      return new Promise((resolve, reject) => {
        opts.signal?.addEventListener('abort', () => reject(new Error('已取消')), { once: true })
      })
    }))
    const state = useMatches()
    const old = state.ensureGroups(['1', '2'])
    await vi.waitFor(() => expect(calls).toHaveLength(2))
    await state.search({ lat: 31, lng: 104 })
    await state.ensureGroups(['3'])
    await old
    expect(calls).toContain('/api/kaiqiu/match/3')
    expect(state.groupsByEvent.value['1']).toBeUndefined()
  })
  it('新搜索包含旧批次中尚未请求的赛事时可重新请求该组别', async () => {
    const releases = []
    const requested = []
    vi.stubGlobal('$fetch', vi.fn((url) => {
      if (url.endsWith('/city')) return Promise.resolve({ ok: true, data: { city: '' } })
      if (url.endsWith('/matches')) return Promise.resolve({ ok: true, data: { matches: [] } })
      requested.push(url)
      return new Promise((resolve) => releases.push(() => resolve({ ok: true, data: { items: [{ id: 'ok' }] } })))
    }))
    const state = useMatches()
    const old = state.ensureGroups(['1', '2', '3'])
    await vi.waitFor(() => expect(releases).toHaveLength(2))
    await state.search({ lat: 31, lng: 104 })
    const next = state.ensureGroups(['3'])
    releases.splice(0).forEach((resolve) => resolve())
    await vi.waitFor(() => expect(releases).toHaveLength(1))
    releases.splice(0).forEach((resolve) => resolve())
    await Promise.all([old, next])
    expect(requested).toContain('/api/kaiqiu/match/3')
    expect(state.groupsByEvent.value['3']).toEqual([{ id: 'ok' }])
  })
  it('重试从失败页继续并自动加载后续页面', async () => {
    let secondFails = true
    const requested = []
    vi.stubGlobal('$fetch', vi.fn(async (url, opts) => {
      if (url.endsWith('/city')) return { ok: true, data: { city: '' } }
      const p = opts.params.page
      requested.push(p)
      if (p === 2 && secondFails) { secondFails = false; return { ok: false, error: '失败' } }
      return { ok: true, data: { matches: p <= 3 ? [{ eventid: String(p) }] : [] } }
    }))
    const state = useMatches()
    await state.search({ lat: 30, lng: 104 })
    await state.retrySearch({ lat: 30, lng: 104 })
    expect(requested).toEqual([1, 2, 2, 3, 4])
    expect(state.matches.value.map((m) => m.eventid)).toEqual(['1', '2', '3'])
    expect(state.exhausted.value).toBe(true)
    expect(state.error.value).toBe('')
  })
  it('失败后滚动加载也会恢复剩余全部页面', async () => {
    let fail = true
    const pages = []
    vi.stubGlobal('$fetch', vi.fn(async (url, opts) => {
      if (url.endsWith('/city')) return { ok: true, data: { city: '' } }
      const p = opts.params.page
      pages.push(p)
      if (p === 2 && fail) { fail = false; return { ok: false, error: '失败' } }
      return { ok: true, data: { matches: p <= 3 ? [{ eventid: String(p) }] : [] } }
    }))
    const state = useMatches()
    await state.search({ lat: 30, lng: 104 })
    await state.loadMore({ lat: 30, lng: 104 })
    expect(pages).toEqual([1, 2, 2, 3, 4])
    expect(state.error.value).toBe('')
    expect(state.exhausted.value).toBe(true)
  })
  it('达到分页上限且仍有新赛事时提示可能不完整', async () => {
    vi.stubGlobal('$fetch', vi.fn(async (url, opts) => url.endsWith('/city')
      ? { ok: true, data: { city: '' } }
      : { ok: true, data: { matches: [{ eventid: String(opts.params.page) }] } }))
    const state = useMatches()
    await state.search({ lat: 30, lng: 104 })
    expect(state.matches.value).toHaveLength(20)
    expect(state.capped.value).toBe(true)
    expect(state.exhausted.value).toBe(false)
  })
})
