// shared/matches.js
/**
 * 合并赛事页并按 eventid 去重，保留每个 ID 的首次出现与原始顺序。
 * 上游可能在同一页或不同页重复返回同一赛事。
 * @param {Array<{eventid: string}>} existing
 * @param {Array<{eventid: string}>} incoming
 * @returns {Array<{eventid: string}>}
 */
export function mergeMatchesByEventId(existing, incoming) {
  const seen = new Set(existing.map((match) => match.eventid))
  const additions = incoming.filter((match) => {
    if (seen.has(match.eventid)) return false
    seen.add(match.eventid)
    return true
  })
  return [...existing, ...additions]
}
