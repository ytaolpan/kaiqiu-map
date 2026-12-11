// server/api/kaiqiu/city.get.js
import { parseCoordinates } from '#shared/coordinates.js'
import { fetchKaiqiu } from '../../utils/upstream.js'
import { createCache } from '../../utils/cache.js'

const cityCache = createCache({ max: 200 })

export default defineEventHandler(async (event) => {
  const q = getQuery(event)
  const coordinates = parseCoordinates(q.lat, q.lng)
  if (!coordinates) {
    throw createError({ status: 400, message: 'lat/lng 必须为有效范围内的数字' })
  }
  const { lat, lng } = coordinates
  try {
    const data = await cityCache.swr(
      `city:${lat.toFixed(2)},${lng.toFixed(2)}`,
      24 * 60 * 60 * 1000,
      async () => {
        const d = await fetchKaiqiu('/publicc/GetCurrentcity', { params: { lat, lng } })
        return { city: d?.name ?? null, cityId: d?.id != null ? String(d.id) : null }
      }
    )
    return { ok: true, data }
  } catch {
    // spec §8：城市反解失败 → 降级为 null，前端警告后继续用坐标查询
    return { ok: true, data: { city: null, cityId: null } }
  }
})
