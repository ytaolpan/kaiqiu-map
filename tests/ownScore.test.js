import { describe, it, expect, vi } from 'vitest'
import { fetchOwnScore } from '../server/utils/ownScore.js'

describe('fetchOwnScore', () => {
  it('使用当前登录账号的用户 ID 查询最新赛后积分', async () => {
    const provider = { getAuth: vi.fn().mockResolvedValue({ userId: '42' }) }
    const fetchScores = vi.fn().mockResolvedValue({ currentScore: 1500, scoreDate: '20261201' })
    expect(await fetchOwnScore(provider, fetchScores)).toEqual({ uid: '42', currentScore: 1500, scoreDate: '20261201' })
    expect(fetchScores).toHaveBeenCalledWith('42', provider)
  })
  it('没有有效的账号用户 ID 时明确报错，不猜测账号', async () => {
    const provider = { getAuth: vi.fn().mockResolvedValue({ userId: '' }) }
    const fetchScores = vi.fn()
    await expect(fetchOwnScore(provider, fetchScores)).rejects.toThrow('无法识别登录账号的用户 ID')
    expect(fetchScores).not.toHaveBeenCalled()
  })
  it('查询期间登录账号发生变化时不把旧账号分数当成本人积分', async () => {
    const provider = { getAuth: vi.fn().mockResolvedValueOnce({ userId: '42' }).mockResolvedValueOnce({ userId: '99' }) }
    await expect(fetchOwnScore(provider, vi.fn().mockResolvedValue({ currentScore: 1500, scoreDate: '20261201' }))).rejects.toThrow('登录账号发生变化')
  })
  it('没有积分记录时保留暂无状态', async () => {
    const provider = { getAuth: vi.fn().mockResolvedValue({ userId: '42' }) }
    expect(await fetchOwnScore(provider, vi.fn().mockResolvedValue({ currentScore: null, scoreDate: null }))).toEqual({ uid: '42', currentScore: null, scoreDate: null })
  })
})
