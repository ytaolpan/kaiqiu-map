// 开球网 ChinaTT 普通单打积分分档（2021 年公开版）
// https://kaiqiuwang.cc/home/space-24-do-blog-id-1124.html
const BANDS = [
  [12, 8, 8], [37, 7, 10], [62, 6, 13], [87, 5, 16],
  [112, 4, 20], [137, 3, 25], [162, 2, 30], [187, 2, 35],
  [212, 1, 40], [237, 1, 45], [Infinity, 0, 50]
]

export function isSinglesMatch(matchType) {
  return typeof matchType === 'string' && matchType.trim() === '单打'
}

/** 团体赛中的个人单打仅在有个人 UID 时显示理论参考，不代表实际赛制。 */
export function canPredictPlayerMatch(matchType, member) {
  if (isSinglesMatch(matchType)) return true
  return matchType === '团体' && member?.rowType !== 'team' && /^[1-9]\d*$/.test(String(member?.uid ?? ''))
}

/** 按当前分差预测本人单场赢球和输球时的积分变化。 */
export function predictRatingChange(myScore, opponentScore) {
  if (![myScore, opponentScore].every((score) => Number.isSafeInteger(score) && score > 0)) return null
  const [, expected, upset] = BANDS.find(([max]) => Math.abs(myScore - opponentScore) <= max)
  const highOrEqual = myScore >= opponentScore
  return { win: highOrEqual ? expected : upset, lose: -(highOrEqual ? upset : expected) || 0 }
}
