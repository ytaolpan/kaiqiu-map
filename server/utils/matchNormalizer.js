// server/utils/matchNormalizer.js
/** @returns {number|null} */
function toNum(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

const str = (v, fallback = '') => (v === null || v === undefined ? fallback : String(v))

/** 上游列表行 → MatchListItem（camelCase，数字归一化） */
export function normalizeMatchListItem(raw = {}) {
  return {
    eventid: str(raw.eventid),
    title: str(raw.title, '无标题'),
    province: str(raw.province),
    city: str(raw.city),
    starttime: str(raw.starttime),
    deadline: str(raw.deadline),
    membernum: toNum(raw.membernum) ?? 0,
    viewnum: toNum(raw.viewnum) ?? 0,
    lng: toNum(raw.lng),
    lat: toNum(raw.lat),
    juli: toNum(raw.juli),
    status: str(raw.status),
    arenaName: str(raw.arena_name),
    poster: str(raw.poster)
  }
}

/** 校验上游赛事列表后归一化。 */
export function normalizeMatchPage(raw, page) {
  if (!Array.isArray(raw?.data)) throw new Error('赛事列表数据格式错误')
  return { page, total: raw.data.length, matches: raw.data.map(normalizeMatchListItem) }
}

/** 上游分组 → MatchGroup */
export function normalizeGroup(raw = {}) {
  return {
    id: str(raw.id),
    name: str(raw.name),
    matchType: str(raw.match_type),
    point1: toNum(raw.point_1) ?? 0,
    point2: toNum(raw.point_2) ?? 0,
    condition: str(raw.condition).trim(),
    count: toNum(raw.count) ?? 0,
    currCount: toNum(raw.curr_count) ?? 0,
    cost: toNum(raw.cost) ?? 0,
    age1: toNum(raw.age_1) ?? 0,
    age2: toNum(raw.age_2) ?? 0,
    sex: toNum(raw.sex) ?? 0
  }
}

/** 仅保留 >0 的有限数字，0/空/非法 → null */
function toPositiveNum(v) {
  const n = toNum(v)
  return n !== null && n > 0 ? n : null
}

/** 姓名三级兜底：realname → name → username → '-' */
function pickMemberName(raw) {
  return str(raw.realname).trim() || str(raw.name).trim() || str(raw.username).trim() || '-'
}

/**
 * 上游参赛名单 → Member[]
 * @returns {Array<{enterId:string, number:string, uid:string, name:string, score:number|null, initialScore:number|null, sex:number, paid:boolean}>}
 */
export function normalizeMemberList(raw) {
  const list = Array.isArray(raw?.list) ? raw.list : []
  return list.map((m = {}) => {
    const name = pickMemberName(m)
    const nickname = str(m.username).trim().slice(0, 100)
    const score = toPositiveNum(m.score)
    const setscore = toNum(m.setscore)
    let initialScore = null
    if (setscore === 1) initialScore = score          // 1 = 沿用当前积分
    else if (setscore !== null && setscore > 0) initialScore = setscore
    return {
      ...(m.teamid && String(m.uid ?? '') === '0' ? { rowType: 'team' } : {}),
      enterId: str(m.enter_id),
      number: str(m.number).trim(),
      uid: str(m.uid).trim(),
      name,
      ...(nickname && nickname !== name && !/@|\d{7}/.test(nickname) ? { nickname } : {}),
      score,
      initialScore,
      sex: toNum(m.sex) ?? 0,
      paid: String(m.paid ?? '').trim() === '1'
    }
  })
}

/** 上游详情 → {detail, items}；丢弃 URL 编码长文 HTML（detail.detail） */
export function normalizeMatchDetail(raw = {}) {
  const d = raw.detail ?? {}
  return {
    detail: {
      eventid: str(d.eventid),
      title: str(d.title),
      province: str(d.province),
      city: str(d.city),
      location: str(d.location),
      starttime: str(d.starttime),
      deadline: str(d.deadline),
      starttime0: str(d.starttime0),
      startenrolltime: str(d.startenrolltime),
      arenaName: str(d.arena_name),
      poster: str(d.poster),
      membernum: toNum(d.membernum) ?? 0,
      viewnum: toNum(d.viewnum) ?? 0,
      follownum: toNum(d.follownum) ?? 0,
      tagid: str(d.tagid),
      ifScoreCal: toNum(d.ifScoreCal) ?? 0,
      contact: str(d.contact),
      username: str(d.username),
      note: str(d.note),
      mobile: str(d.mobile),
      weixin: str(d.weixin),
      lat: toNum(d.lat),
      lng: toNum(d.lng)
    },
    items: Array.isArray(raw.items) ? raw.items.map(normalizeGroup) : []
  }
}
