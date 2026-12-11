import { describe, it, expect, vi } from 'vitest'
import { fetchPlayerScores, fetchAuthenticatedPlayerScores, describePlayerScoreError } from '../server/utils/playerScores.js'
import { UpstreamError } from '../server/utils/upstream.js'

describe('describePlayerScoreError', () => {
  it('区分上游登录、响应格式和业务错误，同时不泄露原始敏感信息', () => {
    expect(describePlayerScoreError(new UpstreamError('上游业务错误：请登录后操作', { status: 200, code: 401 }))).toBe('开球网要求登录（业务码 401）')
    expect(describePlayerScoreError(new Error('选手积分数据格式错误'))).toBe('开球网返回的积分数据格式不符合预期')
    expect(describePlayerScoreError(new UpstreamError('上游业务错误：secret-token', { status: 200, code: 123 }))).toBe('开球网接口拒绝请求（业务码 123）')
    expect(describePlayerScoreError(new UpstreamError('上游业务错误：内部错误请与管理员联系，错误码 102', { status: 200, code: 0 }))).toBe('开球网接口返回内部错误（错误码 102）')
    expect(describePlayerScoreError(new Error('secret-token'))).toBe('选手积分获取失败，请稍后重试')
  })
})

describe('fetchPlayerScores', () => {
  it('取无序积分走势中最新日期的赛后积分', async () => {
    const fetchFn = vi.fn().mockResolvedValue([{ dateline: '20260102', postscore: '1834' }, { dateline: '20250101', postscore: '2050' }])
    expect(await fetchPlayerScores('42', fetchFn)).toEqual({ currentScore: 1834, scoreDate: '20260102' })
    expect(fetchFn).toHaveBeenCalledWith('/User/getUserScores', { params: { uid: '42' } })
  })
  it('最新一天有多个不同赛后积分时不猜测', async () => {
    const fetchFn = vi.fn().mockResolvedValue([{ dateline: '20260102', postscore: '1834' }, { dateline: '20260102', postscore: '1839' }])
    expect(await fetchPlayerScores('42', fetchFn)).toEqual({ currentScore: null, scoreDate: '20260102' })
  })
  it('最新积分为空、无效或没有记录时显示暂无', async () => {
    expect(await fetchPlayerScores('42', vi.fn().mockResolvedValue([{ dateline: '20260101', postscore: '1800' }, { dateline: '20260102', postscore: '' }]))).toEqual({ currentScore: null, scoreDate: '20260102' })
    expect(await fetchPlayerScores('42', vi.fn().mockResolvedValue([]))).toEqual({ currentScore: null, scoreDate: null })
  })
  it('不能识别日期的记录不当作可靠结果', async () => {
    await expect(fetchPlayerScores('42', vi.fn().mockResolvedValue([{ dateline: 'unknown', postscore: 1800 }]))).rejects.toThrow('格式错误')
  })
  it('拒绝缺少积分字段的异常上游响应', async () => {
    await expect(fetchPlayerScores('42', vi.fn().mockResolvedValue({}))).rejects.toThrow('格式错误')
  })
  it('拒绝无效用户 ID', async () => {
    const fetchFn = vi.fn()
    await expect(fetchPlayerScores('../42', fetchFn)).rejects.toThrow('用户 ID')
    expect(fetchFn).not.toHaveBeenCalled()
  })
  it('选手详情携带登录信息，登录过期时重试一次', async () => {
    const provider = { getAuth: vi.fn().mockResolvedValue({ token: 'tk', userId: '42' }), invalidate: vi.fn() }
    const fetchFn = vi.fn().mockRejectedValueOnce(new Error('上游业务错误：请登录后操作')).mockResolvedValueOnce([{ dateline: '20260102', postscore: '1834' }])
    expect(await fetchAuthenticatedPlayerScores('42', provider, fetchFn)).toEqual({ currentScore: 1834, scoreDate: '20260102' })
    expect(fetchFn).toHaveBeenCalledTimes(2)
    expect(fetchFn).toHaveBeenLastCalledWith('/User/getUserScores', { params: { uid: '42' }, headers: { token: 'tk', user_id: '42' } })
    expect(provider.invalidate).toHaveBeenCalledOnce()
  })
  it('上游错误向调用方传播', async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error('超时'))
    await expect(fetchPlayerScores('42', fetchFn)).rejects.toThrow('超时')
  })
})
