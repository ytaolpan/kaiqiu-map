// server/api/kaiqiu/matches.get.js
import { parseCoordinates } from '#shared/coordinates.js'
import { fetchKaiqiu } from '../../utils/upstream.js'
import { createCache } from '../../utils/cache.js'
import { normalizeMatchPage } from '../../utils/matchNormalizer.js'

const matchesCache = createCache({ max: 300 })

export default defineEventHandler(async (event) => {
  const q = getQuery(event)
  const coordinates = parseCoordinates(q.lat, q.lng)
  const page = Math.max(1, Math.floor(Number(q.page) || 1))
  const city = String(q.city ?? '').trim()
  if (!coordinates) {
    throw createError({ status: 400, message: 'lat/lng 必须为有效范围内的数字' })
  }
  const { lat, lng } = coordinates
  // key 必须含坐标：juli（距离）由上游按坐标计算
  const key = `matches:${lat.toFixed(4)},${lng.toFixed(4)}:${city}:${page}`
  try {
    const data = await matchesCache.swr(key, 5 * 60 * 1000, async () => {
      const d = await fetchKaiqiu('/match/lists', {
        method: 'POST',
        form: { lat: String(lat), lng: String(lng), city, sort: '2', page: String(page) }
      })
      return normalizeMatchPage(d, page)
    })
    return { ok: true, data }
  } catch (e) {
    return { ok: false, error: `赛事列表获取失败：${e.message}` }
  }
})
