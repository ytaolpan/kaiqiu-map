// server/utils/kaiqiuAuth.js
import { fetchKaiqiu, UpstreamError } from './upstream.js'

export const AUTH_TTL_MS = 25 * 60 * 1000

export class MissingAuthConfigError extends UpstreamError {
  constructor(message = '未配置开球网账号：请在 .env 中填写 KAIQIU_ACCOUNT 与 KAIQIU_PASSWORD') {
    super(message)
    this.name = 'MissingAuthConfigError'
  }
}

/** 认证头：kaiqiu-pc 实测用 token + user_id 两枚请求头 */
export function buildAuthHeaders(auth) {
  if (!auth?.token) return {}
  return auth.userId ? { token: auth.token, user_id: auth.userId } : { token: auth.token }
}

/**
 * token 缓存：TTL + 并发单飞 + 失效重登。
 * @param {{login: () => Promise<{token:string,userId:string}>, ttlMs?: number, now?: () => number}} opts
 */
export function createAuthProvider({ login, ttlMs = AUTH_TTL_MS, now = Date.now }) {
  let cached = null
  let inflight = null
  let generation = 0

  function invalidate(expectedToken) {
    if (expectedToken && cached?.token !== expectedToken) return
    cached = null
    inflight = null
    generation += 1
  }

  async function getAuth() {
    if (cached && now() < cached.expiresAt) return cached
    if (inflight) {
      const gen = generation
      const auth = await inflight
      return gen === generation ? auth : getAuth()
    }
    const gen = generation
    const pending = (async () => {
      const auth = await login()
      if (gen === generation) {
        cached = { token: auth.token, userId: auth.userId || '', expiresAt: now() + ttlMs }
        if (auth.displayName) cached.displayName = auth.displayName
      }
      return auth
    })()
    inflight = pending
    try {
      const auth = await pending
      return gen === generation ? auth : getAuth()
    } finally {
      if (gen === generation) inflight = null
    }
  }

  return { getAuth, invalidate }
}

/**
 * 静默登录：POST /user/login（form-urlencoded），读 data.userinfo.token。
 * @param {{account:string, password:string, openId?:string}} config
 * @param {(fn: () => Promise<any>) => Promise<any>} [limiterFn] 测试注入 identity
 */
export async function loginKaiqiu(config, limiterFn) {
  if (!config?.account || !config?.password) throw new MissingAuthConfigError()
  const form = { account: config.account, password: config.password }
  if (config.openId) form.open_id = config.openId
  const data = await fetchKaiqiu('/user/login', { method: 'POST', form }, limiterFn)
  const userinfo = data?.userinfo
  if (!userinfo?.token) throw new UpstreamError('开球网登录失败：响应中缺少 token')
  const name = typeof userinfo.username === 'string' ? userinfo.username.trim() : ''
  return {
    token: String(userinfo.token),
    ...(name && !/@|\d{7}/.test(name) ? { displayName: name } : {}),
    userId: String(userinfo.user_id ?? userinfo.id ?? '')
  }
}
