import { describe, expect, it, vi } from 'vitest'
import { fetchPlayerProfile } from '../server/utils/ownProfile.js'
import { normalizeMemberList } from '../server/utils/matchNormalizer.js'

const account = { userId: '17', token: 'private', displayName: '登录者' }
const provider = () => ({ getAuth: vi.fn(async () => account), invalidate: vi.fn() })
const match = { uid: 21, eventid: 304, title: '秋季赛', city: '成都', dateline: '20261002', postscore: 1452 }

describe('参赛选手主页', () => {
  it('仅用目标 UID 查询，鉴权始终用本人账号，不读取本人资料', async () => {
    const fetch = vi.fn(async path => {
      if (path === '/User/getUserScores') return [{ ...match, location: 'secret' }]
      if (path === '/User/adv_profile') return {
        uid: '21', realname: '甲', username: '球友', sex: 1, maxscore: 1610, maxScoreTheYear: 1500,
        qiupai: '底板 A', mobile: 'secret', image: 'https://other.example/avatar.jpg'
      }
      if (path === '/User/get_tags') return [{ ename: '发球好', count: '5', token: 'private' }]
      throw new Error('不应有其他请求')
    })
    const result = await fetchPlayerProfile(provider(), '21', fetch)
    expect(fetch).toHaveBeenCalledTimes(3)
    for (const [, opts] of fetch.mock.calls) {
      expect(opts.params.uid).toBe('21')
      expect(opts.headers).toEqual({ token: 'private', user_id: '17' })
    }
    expect(result).toMatchObject({
      uid: '21', name: '甲', details: {
        nickname: '球友', sex: '男', peak: 1610, annualScore: 1500, blade: '底板 A',
        tags: [{ name: '发球好', count: 5 }]
      },
      scores: { trend: [{ date: '20261002', city: '成都', eventid: '304', score: 1452 }] }
    })
    expect(JSON.stringify(result)).not.toMatch(/secret|private|登录者|mobile|other.example|snapshot/)
  })

  it('资料受限时保留积分记录，同日不同场次分开显示，不用本人昵称或记录最高分填充', async () => {
    const data = await fetchPlayerProfile(provider(), '21', async path => {
      if (path.endsWith('Scores')) return [match, { ...match, eventid: '305', postscore: 1468 }]
      throw new Error('102')
    })
    expect(data.name).toBe('')
    expect(data.details).toBeNull()
    expect(data.scores.trend.map(r => r.eventid)).toEqual(['304', '305'])
    expect(data.scores.recent[0].score).toBeNull()
  })

  it('不展示归属不明、账号不一致或完全失败的记录', async () => {
    for (const uid of [undefined, 17]) {
      const fetch = async path => {
        if (path.endsWith('Scores')) return [{ ...match, uid }]
        if (path.endsWith('tags')) return [{ uid: '17', ename: '其他人', count: 1 }]
        return { uid: '17', username: '登录者' }
      }
      await expect(fetchPlayerProfile(provider(), '21', fetch)).rejects.toThrow('无法读取选手资料')
    }
  })

  it('空积分与读取失败区分，重新登录后核对账号', async () => {
    const p = provider()
    const fetch = vi.fn(async path => {
      if (path.endsWith('Scores')) return []
      throw new Error('请登录')
    })
    const data = await fetchPlayerProfile(p, '21', fetch)
    expect(data.scores.trend).toEqual([])
    expect(p.invalidate).toHaveBeenCalledWith(account.token)
    const changed = provider()
    changed.getAuth.mockResolvedValueOnce(account).mockResolvedValue({ userId: '99' })
    await expect(fetchPlayerProfile(changed, '21', fetch)).rejects.toThrow('账号发生变化')
  })

  it('无效编号、队伍编号和空编号均不查资料', async () => {
    const p = provider()
    for (const uid of [0, '0', '', 'abc', ' 21', '12/34', ['21'], null]) {
      await expect(fetchPlayerProfile(p, uid)).rejects.toThrow('编号无效')
    }
    expect(p.getAuth).not.toHaveBeenCalled()
  })

  it('名单仅补充不同于姓名的昵称，过滤邮箱和手机号', () => {
    const list = ['小球', '甲', '12345678901', 'a@example.org'].map(username => ({ realname: '甲', username }))
    expect(normalizeMemberList({ list }).map(m => m.nickname)).toEqual(['小球', undefined, undefined, undefined])
  })
})
