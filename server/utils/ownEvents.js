import { fetchKaiqiu } from './upstream.js'
import { buildAuthHeaders } from './kaiqiuAuth.js'
import { isAuthError } from './kaiqiuMembers.js'

function textField(value) {
  return typeof value === 'string' ? value.trim().slice(0, 160) : ''
}

export function normalizeOwnEvent(row) {
  const eventid = String(row?.eventid ?? '')
  if (!/^[1-9]\d*$/.test(eventid)) return null
  const time = textField(row.starttime)
  // 开球网返回北京时间，没有时区后缀。无效日期不归到过去或未来。
  let startMs = null
  if (/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d)?$/.test(time)) {
    const local = time.replace(' ', 'T') + (time.length === 16 ? ':00' : '')
    const stamp = Date.parse(local + '+08:00')
    if (Number.isFinite(stamp) && new Date(stamp + 8 * 3600000).toISOString().slice(0, 19) === local) startMs = stamp
  }
  return {
    eventid,
    title: textField(row.title) || '赛事 ' + eventid,
    region: [...new Set([textField(row.province), textField(row.city)].filter(Boolean))].join(' · '),
    startMs,
    starttime: startMs == null ? '' : time.replace('T', ' ').slice(0, 16)
  }
}

export async function fetchOwnEvents(provider, page, fetchFn = fetchKaiqiu) {
  if (!Number.isSafeInteger(page) || page < 1) throw new Error('页码无效')
  const initial = await provider.getAuth()
  const uid = String(initial.userId ?? '')
  if (!/^[1-9]\d*$/.test(uid)) throw new Error('无法识别登录账号')
  async function checkedAuth() {
    const auth = await provider.getAuth()
    if (String(auth.userId) !== uid) throw new Error('登录账号发生变化')
    return auth
  }
  // index 0 仅取“本人参赛”。不接受客户端传递的用户 ID。
  const request = auth => fetchFn('/center/events', {
    method: 'POST', form: { page, index: 0 }, headers: buildAuthHeaders(auth)
  })
  let raw
  try {
    raw = await request(initial)
  } catch (error) {
    if (!isAuthError(error)) throw error
    provider.invalidate(initial.token)
    raw = await request(await checkedAuth())
  }
  await checkedAuth()
  const last = Number(raw?.last_page)
  if (!Array.isArray(raw?.data) || Number(raw.current_page) !== page ||
      raw.last_page == null || !Number.isSafeInteger(last) || last < 0 ||
      (!raw.data.length && (page < last || Number(raw.total) > 0))) {
    throw new Error('本人参赛数据异常')
  }
  const events = raw.data.map(normalizeOwnEvent).filter(Boolean)
  return { uid, events, page, hasMore: page < last, incomplete: events.length !== raw.data.length }
}
