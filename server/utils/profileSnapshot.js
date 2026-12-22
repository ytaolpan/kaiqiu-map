import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const snapshotFile = join(process.cwd(), '.data', 'profile-ratings.json')

function validDate(day) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().startsWith(day)
}

export function verifiedSnapshot(raw, uid) {
  if (raw?.uid !== uid || !validDate(raw.date)) return null
  const { date, annualScore, peak, rank } = raw
  if (![annualScore, peak, rank].every(n => Number.isSafeInteger(n) && n > 0)) return null
  if (annualScore > 9999 || peak > 9999) return null
  return { uid, date, annualScore, peak, rank }
}

export async function readProfileSnapshot(uid) {
  try {
    return verifiedSnapshot(JSON.parse(await readFile(snapshotFile, 'utf8')), uid)
  } catch {
    return null
  }
}

// 仅在本机命令中调用，不保存截图、昵称或原始识别结果。
export function snapshotFromLines(lines, user, uid) {
  const clean = text => String(text ?? '').replace(/\s+/g, '')
  const name = clean(user.realname)
  const nickname = clean(user.username)
  const text = lines.map(line => clean(line.text))
  if (String(user.uid) !== uid || !nickname || !text.includes(nickname) ||
      (name && !text.includes(name))) throw new Error('无法确认小程序显示的是当前账号。')
  const date = text.join('|').match(/更新于(\d{4})年(\d{1,2})月(\d{1,2})日/)
  const rank = text.join('').match(/全国排名(\d{1,9})/)
  const scores = ['当前积分', '年度积分', '历史最高'].map((label, i) => {
    const header = lines.find(l => clean(l.text).startsWith(label))
    if (!header || Math.floor(header.x * 3) !== i) return null
    const below = lines.filter(l => Math.floor(l.x * 3) === i && l.y > header.y &&
      l.y < header.y + 0.16 && /^\d{3,4}$/.test(clean(l.text)))
    return below.length === 1 ? Number(clean(below[0].text)) : null
  })
  const [current, annualScore, peak] = scores
  const result = date && verifiedSnapshot({
    uid, annualScore, peak, rank: Number(rank?.[1]),
    date: [date[1],date[2].padStart(2, '0'),date[3].padStart(2, '0')].join('-')
  }, uid)
  if (!result || !current || current !== Number(user.score) || current > peak) {
    throw new Error('积分、排名或日期未通过校验，请将小程序个人主页滚动至顶部后重试。')
  }
  return result
}
