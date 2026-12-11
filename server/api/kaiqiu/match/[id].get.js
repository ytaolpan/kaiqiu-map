// server/api/kaiqiu/match/[id].get.js
import { fetchKaiqiu } from '../../../utils/upstream.js'
import { createCache } from '../../../utils/cache.js'
import { normalizeMatchDetail } from '../../../utils/matchNormalizer.js'

const detailCache = createCache({ max: 300 })

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!/^\d+$/.test(String(id))) {
    throw createError({ status: 400, message: 'id 必须为数字' })
  }
  try {
    const data = await detailCache.swr(`detail:${id}`, 30 * 60 * 1000, async () => {
      const d = await fetchKaiqiu('/enter/detail', {
        params: { id, lat: 30.2084, lng: 120.2120 }
      })
      return normalizeMatchDetail(d)
    })
    return { ok: true, data }
  } catch (e) {
    return { ok: false, error: `赛事详情获取失败：${e.message}` }
  }
})
