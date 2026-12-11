import { beforeAll, describe, expect, it, vi } from 'vitest'
import { parseCoordinates } from '../shared/coordinates.js'

describe('共享坐标解析', () => {
  it.each([
    [null, '0'], [undefined, '0'], [false, '0'], [['1'], '0'],
    ['0', ' '], ['91', '0'], ['0', '-181'], ['NaN', '0'], ['1foo', '0']
  ])('拒绝非法值 %o, %o', (lat, lng) => {
    expect(parseCoordinates(lat, lng)).toBeNull()
  })

  it('接受零、边界、数字和十进制字符串', () => {
    expect(parseCoordinates(0, '0')).toEqual({ lat: 0, lng: 0 })
    expect(parseCoordinates(' -90 ', '+180')).toEqual({ lat: -90, lng: 180 })
    expect(parseCoordinates('.5', '-1.5')).toEqual({ lat: 0.5, lng: -1.5 })
  })
})

vi.mock('../server/utils/upstream.js', () => ({
  fetchKaiqiu: vi.fn().mockResolvedValue({ name: 'test', id: 1, data: [] })
}))

let cityHandler
let matchesHandler
beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', handler => handler)
  vi.stubGlobal('getQuery', event => event.query)
  vi.stubGlobal('createError', options => Object.assign(new Error(options.message), options))
  cityHandler = (await import('../server/api/kaiqiu/city.get.js')).default
  matchesHandler = (await import('../server/api/kaiqiu/matches.get.js')).default
})

describe.each(['city', 'matches'])('%s 坐标校验', endpoint => {
  const handler = () => endpoint === 'city' ? cityHandler : matchesHandler

  it.each([
    [{ lat: '', lng: '0' }],
    [{ lat: '  ', lng: '0' }],
    [{ lat: '0', lng: '' }],
    [{ lat: '90.01', lng: '0' }],
    [{ lat: '-90.01', lng: '0' }],
    [{ lat: '0', lng: '180.01' }],
    [{ lat: '0', lng: '-180.01' }],
    [{ lat: ['1', '2'], lng: '0' }],
    [{ lat: 'Infinity', lng: '0' }],
    [{ lat: '0x10', lng: '0' }]
  ])('拒绝非法坐标 %o', async query => {
    await expect(handler()({ query })).rejects.toMatchObject({ status: 400 })
  })

  it.each([
    [{ lat: '0', lng: '0' }],
    [{ lat: '-90', lng: '180' }],
    [{ lat: '90', lng: '-180' }],
    [{ lat: ' 30.657 ', lng: '104.066' }]
  ])('接受合法坐标 %o', async query => {
    await expect(handler()({ query })).resolves.toMatchObject({ ok: true })
  })
})
