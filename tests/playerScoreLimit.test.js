import { it, expect } from 'vitest'
import { createPendingLimit, createFreshScoreCache } from '../server/utils/playerScoreLimit.js'
import { createCache } from '../server/utils/cache.js'

it('限制同时处理的积分请求，完成或失败后释放名额', async () => {
  const run = createPendingLimit(1)
  let finish
  const pending = run(() => new Promise((resolve) => { finish = resolve }))
  await expect(run(async () => 'extra')).rejects.toThrow('繁忙')
  finish('ok')
  expect(await pending).toBe('ok')
  await expect(run(async () => { throw new Error('失败') })).rejects.toThrow('失败')
  expect(await run(async () => 'next')).toBe('next')
})

it('暂无积分不会缓存，以便重试后恢复', async () => {
  const getScore = createFreshScoreCache(createCache(), 1000)
  expect(await getScore('1', async () => ({ currentScore: null }))).toEqual({ currentScore: null })
  expect(await getScore('1', async () => ({ currentScore: 20 }))).toEqual({ currentScore: 20 })
})

it('过期积分刷新失败时不返回陈旧结果', async () => {
  const cache = createCache()
  cache.set('1', { currentScore: 10 }, -1)
  const getScore = createFreshScoreCache(cache, 1000)
  await expect(getScore('1', async () => { throw new Error('上游失败') })).rejects.toThrow('上游失败')
  expect(await getScore('1', async () => ({ currentScore: 20 }))).toEqual({ currentScore: 20 })
  expect(await getScore('1', async () => { throw new Error('不应请求') })).toEqual({ currentScore: 20 })
})
