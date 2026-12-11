import { createCache } from '../../utils/cache.js'
import { describePlayerScoreError, fetchAuthenticatedPlayerScores } from '../../utils/playerScores.js'
import { getKaiqiuAuthProvider } from '../../utils/sharedKaiqiuAuth.js'
import { createFreshScoreCache, createPendingLimit } from '../../utils/playerScoreLimit.js'

const cache = createCache({ max: 1000 })
const SCORE_TTL_MS = 5 * 60 * 1000
const getFreshScore = createFreshScoreCache(cache, SCORE_TTL_MS)
const limitPending = createPendingLimit(20)

export default defineEventHandler(async (event) => {
  const uid = getQuery(event).uid
  if (typeof uid !== 'string' || !/^\d+$/.test(uid)) {
    throw createError({ status: 400, message: '用户 ID 必须为数字' })
  }
  try {
    const data = await getFreshScore(`player:${uid}`, () => limitPending(() => fetchAuthenticatedPlayerScores(uid, getKaiqiuAuthProvider(useRuntimeConfig()))))
    return { ok: true, data }
  } catch (error) {
    return { ok: false, error: describePlayerScoreError(error) }
  }
})
