// tests/matches.test.js
import { describe, expect, it } from 'vitest'
import { mergeMatchesByEventId } from '../shared/matches.js'

describe('mergeMatchesByEventId', () => {
  it('排除上游同页重复 eventid，保留首次出现顺序', () => {
    const existing = [{ eventid: '1', title: '既有赛事' }]
    const incoming = [
      { eventid: '257538', title: '博妍杯' },
      { eventid: '257538', title: '博妍杯重复项' },
      { eventid: '2', title: '新赛事' },
      { eventid: '1', title: '跨页重复项' }
    ]

    expect(mergeMatchesByEventId(existing, incoming)).toEqual([
      { eventid: '1', title: '既有赛事' },
      { eventid: '257538', title: '博妍杯' },
      { eventid: '2', title: '新赛事' }
    ])
  })

  it('不修改输入数组', () => {
    const existing = [{ eventid: '1' }]
    const incoming = [{ eventid: '2' }]
    const result = mergeMatchesByEventId(existing, incoming)

    expect(result).not.toBe(existing)
    expect(existing).toEqual([{ eventid: '1' }])
    expect(incoming).toEqual([{ eventid: '2' }])
  })
})
