import { requireLocalAccountAccess } from '../../utils/localAccount.js'
import { getKaiqiuAuthProvider } from '../../utils/sharedKaiqiuAuth.js'
import { fetchPlayerProfile } from '../../utils/ownProfile.js'
import { createPendingLimit } from '../../utils/playerScoreLimit.js'

const limit = createPendingLimit(5)
const pending = new Map()

export default defineEventHandler(async (event) => {
  requireLocalAccountAccess(event)
  const { uid } = getQuery(event)
  if (typeof uid !== 'string' || !/^[1-9]\d{0,14}$/.test(uid)) {
    throw createError({ status: 400, message: '选手编号无效' })
  }
  try {
    if (!pending.has(uid)) {
      const provider = getKaiqiuAuthProvider(useRuntimeConfig())
      pending.set(uid, limit(() => fetchPlayerProfile(provider, uid)).finally(() => pending.delete(uid)))
    }
    return { ok: true, data: await pending.get(uid) }
  } catch {
    return { ok: false, error: '选手资料读取失败，请检查网络或稍后重试。' }
  }
})
