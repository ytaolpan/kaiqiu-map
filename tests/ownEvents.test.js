import { it, expect, vi } from 'vitest'
import { groupOwnEvents } from '../shared/ownEvents.js'
import { fetchOwnEvents, normalizeOwnEvent } from '../server/utils/ownEvents.js'
import { summarizeScores } from '../server/utils/ownProfile.js'

const auth = { token: 'private', userId: '42' }
const provider = () => ({ getAuth: vi.fn().mockResolvedValue(auth), invalidate: vi.fn() })
const make = (eventid, starttime) => normalizeOwnEvent({ eventid, starttime })
const page = { data: [], total: 0, last_page: 0, current_page: 1 }

it('只请求本人参赛分页并剔除额外字段，不按附近或报名开放状态判定', async () => {
  const request = vi.fn().mockResolvedValue({
    current_page: '2', last_page: '3', total: 29,
    data: [{ eventid: 7, title: ' 球馆杯 ', province: '四川', city: '成都', starttime: '2026-12-19 12:00:00', mobile: 'secret', status: '报名已结束' }, null]
  })
  const data = await fetchOwnEvents(provider(), 2, request)
  expect(request).toHaveBeenCalledWith('/center/events', { method: 'POST', form: { page: 2, index: 0 }, headers: { token: 'private', user_id: '42' } })
  expect(data).toEqual({ uid: '42', page: 2, hasMore: true, incomplete: true, events: [
    { eventid: '7', title: '球馆杯', region: '四川 · 成都', starttime: '2026-12-19 12:00', startMs: Date.parse('2026-12-19T04:00:00Z') }
  ] })
})

it('按北京时间区分已开赛与待开赛，保留同日多场，错误时间不推测', () => {
  const rows = [make(1,'2026-12-19 08:00:00'),make(2,'2026-12-19 08:00:01'),make(3,'2026-12-18 23:59'),
    make(4,'2026-12-23 09:00'),make(5,'2026-02-30 03:00'),make(6,''),make(7,'2026-12-19 07:00')]
  const grouped = groupOwnEvents(rows.reverse(), Date.parse('2026-12-19T00:00Z'))
  const ids = list => list.map(i => i.eventid)
  expect(ids(grouped.upcoming)).toEqual(['2','4'])
  expect(ids(grouped.recent)).toEqual(['1','7','3'])
  expect(ids(grouped.unknown)).toEqual(['6','5'])
})

it('按赛事匹配赛后积分，同场冲突留空，不受趋势图日期合并影响', () => {
  const rows = [[1,1500],[2,1450],[3,1400],[3,1250]].map(([eventid,postscore]) => ({ dateline: '20261213', eventid, postscore }))
  const result = summarizeScores(rows, '42')
  expect(result.recent[0].score).toBeNull()
  expect(result.eventScores[1].score).toBe(1500)
  expect(result.eventScores[2].score).toBe(1450)
  expect(result.eventScores[3].score).toBeNull()
})

it('允许空列表，错误分页、错误数据不得伪装成没有报名', async () => {
  expect((await fetchOwnEvents(provider(), 1, async () => page)).events).toEqual([])
  for (const broken of [{}, { ...page, current_page: 2 }, { ...page, total: 3 }, { ...page, data: {} }]) {
    await expect(fetchOwnEvents(provider(), 1, async () => broken)).rejects.toThrow('异常')
  }
  await expect(fetchOwnEvents(provider(), -1)).rejects.toThrow('页码')
})

it('登录失效只重试一次，重试前及返回时均核对账号', async () => {
  const p = provider()
  const req = vi.fn().mockRejectedValueOnce(new Error('请登录')).mockResolvedValue(page)
  await fetchOwnEvents(p, 1, req)
  expect(req).toHaveBeenCalledTimes(2)
  expect(p.invalidate).toHaveBeenCalledWith('private')
  const fail = vi.fn().mockRejectedValue(new Error('请登录'))
  await expect(fetchOwnEvents(p, 1, fail)).rejects.toThrow('请登录')
  expect(fail).toHaveBeenCalledTimes(2)
  for (const expired of [true,false]) {
    const changed = provider()
    changed.getAuth.mockResolvedValueOnce(auth).mockResolvedValue({ userId: '43' })
    const request = vi.fn(async () => { if (expired) throw new Error('未登录'); return page })
    await expect(fetchOwnEvents(changed, 1, request)).rejects.toThrow('账号发生变化')
    expect(request).toHaveBeenCalledTimes(1)
  }
})
