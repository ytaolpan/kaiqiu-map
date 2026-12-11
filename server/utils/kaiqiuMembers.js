// server/utils/kaiqiuMembers.js
import { fetchKaiqiu } from './upstream.js'
import { buildAuthHeaders } from './kaiqiuAuth.js'

const MEMBER_PATH = '/enter/get_member_detail'

export function isAuthError(error) {
  const msg = String(error?.message ?? '')
  return msg.includes('未登录') || msg.includes('请登录') || msg.includes('无此操作权限')
}

/**
 * 拉取某比赛组参赛名单；遇"未登录"失效 token 并重试一次（不循环）。
 * @param {{id: string, matchId: string, provider: {getAuth: Function, invalidate: Function}, fetchFn?: Function}} opts
 */
export async function fetchMemberList({ id, matchId, provider, fetchFn = fetchKaiqiu }) {
  let token
  async function attempt() {
    const auth = await provider.getAuth()
    token = auth.token
    return fetchFn(MEMBER_PATH, {
      params: { id, match_id: matchId },
      headers: buildAuthHeaders(auth)
    })
  }
  try {
    return await attempt()
  } catch (error) {
    if (!isAuthError(error)) throw error
    provider.invalidate(token)
    return await attempt()
  }
}
