import { describe, it, expect, vi } from 'vitest'
import { createLocationController } from '../app/utils/currentLocation.js'

function setup(available = true) {
  let callback
  let options
  const onCenter = vi.fn()
  const onState = vi.fn()
  const map = { panTo: vi.fn() }
  const AMap = available ? { Geolocation: class {
    constructor(opts) { options = opts }
    getCurrentPosition(cb) { callback = cb }
  } } : null
  const controller = createLocationController({ getMap: () => map, getAMap: () => AMap, onCenter, onState })
  return { controller, onCenter, onState, map, get callback() { return callback }, get options() { return options } }
}
const position = (lat, lng) => ({ position: { getLat: () => lat, getLng: () => lng } })

describe('主动定位', () => {
  it('成功后采用高德坐标更新中心并移动地图', () => {
    const s = setup(); s.controller.locate()
    expect(s.options).toMatchObject({ convert: true, timeout: 10000, panToLocation: false })
    s.callback('complete', position(30, 104))
    expect(s.onCenter).toHaveBeenCalledWith({ lat: 30, lng: 104 })
    expect(s.map.panTo).toHaveBeenCalledWith([104, 30])
    expect(s.onState).toHaveBeenLastCalledWith(false, '')
  })
  it.each(['PERMISSION_DENIED', 'TIME_OUT', 'POSITION_UNAVAILABLE'])('失败 %s 后不更新中心且可重试', (info) => {
    const s = setup(); s.controller.locate(); s.callback('error', { info })
    expect(s.onCenter).not.toHaveBeenCalled()
    expect(s.onState).toHaveBeenLastCalledWith(false, expect.any(String))
    s.controller.locate(); s.callback('complete', position(30, 104))
    expect(s.onCenter).toHaveBeenCalledTimes(1)
  })
  it('城市级定位不作为当前位置查询', () => {
    const s = setup(); s.controller.locate(); s.callback('complete', { ...position(30, 104), location_type: 'ipcity' })
    expect(s.onCenter).not.toHaveBeenCalled()
    expect(s.onState).toHaveBeenLastCalledWith(false, expect.stringContaining('城市'))
  })
  it('无效坐标不更新中心', () => {
    const s = setup(); s.controller.locate(); s.callback('complete', position(NaN, 104))
    expect(s.onCenter).not.toHaveBeenCalled()
    expect(s.onState).toHaveBeenLastCalledWith(false, expect.any(String))
  })
  it('地图不可用时提示并可重试', () => {
    const s = setup(false); s.controller.locate()
    expect(s.onCenter).not.toHaveBeenCalled()
    expect(s.onState).toHaveBeenLastCalledWith(false, expect.any(String))
  })
  it('新的用户意图使旧回调失效', () => {
    const s = setup(); s.controller.locate(); const old = s.callback
    s.controller.cancel(); s.controller.locate(); old('complete', position(30, 104))
    expect(s.onCenter).not.toHaveBeenCalled()
    s.callback('complete', position(31, 105))
    expect(s.onCenter).toHaveBeenCalledWith({ lat: 31, lng: 105 })
  })
  it('插件无回调时本地超时，迟到结果不会更新中心', () => {
    vi.useFakeTimers()
    try {
      const s = setup(); s.controller.locate(); const callback = s.callback
      vi.advanceTimersByTime(10000)
      expect(s.onState).toHaveBeenLastCalledWith(false, expect.stringContaining('超时'))
      callback('complete', position(30, 104))
      expect(s.onCenter).not.toHaveBeenCalled()
      expect(s.map.panTo).not.toHaveBeenCalled()
    } finally { vi.useRealTimers() }
  })
  it('卸载后忽略回调', () => {
    const s = setup(); s.controller.locate(); s.controller.dispose(); s.callback('complete', position(30, 104))
    expect(s.onCenter).not.toHaveBeenCalled(); expect(s.map.panTo).not.toHaveBeenCalled()
  })
})
