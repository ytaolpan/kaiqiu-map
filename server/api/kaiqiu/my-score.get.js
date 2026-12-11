import { getRequestHeader, getRequestIP, setResponseHeader } from 'h3'
import { createCache } from '../../utils/cache.js'
import { isLocalSameOrigin } from '../../utils/localAccess.js'
import { getKaiqiuAuthProvider } from '../../utils/sharedKaiqiuAuth.js'
import { fetchOwnScore } from '../../utils/ownScore.js'
import { createFreshScoreCache, createPendingLimit } from '../../utils/playerScoreLimit.js'

const getCachedScore = createFreshScoreCache(createCache({ max: 5 }), 5 * 60 * 1000)
const limitPending = createPendingLimit(3)

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  if (!isLocalSameOrigin({
    ip: getRequestIP(event),
    host: getRequestHeader(event, 'host'),
    origin: getRequestHeader(event, 'origin'),
    fetchSite: getRequestHeader(event, 'sec-fetch-site'),
    forwardedFor: getRequestHeader(event, 'x-forwarded-for'),
    development: import.meta.dev
  })) throw createError({ status: 403, message: '仅允许本机同源访问' })
  try {
    const provider = getKaiqiuAuthProvider(useRuntimeConfig())
    const auth = await provider.getAuth()
    const uid = String(auth?.userId ?? '')
    if (!/^\d+$/.test(uid) || /^0+$/.test(uid)) throw new Error('无法识别登录账号')
    const data = await getCachedScore(uid, () => limitPending(async () => {
      const score = await fetchOwnScore(provider)
      if (score.uid !== uid) throw new Error('登录账号发生变化')
      return score
    }))
    const currentAuth = await provider.getAuth()
    if (String(currentAuth?.userId ?? '') !== uid) throw new Error('登录账号发生变化')
    return { ok: true, data }
  } catch {
    return { ok: false, error: '无法获取登录账号的积分，请手动输入当前积分' }
  }
})
