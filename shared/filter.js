// shared/filter.js
/** @typedef {import('./types.js').MatchListItem} MatchListItem */
/** @typedef {import('./types.js').MatchGroup} MatchGroup */
/** @typedef {import('./types.js').FilterState} FilterState */

const DAY_MS = 24 * 60 * 60 * 1000

/** @returns {FilterState} */
export function defaultFilterState() {
  return {
    keyword: '',
    status: '报名中',
    time: { preset: 'next30', from: null, to: null },
    radiusKm: 10,
    rating: { type: 'none', myRating: null, min: null, max: null },
    sortKey: 'starttime',
    sortDir: 'asc'
  }
}

/** 容忍 "YYYY-MM-DD HH:mm"（空格）与 ISO 格式；非法返回 null */
export function parseDate(str) {
  if (!str) return null
  const d = new Date(String(str).trim().replace(' ', 'T'))
  return Number.isNaN(d.getTime()) ? null : d
}

function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
function endOfDay(d) { const x = new Date(d); x.setHours(23, 59, 59, 999); return x }

/** 标题里的 U 积分提示，如 "U1650" → 1650 */
export function parseRatingHint(title) {
  const m = /U(\d{3,4})/.exec(String(title || ''))
  return m ? Number(m[1]) : null
}

/** matchType 非空才是比赛组（订餐/酒店等附加项 matchType 为空） */
export function isCompetitionGroup(g) {
  return Boolean(g && g.matchType)
}

/**
 * 我的积分判定。point1=0 视为无下限；point2=0 视为无上限；
 * 名额需未满。返回 'playable' | 'not-playable' | 'no-group-data'
 */
export function judgeMatch(groups, myRating) {
  const gs = (groups || []).filter(isCompetitionGroup)
  if (!gs.length) return 'no-group-data'
  const playable = gs.some((g) => {
    const lo = g.point1 ?? 0
    const hi = g.point2 ?? 0
    const loOk = lo === 0 || myRating >= lo
    const hiOk = hi === 0 || myRating <= hi
    const slotOk = (g.currCount ?? 0) < (g.count ?? Infinity)
    return loOk && hiOk && slotOk
  })
  return playable ? 'playable' : 'not-playable'
}

/** 积分区间筛选：组别区间与 [min,max] 相交；无组别用标题 hint；都无 → true */
export function ratingRangeMatches(item, min, max) {
  const gs = (item.groups || []).filter(isCompetitionGroup)
  if (gs.length) {
    return gs.some((g) => {
      const lo = g.point1 ?? 0
      const hi = g.point2 ?? 0
      if (lo === 0 && hi === 0) return true
      const effLo = lo === 0 ? 0 : lo
      const effHi = hi === 0 ? Infinity : hi
      return (min == null || effHi >= min) && (max == null || effLo <= max)
    })
  }
  const hint = parseRatingHint(item.title)
  if (hint != null) return (min == null || hint >= min) && (max == null || hint <= max)
  return true
}

function matchesKeyword(item, keyword) {
  const kw = String(keyword || '').trim().toLowerCase()
  if (!kw) return true
  const hay = `${item.title || ''} ${item.arenaName || ''}`.toLowerCase()
  return hay.includes(kw)
}

function matchesStatus(item, status) {
  if (!status || status === 'all') return true
  return (item.status || '') === status
}

function inTimeRange(item, time, now) {
  const start = parseDate(item.starttime)
  if (!start) return true
  if (time.preset === 'next7') {
    return start.getTime() >= now.getTime() && start.getTime() <= now.getTime() + 7 * DAY_MS
  }
  if (time.preset === 'next30') {
    return start.getTime() >= now.getTime() && start.getTime() <= now.getTime() + 30 * DAY_MS
  }
  if (time.preset === 'custom' && (time.from || time.to)) {
    if (time.from) {
      const from = startOfDay(parseDate(time.from))
      if (from && start < from) return false
    }
    if (time.to) {
      const to = endOfDay(parseDate(time.to))
      if (to && start > to) return false
    }
  }
  return true
}

function withinRadius(item, radiusKm) {
  if (radiusKm == null) return true
  if (item.juli == null) return true
  return item.juli <= radiusKm
}

function matchesRating(item, rating) {
  if (!rating || rating.type === 'none') return true
  if (rating.type === 'mine') {
    if (!Number.isFinite(rating.myRating)) return true
    return judgeMatch(item.groups, rating.myRating) === 'playable'
  }
  if (rating.type === 'range') return ratingRangeMatches(item, rating.min, rating.max)
  return true
}

function sortKeyMs(item, key) {
  if (key === 'starttime' || key === 'deadline') {
    const d = parseDate(item[key])
    return d ? d.getTime() : Infinity
  }
  const n = Number(item[key])
  return Number.isFinite(n) ? n : Infinity
}

/** 过滤管道：关键词→状态→时间→半径→积分→排序（返回新数组） */
export function applyFilters(items, state, now = new Date()) {
  const filtered = (items || []).filter((it) =>
    matchesKeyword(it, state.keyword) &&
    matchesStatus(it, state.status) &&
    inTimeRange(it, state.time, now) &&
    withinRadius(it, state.radiusKm) &&
    matchesRating(it, state.rating)
  )
  const dir = state.sortDir === 'desc' ? -1 : 1
  return filtered.sort((a, b) => {
    const va = sortKeyMs(a, state.sortKey)
    const vb = sortKeyMs(b, state.sortKey)
    if (va === Infinity && vb === Infinity) return 0
    if (va === Infinity) return 1   // 缺失值恒排最后
    if (vb === Infinity) return -1
    return (va - vb) * dir
  })
}
