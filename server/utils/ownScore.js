import { fetchAuthenticatedPlayerScores } from './playerScores.js'

export async function fetchOwnScore(provider, fetchScores = fetchAuthenticatedPlayerScores) {
  const auth = await provider.getAuth()
  const uid = String(auth?.userId ?? '')
  if (!/^\d+$/.test(uid) || /^0+$/.test(uid)) throw new Error('无法识别登录账号的用户 ID')
  const score = await fetchScores(uid, provider)
  const currentAuth = await provider.getAuth()
  if (String(currentAuth?.userId ?? '') !== uid) throw new Error('登录账号发生变化，请重试')
  return { uid, currentScore: score.currentScore, scoreDate: score.scoreDate }
}
