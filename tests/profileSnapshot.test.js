import { expect, it, vi } from 'vitest'
import { verifiedSnapshot, snapshotFromLines } from '../server/utils/profileSnapshot.js'
import { fetchOwnProfile, profileAvatar, summarizeScores } from '../server/utils/ownProfile.js'

const user = {
  uid: '18', realname: '球友甲', username: '小球', score: '1600',
  image: 'https://oss.kaiqiu.cc/avatar/example.jpg?token=secret',
  password: 'secret', mobile: 'secret', email: 'secret', qiupai: '测试', qiupaitype: 'A'
}
const lines = [
  { text: '球友甲' }, { text: '小 球' }, { text: '全国排名12345' },
  { text: '当前积分', x: .10, y: .70 }, { text: '1600', x: .11, y: .79 },
  { text: '年度积分0', x: .40, y: .70 }, { text: '1662', x: .41, y: .79 },
  { text: '历史最高', x: .75, y: .70 }, { text: '1702', x: .75, y: .79 },
  { text: '本数据更新于2026年8月1日' }
]
const saved = { uid: '18', date: '2026-08-01', annualScore: 1662, peak: 1702, rank: 12345 }
const provider = { getAuth: async () => ({ userId: '18', token: 'secret' }) }

it('仅加载开球网本人的小头像，不转发登录头、不跟随重定向', async () => {
  const src = 'https://oss.kaiqiu.cc/avatar/1.gif'
  const request = vi.fn(async () => new Response('abc', { headers: { 'content-length': '3', 'content-type': 'image/gif' } }))
  expect(await profileAvatar('https://oss.kaiqiu.cc.other.example/avatar/1.gif', request)).toBe('')
  expect(request).not.toHaveBeenCalled()
  expect(await profileAvatar(src, request)).toBe('data:image/gif;base64,YWJj')
  expect(request.mock.calls[0][1]).toMatchObject({ redirect: 'error' })
  expect(request.mock.calls[0][1].headers).toBeUndefined()
  expect(await profileAvatar(src, async () => new Response('bad', { headers: { 'content-type': 'text/html' } }))).toBe(src)
  expect(await profileAvatar(src, async () => { throw new Error('timeout') })).toBe(src)
})

it('按列识别本人三项积分并只保存本人需要补充的字段', () => {
  expect(snapshotFromLines(lines, user, '18')).toEqual(saved)
  expect(verifiedSnapshot({ ...saved, token: 'secret' }, '18')).toEqual(saved)
})
it('不接受错误账号、错误布局、当前分冲突、识别不全或非法日期', () => {
  expect(verifiedSnapshot(saved,'19')).toBeNull()
  expect(verifiedSnapshot({ ...saved, date: '2026-02-30' }, '18')).toBeNull()
  expect(() => snapshotFromLines(lines, { ...user, username: '别人' }, '18')).toThrow()
  expect(() => snapshotFromLines(lines, { ...user, score: '1651' }, '18')).toThrow()
  expect(() => snapshotFromLines(lines.slice(1), user, '18')).toThrow()
  expect(() => snapshotFromLines(lines.filter(r=>r.text!=='1702'), user, '18')).toThrow()
  expect(() => snapshotFromLines([...lines, lines[4]], user, '18')).toThrow()
})
it('高级接口失败时本人当前分、年度、历史最高、排名分别取自对应来源，保留评价，过滤敏感字段', async () => {
  const request = vi.fn(async path => {
    if (path === '/user/get_userinfo') return user
    if (path === '/User/get_tags') return [{ ename: '控制严密', count: '3', extra: 'secret' }]
    if (path === '/User/getUserScores') return [{ dateline: '20260802', postscore: '1640' }]
    throw new Error('102')
  })
  const result = await fetchOwnProfile(provider, request, async () => saved)
  expect(result.details).toMatchObject({
    score: 1600, peak: 1702, annualScore: 1662, rank: 12345, snapshotDate: saved.date,
    nickname: '小球', blade: '测试 A', tags: [{ name: '控制严密', count: 3 }]
  })
  expect(result.scores.peak).toBe(1640)
  expect(JSON.stringify(result)).not.toMatch(/secret|password|mobile|email/)
  expect(request).toHaveBeenCalledWith('/user/get_userinfo', { method: 'POST', form: {}, headers: { token: 'secret', user_id: '18' } })
})
it('优先使用在线主页返回的年度、历史最高和排名，不将本地记录当作当前积分', async () => {
  const result = await fetchOwnProfile(provider, async path => {
    if (path.includes('profile')) return { uid: '18', maxScoreTheYear: '1670', maxscore: '1710', rank: '8765' }
    throw new Error('unavailable')
  }, async () => saved)
  expect(result.details).toMatchObject({ annualScore: 1670, peak: 1710, rank: 8765, score: null })
  expect(result.details.snapshotDate).toBeUndefined()
})
it('同一天两场比赛分别保留在趋势图，分数不同时不推断当日最终分', () => {
  const scores = summarizeScores([{dateline:'20260728',postscore:1545},{dateline:'20260728',postscore:1555}], '18')
  expect(scores.trend).toHaveLength(2)
  expect(scores.recent[0].score).toBeNull()
})
