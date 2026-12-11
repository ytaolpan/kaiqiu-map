const SCORE_TTL_MS = 5 * 60 * 1000

export function shouldLoadScore(state, now = Date.now()) {
  if (!state) return true
  if (state.loading) return false
  if (state.error || state.currentScore == null) return true
  return !Number.isFinite(state.fetchedAt) || now - state.fetchedAt >= SCORE_TTL_MS
}
