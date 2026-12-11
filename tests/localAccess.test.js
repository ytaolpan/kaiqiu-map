import { describe, it, expect } from 'vitest'
import { isLocalSameOrigin } from '../server/utils/localAccess.js'

describe('isLocalSameOrigin', () => {
  it('允许本机同源及没有 Origin 的本机请求', () => {
    expect(isLocalSameOrigin({ ip: '127.0.0.1', host: 'localhost:3000', origin: 'http://localhost:3000', fetchSite: 'same-origin' })).toBe(true)
    expect(isLocalSameOrigin({ ip: '::1', host: '[::1]:3000' })).toBe(true)
    expect(isLocalSameOrigin({ ip: '::ffff:127.0.0.1', host: '127.0.0.1:3000' })).toBe(true)
  })
  it('本机开发代理丢失 socket 地址时允许同源浏览器访问', () => {
    const request = { ip: undefined, host: 'localhost:3000', fetchSite: 'same-origin', forwardedFor: '127.0.0.1' }
    expect(isLocalSameOrigin({ ...request, development: true })).toBe(true)
    expect(isLocalSameOrigin(request)).toBe(false)
    expect(isLocalSameOrigin({ ...request, development: true, fetchSite: '' })).toBe(false)
    expect(isLocalSameOrigin({ ...request, development: true, forwardedFor: '192.168.1.2, 127.0.0.1' })).toBe(false)
    expect(isLocalSameOrigin({ ...request, development: true, origin: 'https://evil.example' })).toBe(false)
  })
  it('拒绝非本机、来源不明主机和跨站请求', () => {
    expect(isLocalSameOrigin({ ip: '192.168.1.2', host: 'localhost:3000' })).toBe(false)
    expect(isLocalSameOrigin({ ip: undefined, host: 'localhost:3000' })).toBe(false)
    expect(isLocalSameOrigin({ ip: '127.0.0.1', host: 'attacker.example' })).toBe(false)
    expect(isLocalSameOrigin({ ip: '127.0.0.1', host: 'localhost:3000', origin: 'https://attacker.example' })).toBe(false)
    expect(isLocalSameOrigin({ ip: '127.0.0.1', host: 'localhost:3000', fetchSite: 'cross-site' })).toBe(false)
  })
})
