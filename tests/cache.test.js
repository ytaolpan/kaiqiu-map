// tests/cache.test.js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createCache } from '../server/utils/cache.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('get/set 基础', () => {
  it('存取与过期', () => {
    const c = createCache()
    c.set('k', 'v', 1000)
    expect(c.get('k')).toBe('v')
    vi.advanceTimersByTime(1001)
    expect(c.get('k')).toBeUndefined()
  })
  it('同 key 覆盖', () => {
    const c = createCache()
    c.set('k', 'a', 1000)
    c.set('k', 'b', 1000)
    expect(c.get('k')).toBe('b')
  })
})

describe('swr', () => {
  it('新鲜命中不调 fetcher', async () => {
    const c = createCache()
    c.set('k', 'v', 1000)
    const f = vi.fn(async () => 'x')
    expect(await c.swr('k', 1000, f)).toBe('v')
    expect(f).not.toHaveBeenCalled()
  })
  it('过期后立即返回旧值，后台刷新为新值', async () => {
    const c = createCache()
    c.set('k', 'old', 1000)
    vi.advanceTimersByTime(1001)
    const f = vi.fn(async () => 'new')
    expect(await c.swr('k', 1000, f)).toBe('old')      // 立即旧值
    await vi.advanceTimersByTimeAsync(0)                // 等后台微任务
    expect(f).toHaveBeenCalledTimes(1)
    expect(c.get('k')).toBe('new')
  })
  it('后台刷新失败保留旧值', async () => {
    const c = createCache()
    c.set('k', 'old', 1000)
    vi.advanceTimersByTime(1001)
    await c.swr('k', 1000, async () => { throw new Error('upstream down') })
    await vi.advanceTimersByTimeAsync(0)
    // 旧值仍被保留：失败的后台刷新未清掉旧条目，后续 swr 仍立即返回旧值
    const f2 = vi.fn(async () => 'new2')
    expect(await c.swr('k', 1000, f2)).toBe('old')
  })
  it('超过陈旧窗口时等待刷新并向调用方传播错误', async () => {
    const c = createCache()
    c.set('k', 'old', 1000)
    vi.advanceTimersByTime(2000)
    const failure = new Error('upstream down')
    await expect(c.swr('k', 1000, async () => { throw failure })).rejects.toBe(failure)
    await vi.advanceTimersByTimeAsync(0)
    await expect(c.swr('k', 1000, async () => { throw failure })).rejects.toBe(failure)
  })
  it('达到陈旧上限时等待已有的后台刷新', async () => {
    const c = createCache()
    c.set('k', 'old', 1000)
    vi.advanceTimersByTime(1999)
    let finish
    const fetcher = vi.fn(() => new Promise(resolve => { finish = resolve }))
    expect(await c.swr('k', 1000, fetcher)).toBe('old')
    vi.advanceTimersByTime(1)
    const pending = c.swr('k', 1000, fetcher)
    finish('new')
    expect(await pending).toBe('new')
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(c.get('k')).toBe('new')
  })
  it('无旧值时等待 fetcher，且并发单飞', async () => {
    const c = createCache()
    const f = vi.fn(async () => 'v')
    const [a, b] = await Promise.all([c.swr('x', 1000, f), c.swr('x', 1000, f)])
    expect(f).toHaveBeenCalledTimes(1)
    expect(a).toBe('v')
    expect(b).toBe('v')
  })
})

describe('LRU 容量上限', () => {
  it('读取命中会更新最近使用顺序', async () => {
    const c = createCache({ max: 2 })
    c.set('a', 1, 1000)
    c.set('b', 2, 1000)
    expect(c.get('a')).toBe(1)
    c.set('c', 3, 1000)
    expect(c.get('b')).toBeUndefined()
    expect(await c.swr('a', 1000, async () => 0)).toBe(1)
    c.set('d', 4, 1000)
    expect(c.get('c')).toBeUndefined()
    expect(c.get('a')).toBe(1)
  })

  it('超限淘汰最旧', () => {
    const c = createCache({ max: 2 })
    c.set('a', 1, 10000)
    c.set('b', 2, 10000)
    c.set('c', 3, 10000)
    expect(c.get('a')).toBeUndefined()
    expect(c.get('b')).toBe(2)
    expect(c.get('c')).toBe(3)
  })
})
