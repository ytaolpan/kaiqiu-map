import { createError, getRequestHeader, getRequestIP, setResponseHeader } from 'h3'
import { isLocalSameOrigin } from './localAccess.js'

export function requireLocalAccountAccess(event) {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  if (!isLocalSameOrigin({
    ip: getRequestIP(event),
    host: getRequestHeader(event, 'host'),
    origin: getRequestHeader(event, 'origin'),
    fetchSite: getRequestHeader(event, 'sec-fetch-site'),
    forwardedFor: getRequestHeader(event, 'x-forwarded-for'),
    development: import.meta.dev
  })) throw createError({ status: 403, message: '仅允许本机同源访问' })
}
