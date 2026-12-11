// tests/sequence.test.js
import { describe, expect, it } from 'vitest'
import { createSequence } from '#shared/sequence.js'

describe('createSequence', () => {
  it('最新令牌有效，旧令牌失效（并发搜索防串结果）', () => {
    const seq = createSequence()
    const first = seq.next()
    const second = seq.next()
    expect(seq.isCurrent(second)).toBe(true)
    expect(seq.isCurrent(first)).toBe(false)
  })

  it('令牌单调递增且互不相同', () => {
    const seq = createSequence()
    const a = seq.next()
    const b = seq.next()
    expect(b).toBeGreaterThan(a)
  })
})
