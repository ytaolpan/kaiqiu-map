import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  createAuthProvider, loginKaiqiu, buildAuthHeaders, AUTH_TTL_MS
} from '../server/utils/kaiqiuAuth.js'
import { KAIQIU_BASE } from '../server/utils/upstream.js'

const identity = (fn) => fn()
const jsonResponse = (payload) => new Response(JSON.stringify(payload), {
  status: 200, headers: { 'content-type': 'application/json' }
})

beforeEach(() => { vi.stubGlobal('fetch', vi.fn()) })
afterEach(() => { vi.unstubAllGlobals() })

describe('createAuthProvider', () => {
  it('缓存有效期内复用 token，不重复登录', async () => {
    const login = vi.fn(async () => ({ token: 't1', userId: '1' }))
    const p = createAuthProvider({ login })
    expect((await p.getAuth()).token).toBe('t1')
    expect((await p.getAuth()).token).toBe('t1')
    expect(login).toHaveBeenCalledTimes(1)
  })

  it('并发调用只登录一次（单飞）', async () => {
    const login = vi.fn(async () => ({ token: 't1', userId: '1' }))
    const p = createAuthProvider({ login })
    const results = await Promise.all([p.getAuth(), p.getAuth(), p.getAuth()])
    expect(login).toHaveBeenCalledTimes(1)
    expect(results.map((r) => r.token)).toEqual(['t1', 't1', 't1'])
  })

  it('TTL 过期后重新登录', async () => {
    let t = 0
    const login = vi.fn(async () => ({ token: `t${login.mock.calls.length}`, userId: '1' }))
    const p = createAuthProvider({ login, ttlMs: 1000, now: () => t })
    await p.getAuth()
    t = 999
    await p.getAuth()
    expect(login).toHaveBeenCalledTimes(1)
    t = 1000
    expect((await p.getAuth()).token).toBe('t2')
    expect(login).toHaveBeenCalledTimes(2)
  })

  it('invalidate 后重新登录', async () => {
    const login = vi.fn(async () => ({ token: `t${login.mock.calls.length}`, userId: '1' }))
    const p = createAuthProvider({ login })
    await p.getAuth()
    p.invalidate()
    expect((await p.getAuth()).token).toBe('t2')
  })

  it('旧 token 的并发失败不会清除正在刷新的登录', async () => {
    let resolveLogin
    const login = vi.fn().mockResolvedValueOnce({ token: 'old', userId: '1' })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveLogin = resolve }))
    const provider = createAuthProvider({ login })
    await provider.getAuth()
    provider.invalidate('old')
    const first = provider.getAuth()
    provider.invalidate('old')
    const second = provider.getAuth()
    resolveLogin({ token: 'new', userId: '1' })
    expect(await Promise.all([first, second])).toEqual([{ token: 'new', userId: '1' }, { token: 'new', userId: '1' }])
    expect(login).toHaveBeenCalledTimes(2)
  })

  it('失效前开始的登录不能返回已经失效的账号', async () => {
    let finishOld
    const login = vi.fn().mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
      .mockResolvedValueOnce({ token: 'new', userId: '2' })
    const provider = createAuthProvider({ login })
    const oldRequest = provider.getAuth()
    provider.invalidate()
    expect((await provider.getAuth()).userId).toBe('2')
    finishOld({ token: 'old', userId: '1' })
    expect((await oldRequest).userId).toBe('2')
  })

  it('登录失败向上抛且不缓存，下次可重试成功', async () => {
    const login = vi.fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ token: 'ok', userId: '' })
    const p = createAuthProvider({ login })
    await expect(p.getAuth()).rejects.toThrow('boom')
    expect((await p.getAuth()).token).toBe('ok')
    expect(login).toHaveBeenCalledTimes(2)
  })
})

describe('loginKaiqiu', () => {
  it('POST /user/login（form-urlencoded）并解析 token/user_id', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 1, data: { userinfo: { token: 'tk', user_id: '42' } } }))
    const auth = await loginKaiqiu({ account: 'a', password: 'p', openId: 'o' }, identity)
    expect(auth).toEqual({ token: 'tk', userId: '42' })
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe(`${KAIQIU_BASE}/user/login`)
    expect(init.method).toBe('POST')
    expect(init.body).toBe('account=a&password=p&open_id=o')
  })

  it('openId 为空时省略该字段', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 1, data: { userinfo: { token: 'tk' } } }))
    await loginKaiqiu({ account: 'a', password: 'p', openId: '' }, identity)
    expect(fetch.mock.calls[0][1].body).toBe('account=a&password=p')
  })

  it('缺少账号或密码时抛出可读的配置错误', async () => {
    await expect(loginKaiqiu({ account: '', password: 'p' }, identity))
      .rejects.toThrow('未配置开球网账号')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('上游返回 code=0 时抛出含上游 msg 的错误', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 0, msg: '账户不正确', data: null }))
    await expect(loginKaiqiu({ account: 'a', password: 'bad', openId: '' }, identity))
      .rejects.toThrow('账户不正确')
  })

  it('登录成功但响应缺少 token 时抛错', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 1, data: { userinfo: {} } }))
    await expect(loginKaiqiu({ account: 'a', password: 'p' }, identity))
      .rejects.toThrow('token')
  })
})

describe('buildAuthHeaders', () => {
  it('有 userId 时带两枚头，无 userId 时只带 token', () => {
    expect(buildAuthHeaders({ token: 'tk', userId: '42' })).toEqual({ token: 'tk', user_id: '42' })
    expect(buildAuthHeaders({ token: 'tk', userId: '' })).toEqual({ token: 'tk' })
    expect(buildAuthHeaders(null)).toEqual({})
  })
  it('AUTH_TTL_MS 为 25 分钟', () => {
    expect(AUTH_TTL_MS).toBe(25 * 60 * 1000)
  })
})
