import { requireLocalAccountAccess } from '../../utils/localAccount.js'
import { getKaiqiuAuthProvider } from '../../utils/sharedKaiqiuAuth.js'
import { fetchOwnEvents } from '../../utils/ownEvents.js'

export default defineEventHandler(async (event) => {
  requireLocalAccountAccess(event)
  const page = getQuery(event).page ?? '1'
  if (typeof page !== 'string' || !/^[1-9]\d{0,5}$/.test(page)) {
    throw createError({ status: 400, message: '页码无效' })
  }
  try {
    const provider = getKaiqiuAuthProvider(useRuntimeConfig())
    return { ok: true, data: await fetchOwnEvents(provider, Number(page)) }
  } catch {
    return { ok: false, error: '无法读取本人参赛记录，请稍后重试。' }
  }
})
