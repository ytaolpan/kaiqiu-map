// server/api/kaiqiu/members.get.js
import { createCache } from '../../utils/cache.js'
import { getKaiqiuAuthProvider } from '../../utils/sharedKaiqiuAuth.js'
import { fetchMemberList } from '../../utils/kaiqiuMembers.js'
import { normalizeMemberList } from '../../utils/matchNormalizer.js'

const membersCache = createCache({ max: 300 })
export default defineEventHandler(async (event) => {
  const q = getQuery(event)
  const id = String(q.id ?? '')
  const eventid = String(q.eventid ?? '')
  if (!/^\d+$/.test(id) || !/^\d+$/.test(eventid)) {
    throw createError({ status: 400, message: 'id/eventid 必须为数字' })
  }
  try {
    const data = await membersCache.swr(`members:${eventid}:${id}`, 5 * 60 * 1000, async () => {
      const raw = await fetchMemberList({ id, matchId: eventid, provider: getKaiqiuAuthProvider(useRuntimeConfig()) })
      return { members: normalizeMemberList(raw) }
    })
    return { ok: true, data }
  } catch (e) {
    return { ok: false, error: `参赛名单获取失败：${e.message}` }
  }
})
