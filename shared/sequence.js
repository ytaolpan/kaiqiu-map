// shared/sequence.js
/**
 * 单调递增的搜索令牌。用于丢弃过期搜索的异步结果，
 * 避免并发搜索把不同中心点的结果混进同一个列表。
 */
export function createSequence() {
  let current = 0
  return {
    /** @returns {number} 新的当前令牌 */
    next() {
      current += 1
      return current
    },
    /** @param {number} token @returns {boolean} */
    isCurrent(token) {
      return token === current
    }
  }
}
