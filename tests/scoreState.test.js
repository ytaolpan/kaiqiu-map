import { it, expect } from 'vitest'
import { shouldLoadScore } from '../shared/scoreState.js'

it('积分未加载、失败、暂无或过期时可重新查询', () => {
  const now = 1_000_000
  expect(shouldLoadScore(undefined, now)).toBe(true)
  expect(shouldLoadScore({ loading: true }, now)).toBe(false)
  expect(shouldLoadScore({ error: '失败' }, now)).toBe(true)
  expect(shouldLoadScore({ currentScore: null, fetchedAt: now }, now)).toBe(true)
  expect(shouldLoadScore({ currentScore: 100, fetchedAt: now - 300_000 }, now)).toBe(true)
  expect(shouldLoadScore({ currentScore: 100, fetchedAt: now - 299_999 }, now)).toBe(false)
})
