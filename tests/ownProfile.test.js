import { describe, expect, it, vi } from 'vitest'
import { createAuthProvider, loginKaiqiu } from '../server/utils/kaiqiuAuth.js'
import { fetchOwnProfile, normalizeProfile, summarizeScores } from '../server/utils/ownProfile.js'

const auth = { userId: '42', token: 'private', displayName: '小球' }
const provider = () => createAuthProvider({ login: async () => auth })

describe('个人信息', () => {
  it('从登录态取本人 UID，仅返回展示字段，保留零胜场', async () => {
    const fetch = vi.fn(async (path) => path.includes('Scores') ? [] : {
      uid: 42, username: '球友', mobile: 'secret', token: 'private', province: '北京', city: '北京',
      win: '0', lose: '', score: '1400', maxscore: '未知', maxScoreTheYear: '1390', rank: '321'
    })
    const data = await fetchOwnProfile(provider(), fetch)
    expect(data).toMatchObject({ uid: '42', name: '球友', details: {
      region: '北京', wins: 0, losses: null, score: 1400, peak: null, annualScore: 1390, rank: 321
    }, scores: { peak: null, recent: [] } })
    expect(JSON.stringify(data)).not.toMatch(/private|secret|token|mobile/)
    expect(fetch).toHaveBeenCalledWith('/User/adv_profile', { params: { uid: '42' }, headers: { token: 'private', user_id: '42' } })
  })

  it('上游资料失败时仍显示本人昵称、积分和日期', async () => {
    const p = provider()
    await p.getAuth()
    const data = await fetchOwnProfile(p, async (path) => {
      if (path.includes('profile')) throw new Error('secret')
      return [{ uid: '42', dateline: '20261003', postscore: '1500', title: ' 秋季赛 ', location: 'secret' }]
    })
    expect(data).toMatchObject({ uid: '42', name: '小球', details: null, scores: {
      peak: 1500, recent: [{ date: '20261003', title: '秋季赛', score: 1500 }], eventScores: {}
    } })
  })

  it('积分异常不影响基本资料，拒绝串号', async () => {
    const data = await fetchOwnProfile(provider(), async path => path.includes('Scores') ? [{}] : { uid: 42 })
    expect(data.scores).toBeNull()
    expect(data.details).not.toBeNull()
    expect(() => normalizeProfile({ uid: 43 }, '42')).toThrow()
    expect(() => summarizeScores([{ uid: 12, dateline: '20260818' }], '42')).toThrow()
    const changed = { getAuth: vi.fn().mockResolvedValueOnce(auth).mockResolvedValue({ userId: '43' }) }
    const fetch = vi.fn()
    await expect(fetchOwnProfile(changed, fetch)).rejects.toThrow('账号发生变化')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('未登录时刷新令牌，失败仅重试一次', async () => {
    const fetch = vi.fn(async path => {
      if (path.includes('profile')) throw new Error('请登录')
      return []
    })
    const data = await fetchOwnProfile(provider(), fetch)
    expect(fetch.mock.calls.filter(([path]) => path === '/User/adv_profile')).toHaveLength(2)
    expect(data.details).toBeNull()
  })

  it('不把手机号、邮箱用作昵称', async () => {
    for (const username of ['12345678901', 'a@example.com', '小球']) {
      const login = await loginKaiqiu({ account: 'a', password: 'p' }, async () => ({ userinfo: { token: 'tk', username } }))
      expect(login.displayName).toBe(username === '小球' ? username : undefined)
    }
  })

  it('按比赛日倒排，同日分数冲突不猜测；记录内最高分包括较早的比赛', () => {
    const rows = Array.from({ length: 31 }, (_, i) => ({ dateline: String(20261001 + i), postscore: 1600 - i }))
    rows.push({ dateline: '20261031', postscore: 1900 })
    const data = summarizeScores(rows, '42')
    expect(data.recent).toHaveLength(30)
    expect(data.recent[0]).toMatchObject({ date: '20261031', score: null })
    expect(data.peak).toBe(1600)
  })
})
