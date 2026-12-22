import { fetchKaiqiu } from './upstream.js'
import { buildAuthHeaders } from './kaiqiuAuth.js'
import { isAuthError } from './kaiqiuMembers.js'
import { readProfileSnapshot } from './profileSnapshot.js'

function count(value) {
  if (!/^\d+$/.test(String(value ?? '').trim())) return null
  const n = Number(value)
  return Number.isSafeInteger(n) ? n : null
}

function label(value) {
  return typeof value === 'string' ? value.trim().slice(0, 100) : ''
}

export function normalizeProfile(raw, uid) {
  if (String(raw?.uid) !== uid) throw new Error('资料与当前账号不匹配')
  const basic = normalizeAccount(raw, uid)
  const region = [label(raw.resideprovince) || label(raw.province), label(raw.residecity) || label(raw.city)]
  return {
    ...basic,
    name: basic.name || basic.nickname,
    updated: label(raw.lastUpdate).match(/\d{4}[-年]\d{1,2}[-月]\d{1,2}日?/)?.[0] || '',
    region: [...new Set(region.filter(Boolean))].join(' · '),
    peak: count(raw.maxscore) || null,
    annualScore: count(raw.maxScoreTheYear) || null,
    rank: count(raw.rank) || null,
    wins: count(raw.win),
    losses: count(raw.lose),
    streak: count(raw.maxConsWin),
    golds: count(raw.goldNum),
    cities: count(raw.cityNum)
  }
}

// 本人资料包含登录和联系方式等私密字段，不将原始对象交给页面。
function normalizeAccount(raw, uid) {
  if (String(raw?.uid) !== uid) throw new Error('账号不匹配')
  const equipment = key => [label(raw[key]), label(raw[key + 'type'])].filter(Boolean).join(' ')
  const name = label(raw.realname)
  const nickname = label(raw.username)
  let avatar = ''
  try {
    const url = new URL(raw.image)
    if (url.origin === 'https://oss.kaiqiu.cc' && url.pathname.includes('avatar') && !url.username && !url.password) {
      avatar = url.origin + url.pathname
    }
  } catch { /* 未设置头像 */ }
  return {
    name: /@|\d{7}/.test(name) ? '' : name,
    nickname: /@|\d{7}/.test(nickname) ? '' : nickname,
    avatar, score: count(raw.score) || null,
    sex: ({ 1: '男', 2: '女' })[count(raw.sex)] || '',
    blade: equipment('qiupai'), forehand: equipment('zhengshou'), backhand: equipment('fanshou')
  }
}

// 仅处理开球网返回的本人小头像。失败或尺寸超限时保留原网址。
export async function profileAvatar(src, request = fetch) {
  if (!src || !src.startsWith('https://oss.kaiqiu.cc/')) return ''
  try {
    const res = await request(src, { redirect: 'error', signal: AbortSignal.timeout(3000) })
    const type = res.headers.get('content-type')?.split(';')[0]
    const size = Number(res.headers.get('content-length'))
    if (!res.ok || !['image/gif','image/jpeg','image/png','image/webp'].includes(type) ||
        !Number.isSafeInteger(size) || size < 1 || size > 256 * 1024 || res.headers.has('content-encoding')) {
      await res.body?.cancel()
      return src
    }
    const bytes = Buffer.from(await res.arrayBuffer())
    return bytes.length === size ? 'data:' + type + ';base64,' + bytes.toString('base64') : src
  } catch {
    return src
  }
}

function normalizeTags(raw, uid) {
  if (!Array.isArray(raw)) return []
  if (raw.some(tag => tag?.uid != null && String(tag.uid) !== uid)) throw new Error('评价与选手不匹配')
  return raw.map(row => ({ name: label(row?.ename), count: count(row?.count) }))
    .filter(row => row.name && row.count).slice(0, 6)
}

function combineProfile(account, advanced, snapshot, tags) {
  if (!account && !advanced && !snapshot && !tags?.length) return null
  const result = {
    ...advanced, ...account,
    name: account?.name || advanced?.name || '',
    nickname: account?.nickname || advanced?.nickname || '',
    score: account?.score ?? advanced?.score ?? null,
    tags: tags ?? []
  }
  const saved = []
  for (const field of ['annualScore', 'peak', 'rank']) {
    if (result[field] == null && snapshot) {
      result[field] = snapshot[field]
      saved.push(field)
    }
  }
  if (saved.length) {
    result.snapshotDate = snapshot.date
    result.snapshotFields = saved
  }
  return result
}

export function summarizeScores(rows, uid, requireUid = false) {
  if (!Array.isArray(rows)) throw new Error('积分数据异常')
  const days = new Map()
  const eventScores = {}
  const trend = []
  const regions = new Set()
  for (const row of rows) {
    if ((requireUid || row?.uid != null) && String(row?.uid) !== uid) throw new Error('积分与当前账号不匹配')
    const date = String(row?.dateline ?? '')
    const iso = date.slice(0, 4) + '-' + date.slice(4, 6) + '-' + date.slice(6)
    if (!/^\d{8}$/.test(date) || !Number.isFinite(Date.parse(iso)) ||
        !new Date(iso).toISOString().startsWith(iso)) throw new Error('积分日期异常')
    const score = count(row.postscore) || null
    const eventid = String(row.eventid ?? '')
    const city = label(row.city)
    trend.push({ date, score, title: label(row.title), city, eventid: /^[1-9]\d*$/.test(eventid) ? eventid : '' })
    if (city) regions.add(city)
    if (/^[1-9]\d*$/.test(eventid)) {
      const old = eventScores[eventid]
      if (!old || old.date < date) eventScores[eventid] = { date, score }
      else if (old.date === date && old.score !== score) old.score = null
    }
    // 同日多条记录没有可靠顺序，分数不一致时不推断当日最终积分。
    const previous = days.get(date)
    days.set(date, {
      date,
      score: previous && previous.score !== score ? null : score,
      title: previous ? '多条记录' : label(row.title)
    })
  }
  const sorted = [...days.values()].sort((a, b) => b.date.localeCompare(a.date))
  let peak = null
  for (const day of sorted) if (day.score && day.score > (peak ?? 0)) peak = day.score
  trend.sort((a,b) => b.date.localeCompare(a.date))
  return { peak, recent: sorted.slice(0, 30), eventScores, trend: trend.slice(0, 40), regions: [...regions] }
}

export function fetchOwnProfile(provider, fetchFn = fetchKaiqiu, readSnapshot = readProfileSnapshot) {
  return fetchProfile(provider, null, fetchFn, readSnapshot)
}

export async function fetchPlayerProfile(provider, uid, fetchFn = fetchKaiqiu) {
  if (typeof uid !== 'string' || !/^[1-9]\d{0,14}$/.test(uid)) throw new Error('选手编号无效')
  return fetchProfile(provider, uid, fetchFn)
}

async function fetchProfile(provider, playerUid, fetchFn, readSnapshot) {
  const initial = await provider.getAuth()
  const accountUid = String(initial.userId ?? '')
  if (!/^[1-9]\d*$/.test(accountUid)) throw new Error('无法识别登录账号')
  const uid = playerUid ?? accountUid

  async function checkedAuth() {
    const auth = await provider.getAuth()
    if (String(auth.userId) !== accountUid) throw new Error('登录账号发生变化')
    return auth
  }

  async function load(path, normalize, options = { params: { uid } }) {
    const request = async (auth) => {
      const raw = await fetchFn(path, { ...options, headers: buildAuthHeaders(auth) })
      return normalize(raw, uid)
    }
    const auth = await checkedAuth()
    try {
      return await request(auth)
    } catch (error) {
      if (!isAuthError(error)) throw error
      provider.invalidate(auth.token)
      return request(await checkedAuth())
    }
  }

  const [account, scores, advanced, tags, snapshot] = await Promise.allSettled([
    // 名单中的选手只读取按 UID 查询的展示资料，不能使用本人的信息或本地快照。
    playerUid ? null : load('/user/get_userinfo', normalizeAccount, { method: 'POST', form: {} }),
    load('/User/getUserScores', rows => summarizeScores(rows, uid, !!playerUid)),
    load('/User/adv_profile', normalizeProfile),
    load('/User/get_tags', normalizeTags, { params: { uid, limitByCount: 6, getNegative: false } }),
    playerUid ? null : readSnapshot(uid)
  ])
  const auth = await checkedAuth()
  const details = combineProfile(account.value, advanced.value, snapshot.value, tags.value)
  if (playerUid && !details && !scores.value) throw new Error('暂时无法读取选手资料')
  return {
    uid,
    name: details?.name || details?.nickname || (playerUid ? '' : auth.displayName) || '',
    details,
    scores: scores.value ?? null
  }
}
