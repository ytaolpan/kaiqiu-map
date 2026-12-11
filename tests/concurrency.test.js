// tests/concurrency.test.js
import { describe, it, expect } from 'vitest'
import { runPool } from '../shared/concurrency.js'

describe('runPool', () => {
  it('按原顺序返回结果', async () => {
    const out = await runPool(['a', 'b', 'c'], 2, async (x) => x.toUpperCase())
    expect(out).toEqual(['A', 'B', 'C'])
  })
  it('并发不超过 limit', async () => {
    let active = 0
    let peak = 0
    await runPool([1, 2, 3, 4, 5], 2, async () => {
      active++
      peak = Math.max(peak, active)
      await new Promise((r) => setTimeout(r, 10))
      active--
    })
    expect(peak).toBeLessThanOrEqual(2)
  })
  it('空数组返回空数组', async () => {
    expect(await runPool([], 2, async () => 1)).toEqual([])
  })
  it('limit 大于数组长度也正常', async () => {
    expect(await runPool([1], 10, async (n) => n * 2)).toEqual([2])
  })
  it('worker 抛错整体 reject', async () => {
    await expect(runPool([1, 2], 2, async (n) => {
      if (n === 2) throw new Error('boom')
      return n
    })).rejects.toThrow('boom')
  })
})
