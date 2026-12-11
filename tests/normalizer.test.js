// tests/normalizer.test.js
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { normalizeMatchListItem, normalizeGroup, normalizeMatchDetail, normalizeMemberList, normalizeMatchPage } from '../server/utils/matchNormalizer.js'

const membersFixture = JSON.parse(readFileSync(new URL('./fixtures/upstream-members-synthetic.json', import.meta.url), 'utf-8'))

describe('normalizeMatchPage', () => {
  it('接受真实空列表并归一化赛事', () => {
    expect(normalizeMatchPage({ data: [] }, 1)).toEqual({ page: 1, total: 0, matches: [] })
    expect(normalizeMatchPage({ data: [{ eventid: '3' }] }, 2).matches[0].eventid).toBe('3')
  })
  it('上游列表缺失或格式错误时抛错而非伪装为空列表', () => {
    for (const input of [null, {}, { data: {} }, { data: null }]) {
      expect(() => normalizeMatchPage(input, 1)).toThrow('赛事列表数据格式错误')
    }
  })
})

describe('normalizeMatchListItem', () => {
  it('snake_case → camelCase，字符串数字转 number（Review Focus #2）', () => {
    const m = normalizeMatchListItem({
      eventid: 105903, title: '测试赛', juli: '255.5748', membernum: '393',
      lng: '116.608392', lat: '40.000916', arena_name: '金盏体育小镇',
      status: '报名中', starttime: '2025-08-23 08:30', deadline: '2025-08-15 23:30'
    })
    expect(m.eventid).toBe('105903')
    expect(m.juli).toBe(255.5748)
    expect(m.membernum).toBe(393)
    expect(m.lng).toBeCloseTo(116.608392, 5)
    expect(m.arenaName).toBe('金盏体育小镇')
  })
  it('字段缺失不崩（Review Focus #4）', () => {
    const m = normalizeMatchListItem({})
    expect(m.title).toBe('无标题')
    expect(m.juli).toBeNull()
    expect(m.status).toBe('')
    expect(m.membernum).toBe(0)
  })
  it('非法数字 → null', () => {
    expect(normalizeMatchListItem({ juli: '' }).juli).toBeNull()
    expect(normalizeMatchListItem({ juli: 'abc' }).juli).toBeNull()
  })
})

describe('normalizeGroup', () => {
  it('point_1/point_2 → point1/point2，数字化', () => {
    const g = normalizeGroup({ id: '7034638', name: 'U1650 单打', match_type: '单打',
      point_1: '0', point_2: '1650', count: '50', curr_count: '10', cost: '50.00',
      age_1: '7', age_2: '70', sex: '0', condition: ' 1650分以下 ' })
    expect(g.point1).toBe(0)
    expect(g.point2).toBe(1650)
    expect(g.currCount).toBe(10)
    expect(g.cost).toBe(50)
    expect(g.matchType).toBe('单打')
    expect(g.condition).toBe('1650分以下')  // trim
  })
  it('缺失字段给安全默认值', () => {
    const g = normalizeGroup({})
    expect(g.point1).toBe(0)
    expect(g.count).toBe(0)
    expect(g.matchType).toBe('')
  })
})

describe('normalizeMatchDetail', () => {
  it('保留赛事详情及组别，并归一化数字', () => {
    const d = normalizeMatchDetail({
      detail: { eventid: '123', title: '测试赛', membernum: '12', lat: '30.5', lng: '104.1' },
      items: [{ id: '1', name: '单打', point_1: '0', point_2: '1500', match_type: '单打' }]
    })
    expect(d.detail).toMatchObject({ eventid: '123', title: '测试赛', membernum: 12, lat: 30.5, lng: 104.1 })
    expect(d.items[0]).toMatchObject({ id: '1', point1: 0, point2: 1500 })
  })
  it('丢弃上游长文 HTML', () => {
    const d = normalizeMatchDetail({ detail: { detail: '不应输出的长文' }, items: [] })
    expect(d.detail).not.toHaveProperty('detail')
  })
  it('items 缺失 → 空数组', () => {
    expect(normalizeMatchDetail({ detail: { eventid: '1' } }).items).toEqual([])
  })
})

describe('normalizeMemberList', () => {
  it('团体名单中带 teamid 且 uid 为零的队伍行与选手行分开识别', () => {
    const rows = normalizeMemberList({ list: [
      { teamid: '11', uid: '0', realname: '队伍甲', number: '1' },
      { uid: '22', realname: '队员甲', score: '1450' }
    ] })
    expect(rows[0]).toMatchObject({ rowType: 'team', name: '队伍甲', uid: '0' })
    expect(rows[1].rowType).not.toBe('team')
  })
  it('姓名三级兜底、积分语义化、paid 布尔化', () => {
    expect(normalizeMemberList(membersFixture.data)).toEqual([
      { enterId: '9001', number: '1', uid: '1001', name: '张三', score: 1834, initialScore: 1834, sex: 1, paid: true },
      { enterId: '9002', number: '2', uid: '1002', name: '李四', score: null, initialScore: null, sex: 2, paid: false },
      { enterId: '9003', number: '3', uid: '1003', name: '王五', score: 1750, initialScore: 1700, sex: 0, paid: false }
    ])
  })

  it('缺 list / 非数组时返回空数组', () => {
    expect(normalizeMemberList(null)).toEqual([])
    expect(normalizeMemberList({})).toEqual([])
    expect(normalizeMemberList({ list: 'oops' })).toEqual([])
  })

  it('字段全缺失时给出安全默认值', () => {
    expect(normalizeMemberList({ list: [{}] })).toEqual([
      { enterId: '', number: '', uid: '', name: '-', score: null, initialScore: null, sex: 0, paid: false }
    ])
  })

  it('realname 为空白时回退到 username', () => {
    const [m] = normalizeMemberList({ list: [{ realname: '   ', username: '赵六' }] })
    expect(m.name).toBe('赵六')
  })
})
