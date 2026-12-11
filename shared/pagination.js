// shared/pagination.js
/** 翻页安全阀：上游分页最多翻这么多页 */
export const MAX_PAGES = 20

/**
 * 记录已拉取的最大页码。并发请求乱序完成时不会被慢的旧页回退，
 * 从而避免重复拉取与翻页卡死。
 * @param {number} current 当前已记录页码
 * @param {number} fetched 本次成功拉取的页码
 * @returns {number}
 */
export function advancePage(current, fetched) {
  return Math.max(current, fetched)
}

/**
 * 是否应停止继续翻页。上游列表并非按时间排序（第 1 页混推荐位，
 * 之后逐页日期更早），因此必须翻到真实末尾才能拿到完整数据；
 * 同时防止上游在末尾回绕（返回全是已见过的赛���）造成无限翻页。
 * @param {Array<unknown>} rows 本页返回行
 * @param {number} newCount 其中新增（去重后）的行数
 * @param {number} page 本页页码
 * @returns {boolean}
 */
export function shouldStopPaging(rows, newCount, page = 0) {
  if (page >= MAX_PAGES) return true
  if (!rows || rows.length === 0) return true
  return newCount === 0
}
