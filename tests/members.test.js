import { describe, it, expect, vi } from 'vitest'
import { fetchMemberList, isAuthError } from '../server/utils/kaiqiuMembers.js'
import { UpstreamError } from '../server/utils/upstream.js'

const makeProvider = (auth = { token: 'tk', userId: '42' }) => ({
  getAuth: vi.fn(async () => auth),
  invalidate: vi.fn()
})

describe('isAuthError', () => {
  it('识别未登录/无权限文案', () => {
    expect(isAuthError(new UpstreamError('上游业务错误：您还未登录，无此操作权限'))).toBe(true)
    expect(isAuthError(new UpstreamError('上游业务错误：账户不正确'))).toBe(false)
    expect(isAuthError(null)).toBe(false)
  })
})

describe('fetchMemberList', () => {
  it('携带 token/user_id 头请求上游名单接口', async () => {
    const provider = makeProvider()
    const fetchFn = vi.fn(async () => ({ list: [] }))
    await fetchMemberList({ id: '7034638', matchId: '116260', provider, fetchFn })
    expect(fetchFn).toHaveBeenCalledWith('/enter/get_member_detail', {
      params: { id: '7034638', match_id: '116260' },
      headers: { token: 'tk', user_id: '42' }
    })
  })

  it('userId 为空时只带 token 头', async () => {
    const provider = makeProvider({ token: 'tk', userId: '' })
    const fetchFn = vi.fn(async () => ({ list: [] }))
    await fetchMemberList({ id: '1', matchId: '2', provider, fetchFn })
    expect(fetchFn.mock.calls[0][1].headers).toEqual({ token: 'tk' })
  })

  it('未登录错误 → invalidate 并重试一次后成功', async () => {
    const provider = makeProvider()
    const fetchFn = vi.fn()
      .mockRejectedValueOnce(new UpstreamError('上游业务错误：您还未登录，无此操作权限'))
      .mockResolvedValueOnce({ list: [{ uid: '1' }] })
    const data = await fetchMemberList({ id: '1', matchId: '2', provider, fetchFn })
    expect(data).toEqual({ list: [{ uid: '1' }] })
    expect(provider.invalidate).toHaveBeenCalledTimes(1)
    expect(provider.getAuth).toHaveBeenCalledTimes(2)
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('非认证错误不重试，直接上抛', async () => {
    const provider = makeProvider()
    const fetchFn = vi.fn().mockRejectedValue(new UpstreamError('上游 HTTP 500'))
    await expect(fetchMemberList({ id: '1', matchId: '2', provider, fetchFn })).rejects.toThrow('上游 HTTP 500')
    expect(provider.invalidate).not.toHaveBeenCalled()
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('重试后仍失败则上抛第二次错误（不再循环）', async () => {
    const provider = makeProvider()
    const fetchFn = vi.fn()
      .mockRejectedValueOnce(new UpstreamError('您还未登录'))
      .mockRejectedValueOnce(new UpstreamError('您还未登录'))
    await expect(fetchMemberList({ id: '1', matchId: '2', provider, fetchFn })).rejects.toThrow('您还未登录')
    expect(fetchFn).toHaveBeenCalledTimes(2)
    expect(provider.invalidate).toHaveBeenCalledTimes(1)
  })
})
