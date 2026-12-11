const LOOPBACK_IPS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i

export function isLocalSameOrigin({ ip, host, origin, fetchSite, forwardedFor, development = false }) {
  // Nuxt dev 的内部代理可能不保留 socket 地址，仅允许本机同源浏览器访问。
  // 开发服务必须只监听回环地址，且不得通过公网反向代理暴露。
  const devLoopbackProxy = development && !ip && fetchSite === 'same-origin' && LOOPBACK_IPS.has(forwardedFor?.trim())
  if ((!LOOPBACK_IPS.has(ip) && !devLoopbackProxy) || typeof host !== 'string' || !LOCAL_HOST.test(host)) return false
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') return false
  if (!origin) return true
  try {
    const url = new URL(origin)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.host.toLowerCase() === host.toLowerCase() && origin === url.origin
  } catch {
    return false
  }
}
