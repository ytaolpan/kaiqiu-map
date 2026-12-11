import { fetchKaiqiu, UpstreamError } from './upstream.js'
import { buildAuthHeaders } from './kaiqiuAuth.js'
import { isAuthError } from './kaiqiuMembers.js'

export function describePlayerScoreError(error) {
  if (error?.name === 'MissingAuthConfigError') return '未配置开球网登录信息'
  if (error?.message === '选手积分数据格式错误') return '开球网返回的积分数据格式不符合预期'
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return '开球网请求超时'
  if (error instanceof UpstreamError) {
    const code = Number(error.code)
    const suffix = error.code != null && Number.isSafeInteger(code) ? `（业务码 ${code}）` : ''
    if (isAuthError(error)) return `开球网要求登录${suffix}`
    if (suffix) {
      const isInternal102 = /内部错误.*错误码\s*[:：]?\s*102\b/.test(error.message)
      if (isInternal102) return '开球网接口返回内部错误（错误码 102）'
      return `开球网接口拒绝请求${suffix}`
    }
    if (error.status >= 400 && error.status <= 599) return `开球网接口返回 HTTP ${error.status}`
    return '开球网接口返回异常数据'
  }
  return '选手积分获取失败，请稍后重试'
}

function scoreOrNull(value) {
  if (value == null || String(value).trim() === '') return null
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : null
}

export async function fetchPlayerScores(uid, fetchFn = fetchKaiqiu) {
  if (!/^\d+$/.test(String(uid ?? ''))) throw new Error('用户 ID 必须为数字')
  const data = await fetchFn('/User/getUserScores', { params: { uid: String(uid) } })
  if (!Array.isArray(data) || data.some((row) => !row || !/^\d{8}$/.test(String(row.dateline)))) {
    throw new Error('选手积分数据格式错误')
  }
  if (!data.length) return { currentScore: null, scoreDate: null }
  const scoreDate = data.reduce((latest, row) => String(row.dateline) > latest ? String(row.dateline) : latest, '')
  const scores = data.filter((row) => String(row.dateline) === scoreDate).map((row) => scoreOrNull(row.postscore))
  const firstScore = scores[0]
  const currentScore = firstScore !== null && scores.every((score) => score === firstScore) ? firstScore : null
  return { currentScore, scoreDate }
}

export async function fetchAuthenticatedPlayerScores(uid, provider, fetchFn = fetchKaiqiu) {
  let token
  const attempt = async () => {
    const auth = await provider.getAuth()
    token = auth.token
    return fetchPlayerScores(uid, (path, opts) => fetchFn(path, { ...opts, headers: buildAuthHeaders(auth) }))
  }
  try {
    return await attempt()
  } catch (error) {
    if (!isAuthError(error)) throw error
    provider.invalidate(token)
    return attempt()
  }
}
