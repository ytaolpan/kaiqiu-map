// shared/concurrency.js
/**
 * 固定并发池。结果按输入顺序聚合；任一 worker reject 时整体 reject
 * （已启动的 lane 会跑完，但不启动新任务）。
 * @template T, R
 * @param {T[]} items
 * @param {number} limit  并发上限（>=1）
 * @param {(item: T, index: number) => Promise<R>} worker
 * @returns {Promise<R[]>}
 */
export async function runPool(items, limit, worker) {
  const n = items.length
  const results = new Array(n)
  let next = 0
  async function lane() {
    while (next < n) {
      const i = next++
      results[i] = await worker(items[i], i)
    }
  }
  const lanes = []
  for (let i = 0; i < Math.min(Math.max(1, limit), n); i++) lanes.push(lane())
  await Promise.all(lanes)
  return results
}
