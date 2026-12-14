// app/composables/useMatches.js
import { mergeMatchesByEventId } from '#shared/matches.js'
import { runPool } from '#shared/concurrency.js'
import { advancePage, shouldStopPaging, MAX_PAGES } from '#shared/pagination.js'
import { createSequence } from '#shared/sequence.js'

export function useMatches() {
  const city = useState('kq:city', () => null)
  const matches = useState('kq:matches', () => [])
  const page = useState('kq:page', () => 0)
  const loading = useState('kq:loading', () => false)
  const exhausted = useState('kq:exhausted', () => false)
  const capped = useState('kq:capped', () => false)
  const error = useState('kq:error', () => '')
  const groupsByEvent = useState('kq:groups', () => ({}))
  const failedGroupIds = useState('kq:failed-groups', () => ({}))

  // 每个组合式实例一个令牌序列：并发/中断的搜索只让最新一次写状态
  const seq = createSequence()
  let lastCenter = null
  let groupQueue = Promise.resolve()
  let groupGeneration = 0
  const groupOwners = new Map()
  const activeGroups = new Set()
  let groupController = new AbortController()

  async function fetchCity(lat, lng, token) {
    try {
      const res = await $fetch('/api/kaiqiu/city', { params: { lat, lng } })
      if (!seq.isCurrent(token)) return null
      city.value = res?.data?.city ?? null
    } catch {
      if (!seq.isCurrent(token)) return null
      city.value = null
    }
    return city.value
  }

  /** 拉一页并合并；返回本页原始行数 */
  async function fetchPage(lat, lng, pageNum, cityName, token) {
    const res = await $fetch('/api/kaiqiu/matches', {
      params: { lat, lng, page: pageNum, city: cityName ?? '' }
    })
    if (!seq.isCurrent(token)) return [] // 已有更新的搜索，丢弃过期结果
    if (!res?.ok) throw new Error(res?.error || '赛事列表获取失败')
    const rows = res.data.matches || []
    matches.value = mergeMatchesByEventId(matches.value, rows)
    page.value = advancePage(page.value, pageNum)
    return rows
  }

  async function fetchRemaining(center, startPage, cityName, token) {
    for (let p = startPage; p <= MAX_PAGES; p += 1) {
      const before = matches.value.length
      const rows = await fetchPage(center.lat, center.lng, p, cityName, token)
      if (!seq.isCurrent(token)) return
      const newCount = matches.value.length - before
      if (shouldStopPaging(rows, newCount, p)) {
        capped.value = p >= MAX_PAGES && rows.length > 0 && newCount > 0
        exhausted.value = !capped.value
        return
      }
    }
  }

  /**
   * 主查询：重置 → 反解城市 → 顺序翻页直到真实末尾。
   * 上游列表不是按时间排序的（首页混推荐位，之后逐页日期更早），
   * 只拉前几页会漏掉最近的比赛，因此必须翻到末尾后由前端统一排序。
   */
  function invalidate() {
    seq.next()
    loading.value = false
    city.value = null
    matches.value = []
    page.value = 0
    exhausted.value = false
    capped.value = false
    error.value = ''
    lastCenter = null
    groupGeneration += 1
    groupController.abort()
    groupController = new AbortController()
    const queued = [...groupOwners.keys()]
    if (queued.length) {
      const updated = { ...groupsByEvent.value }
      for (const id of queued) {
        if (updated[id] === 'pending') delete updated[id]
        groupOwners.delete(id)
      }
      groupsByEvent.value = updated
    }
  }

  async function search(center) {
    invalidate()
    const token = seq.next()
    lastCenter = { lat: center.lat, lng: center.lng }
    loading.value = true
    error.value = ''
    matches.value = []
    page.value = 0
    exhausted.value = false
    capped.value = false
    try {
      const cityName = await fetchCity(center.lat, center.lng, token)
      if (!seq.isCurrent(token)) return
      await fetchRemaining(center, 1, cityName, token)
    } catch (e) {
      if (seq.isCurrent(token)) error.value = `查询失败：${e?.message || e}`
    } finally {
      if (seq.isCurrent(token)) loading.value = false
    }
  }

  async function retrySearch(center) {
    if (loading.value || !center) return
    if (!lastCenter || center.lat !== lastCenter.lat || center.lng !== lastCenter.lng || page.value === 0) {
      return search(center)
    }
    const token = seq.next()
    loading.value = true
    error.value = ''
    try {
      await fetchRemaining(center, page.value + 1, city.value, token)
    } catch (e) {
      if (seq.isCurrent(token)) error.value = `查询失败：${e?.message || e}`
    } finally {
      if (seq.isCurrent(token)) loading.value = false
    }
  }

  /**
   * 懒加载比赛分组；同时最多 2 个详情请求。
   * 失败项目保留空分组用于显示，并在下一次筛选/可见时重试。
   */
  async function ensureGroups(eventids) {
    const missing = eventids.filter((id) =>
      groupsByEvent.value[id] !== 'pending' && (groupsByEvent.value[id] === undefined || failedGroupIds.value[id])
    )
    if (!missing.length) return

    groupsByEvent.value = {
      ...groupsByEvent.value,
      ...Object.fromEntries(missing.map((id) => [id, 'pending']))
    }

    const generation = groupGeneration
    const signal = groupController.signal
    missing.forEach((id) => groupOwners.set(id, generation))
    const batch = groupQueue.then(() => runPool(missing, 2, async (id) => {
      if (generation !== groupGeneration || groupOwners.get(id) !== generation) return
      activeGroups.add(id)
      try {
        const res = await $fetch(`/api/kaiqiu/match/${id}`, { signal })
        if (generation !== groupGeneration) return
        if (!res?.ok) throw new Error(res?.error || '赛事详情获取失败')
        groupsByEvent.value = { ...groupsByEvent.value, [id]: res.data.items }
        const { [id]: _ignored, ...remainingFailures } = failedGroupIds.value
        failedGroupIds.value = remainingFailures
      } catch {
        if (generation !== groupGeneration) return
        groupsByEvent.value = { ...groupsByEvent.value, [id]: [] }
        failedGroupIds.value = { ...failedGroupIds.value, [id]: true }
      } finally {
        activeGroups.delete(id)
        if (groupOwners.get(id) === generation) groupOwners.delete(id)
      }
    }))
    groupQueue = batch.then(() => {}, () => {})
    await batch
  }

  /** 追加下一页（已翻到末尾后不再请求） */
  async function loadMore(center) {
    if (loading.value || exhausted.value || capped.value || page.value === 0) return
    if (error.value) return retrySearch(center)
    const token = seq.next() // 延续当前搜索结果
    loading.value = true
    error.value = ''
    try {
      const before = matches.value.length
      const rows = await fetchPage(center.lat, center.lng, page.value + 1, city.value, token)
      if (!seq.isCurrent(token)) return
      if (shouldStopPaging(rows, matches.value.length - before, page.value)) {
        capped.value = page.value >= MAX_PAGES && rows.length > 0 && matches.value.length > before
        exhausted.value = !capped.value
      }
    } catch (e) {
      if (seq.isCurrent(token)) error.value = `查询失败：${e?.message || e}`
    } finally {
      if (seq.isCurrent(token)) loading.value = false
    }
  }

  return {
    city, matches, loading, error, exhausted, capped, page,
    groupsByEvent, failedGroupIds, ensureGroups,
    search, retrySearch, loadMore, fetchCity, invalidate
  }
}
