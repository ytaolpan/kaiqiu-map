// tests/pagination.test.js
import { describe, expect, it } from 'vitest'
import { advancePage, shouldStopPaging, MAX_PAGES } from '#shared/pagination.js'

describe('advancePage', () => {
  it('并发乱序完成时取最大页码（不被慢的旧页回退）', () => {
    let page = 0
    page = advancePage(page, 3)
    page = advancePage(page, 1) // 早发出的第 1 页此刻才完成
    page = advancePage(page, 2)
    expect(page).toBe(3)
  })

  it('顺序滚动加载正常前进', () => {
    expect(advancePage(3, 4)).toBe(4)
  })

  it('重复拉取同一页不回退', () => {
    expect(advancePage(3, 2)).toBe(3)
  })
})

describe('shouldStopPaging（上游非时间序分页，必须翻到真实末尾）', () => {
  it('空页 → 停止', () => {
    expect(shouldStopPaging([], 0)).toBe(true)
  })

  it('有行但全是重复 → 停止（防上游回绕导致无限翻页）', () => {
    expect(shouldStopPaging([{ eventid: '1' }], 0)).toBe(true)
  })

  it('有新增行 → 继续', () => {
    expect(shouldStopPaging([{ eventid: '9' }], 1)).toBe(false)
  })

  it('页数达到上限 → 停止（安全阀）', () => {
    expect(shouldStopPaging([{ eventid: '9' }], 1, MAX_PAGES)).toBe(true)
  })
})
