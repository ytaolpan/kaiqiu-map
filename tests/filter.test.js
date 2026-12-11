// tests/filter.test.js
import { describe, it, expect } from 'vitest'
import {
  defaultFilterState, parseDate, parseRatingHint, isCompetitionGroup,
  judgeMatch, ratingRangeMatches, applyFilters
} from '../shared/filter.js'

const NOW = new Date('2026-11-16T12:00:00')
const item = (over = {}) => ({
  eventid: '1', title: '测试赛', starttime: '2026-11-20 19:00',
  deadline: '2026-11-19 21:00', juli: 8.3, status: '报名中',
  arenaName: '爆冲乒乓馆', groups: undefined, ...over
})
const group = (over = {}) => ({
  name: 'U1650', matchType: '单打', point1: 0, point2: 1650,
  count: 50, currCount: 10, ...over
})

describe('parseDate', () => {
  it('解析空格分隔格式（Review Focus #3）', () => {
    expect(parseDate('2025-08-24 12:00').getHours()).toBe(12)
  })
  it('解析 ISO 格式', () => {
    expect(parseDate('2025-08-24T12:00').getHours()).toBe(12)
  })
  it('空/非法返回 null', () => {
    expect(parseDate('')).toBeNull()
    expect(parseDate('not-a-date')).toBeNull()
    expect(parseDate(undefined)).toBeNull()
  })
})

describe('parseRatingHint', () => {
  it('提取标题中的 U 积分', () => {
    expect(parseRatingHint('第66届霸王杯U1650')).toBe(1650)
    expect(parseRatingHint('U1500单打积分赛')).toBe(1500)
  })
  it('无 hint 返回 null', () => {
    expect(parseRatingHint('霸王杯公开组')).toBeNull()
    expect(parseRatingHint('')).toBeNull()
  })
})

describe('isCompetitionGroup（Review Focus #1：附加项排除）', () => {
  it('match_type 非空是比赛组', () => {
    expect(isCompetitionGroup(group())).toBe(true)
  })
  it('match_type 为空（订餐/酒店等附加项）不是比赛组', () => {
    expect(isCompetitionGroup(group({ matchType: '', name: '21日中午快餐' }))).toBe(false)
    expect(isCompetitionGroup(group({ matchType: undefined }))).toBe(false)
  })
})

describe('judgeMatch', () => {
  it('我的积分 1650 命中 0~1650 且有名额 → playable', () => {
    expect(judgeMatch([group()], 1650)).toBe('playable')
  })
  it('超出上限 → not-playable', () => {
    expect(judgeMatch([group({ point2: 1600 })], 1650)).toBe('not-playable')
  })
  it('低于下限 → not-playable', () => {
    expect(judgeMatch([group({ point1: 1700, point2: 1950 })], 1650)).toBe('not-playable')
  })
  it('区间内但名额满 → not-playable', () => {
    expect(judgeMatch([group({ currCount: 50 })], 1650)).toBe('not-playable')
  })
  it('双面区间 3000~3259 命中中间 → playable', () => {
    expect(judgeMatch([group({ point1: 3000, point2: 3259 })], 3100)).toBe('playable')
    expect(judgeMatch([group({ point1: 3000, point2: 3259 })], 2900)).toBe('not-playable')
  })
  it('附加项组不算（全组 matchType 空）→ no-group-data（Review Focus #1）', () => {
    expect(judgeMatch([group({ matchType: '', name: '快餐', point1: 0, point2: 0 })], 9999)).toBe('no-group-data')
  })
  it('无组别数据 → no-group-data', () => {
    expect(judgeMatch(undefined, 1650)).toBe('no-group-data')
    expect(judgeMatch([], 1650)).toBe('no-group-data')
  })
  it('任一组可报即可 → playable', () => {
    expect(judgeMatch([group({ point2: 1500 }), group({ point2: 1700 })], 1650)).toBe('playable')
  })
})

describe('ratingRangeMatches（积分区间筛选）', () => {
  it('组别与区间相交 → true（含无限制组）', () => {
    expect(ratingRangeMatches(item({ groups: [group()] }), 1600, 1700)).toBe(true)
    expect(ratingRangeMatches(item({ groups: [group({ point2: 1700 })] }), 1650, 1660)).toBe(true)
    expect(ratingRangeMatches(item({ groups: [group({ point1: 0, point2: 0 })] }), 1000, 1100)).toBe(true)
  })
  it('组别与区间完全不相交 → false', () => {
    expect(ratingRangeMatches(item({ groups: [group({ point1: 3000, point2: 3259 })] }), 1500, 1700)).toBe(false)
  })
  it('组别未加载时用标题 hint 兜底', () => {
    expect(ratingRangeMatches(item({ title: 'U1650积分赛', groups: undefined }), 1600, 1700)).toBe(true)
    expect(ratingRangeMatches(item({ title: 'U1650积分赛', groups: undefined }), 3000, 3200)).toBe(false)
  })
  it('仅填写下限时按组别上限判断，包含边界', () => {
    expect(ratingRangeMatches(item({ groups: [group({ point1: 1500, point2: 1650 })] }), 1650, null)).toBe(true)
    expect(ratingRangeMatches(item({ groups: [group({ point1: 1500, point2: 1649 })] }), 1650, null)).toBe(false)
  })
  it('仅填写上限时按组别下限判断，包含边界', () => {
    expect(ratingRangeMatches(item({ groups: [group({ point1: 1650, point2: 1800 })] }), null, 1650)).toBe(true)
    expect(ratingRangeMatches(item({ groups: [group({ point1: 1651, point2: 1800 })] }), null, 1650)).toBe(false)
  })
  it('标题 hint 支持单侧区间和边界', () => {
    const hinted = item({ title: 'U1650积分赛' })
    expect(ratingRangeMatches(hinted, 1650, null)).toBe(true)
    expect(ratingRangeMatches(hinted, 1651, null)).toBe(false)
    expect(ratingRangeMatches(hinted, null, 1650)).toBe(true)
    expect(ratingRangeMatches(hinted, null, 1649)).toBe(false)
    expect(ratingRangeMatches(hinted, null, null)).toBe(true)
  })
  it('零值上限是有效边界，而非未填写', () => {
    expect(ratingRangeMatches(item({ groups: [group({ point1: 1 })] }), null, 0)).toBe(false)
    expect(ratingRangeMatches(item({ title: 'U1650积分赛' }), null, 0)).toBe(false)
  })
  it('无组别无 hint → true（不排除）', () => {
    expect(ratingRangeMatches(item({ title: '公开组', groups: undefined }), 1600, 1700)).toBe(true)
  })
})

describe('applyFilters', () => {
  it('空 state 不过滤，按开赛时间升序', () => {
    const a = item({ eventid: 'a', starttime: '2026-11-21 10:00' })
    const b = item({ eventid: 'b', starttime: '2026-11-20 10:00' })
    const out = applyFilters([a, b], defaultFilterState(), NOW)
    expect(out.map(x => x.eventid)).toEqual(['b', 'a'])
  })
  it('关键词匹配标题与球馆（不区分大小写）', () => {
    const state = { ...defaultFilterState(), keyword: '霸王', status: 'all',
      time: { preset: 'none', from: null, to: null }, radiusKm: null,
      rating: { type: 'none' } }
    expect(applyFilters([item({ title: '第66届霸王杯' })], state, NOW)).toHaveLength(1)
    expect(applyFilters([item({ arenaName: '霸王球馆' })], state, NOW)).toHaveLength(1)
    expect(applyFilters([item({ title: 'AMap Cup' })], { ...state, keyword: 'amap' }, NOW)).toHaveLength(1)
    expect(applyFilters([item({ title: '无关比赛' })], state, NOW)).toHaveLength(0)
  })
  it('状态精确匹配', () => {
    const state = { ...defaultFilterState(), keyword: '', status: '报名中',
      time: { preset: 'none', from: null, to: null }, radiusKm: null, rating: { type: 'none' } }
    expect(applyFilters([item({ status: '报名中' })], state, NOW)).toHaveLength(1)
    expect(applyFilters([item({ status: '报名已结束' })], state, NOW)).toHaveLength(0)
  })
  it('next30 预设：未开赛且 30 天内；排除已开赛与超期（含默认值端到端）', () => {
    const state = defaultFilterState() // next30 + 报名中 + radius 10km
    expect(applyFilters([item()], state, NOW)).toHaveLength(1)                       // 11-20 报名中 8.3km ✓
    expect(applyFilters([item({ starttime: '2026-11-16 11:00' })], state, NOW)).toHaveLength(0)  // 已开赛
    expect(applyFilters([item({ starttime: '2027-01-20 10:00' })], state, NOW)).toHaveLength(0)  // 超30天
    expect(applyFilters([item({ juli: 9.9 })], state, NOW)).toHaveLength(1)
    expect(applyFilters([item({ juli: 10.6 })], state, NOW)).toHaveLength(0)         // 半径 10km 边界
  })
  it('自定义时间范围含边界（from 00:00 ~ to 23:59）', () => {
    const state = { ...defaultFilterState(), status: 'all', radiusKm: null,
      time: { preset: 'custom', from: '2026-11-20', to: '2026-11-20' }, rating: { type: 'none' } }
    expect(applyFilters([item({ starttime: '2026-11-20 00:01' })], state, NOW)).toHaveLength(1)
    expect(applyFilters([item({ starttime: '2026-11-20 23:00' })], state, NOW)).toHaveLength(1)
    expect(applyFilters([item({ starttime: '2026-11-21 10:00' })], state, NOW)).toHaveLength(0)
  })
  it('juli 数值排序而非字符串排序（Review Focus #2）', () => {
    const state = { ...defaultFilterState(), status: 'all',
      time: { preset: 'none', from: null, to: null }, radiusKm: null,
      rating: { type: 'none' }, sortKey: 'juli', sortDir: 'asc' }
    const far = item({ eventid: 'far', juli: 100 })
    const near = item({ eventid: 'near', juli: 20 })
    expect(applyFilters([far, near], state, NOW).map(x => x.eventid)).toEqual(['near', 'far'])
  })
  it('我的积分模式：未输入积分时不筛选，避免清空列表', () => {
    const state = { ...defaultFilterState(), status: 'all',
      time: { preset: 'none', from: null, to: null }, radiusKm: null,
      rating: { type: 'mine', myRating: null } }
    expect(applyFilters([item()], state, NOW)).toHaveLength(1)
  })
  it('我的积分模式：只留 playable', () => {
    const state = { ...defaultFilterState(), status: 'all',
      time: { preset: 'none', from: null, to: null }, radiusKm: null,
      rating: { type: 'mine', myRating: 1650 } }
    const ok = item({ eventid: 'ok', groups: [group()] })
    const full = item({ eventid: 'full', groups: [group({ currCount: 50 })] })
    const none = item({ eventid: 'none', groups: [] })
    expect(applyFilters([ok, full, none], state, NOW).map(x => x.eventid)).toEqual(['ok'])
  })
  it('排序缺失值排最后（deadline 为空不影响其他）', () => {
    const state = { ...defaultFilterState(), status: 'all',
      time: { preset: 'none', from: null, to: null }, radiusKm: null,
      rating: { type: 'none' }, sortKey: 'deadline', sortDir: 'asc' }
    const noDeadline = item({ eventid: 'nd', deadline: '' })
    const early = item({ eventid: 'early', deadline: '2026-11-18 21:00' })
    expect(applyFilters([noDeadline, early], state, NOW).map(x => x.eventid)).toEqual(['early', 'nd'])
  })
  it('时间无法解析的比赛不被时间过滤剔除', () => {
    const state = defaultFilterState()
    expect(applyFilters([item({ starttime: '' })], state, NOW)).toHaveLength(1)
  })
})
