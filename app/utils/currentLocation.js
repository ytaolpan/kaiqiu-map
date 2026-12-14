const LOCATION_TIMEOUT_MS = 10000

function errorMessage(result) {
  const detail = String(result?.info || result?.message || '').toUpperCase()
  if (detail.includes('DENIED') || detail.includes('PERMISSION')) return '定位权限被拒绝，请检查浏览器权限或手动选择位置。'
  if (detail.includes('TIMEOUT') || detail.includes('TIME_OUT')) return '定位超时，请重试或手动选择位置。'
  return '定位失败或不可用，请重试或手动选择位置。'
}

export function createLocationController({ getMap, getAMap, onCenter, onState }) {
  let generation = 0
  let timer = null
  let disposed = false
  function cancel() {
    generation += 1
    clearTimeout(timer)
    timer = null
    if (!disposed) onState(false, '')
  }
  function dispose() {
    disposed = true
    cancel()
  }
  function locate() {
    cancel()
    if (disposed) return
    const map = getMap()
    const AMap = getAMap()
    if (!map || !AMap?.Geolocation) {
      onState(false, '地图暂不可用，请稍后重试或手动选择位置。')
      return
    }
    const token = generation
    onState(true, '')
    const finish = (status, result) => {
      if (disposed || generation !== token) return
      generation += 1
      clearTimeout(timer)
      timer = null
      try {
        if (result?.location_type === 'ipcity') {
          onState(false, '仅获取到城市级位置，请重试或手动选择位置。')
          return
        }
        const lat = result?.position?.getLat?.()
        const lng = result?.position?.getLng?.()
        if (status !== 'complete' || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
          onState(false, errorMessage(result))
          return
        }
        onState(false, '')
        onCenter({ lat, lng })
        map.panTo([lng, lat])
      } catch {
        onState(false, '定位结果不可用，请重试或手动选择位置。')
      }
    }
    timer = setTimeout(() => finish('error', { info: 'TIMEOUT' }), LOCATION_TIMEOUT_MS)
    try {
      const geolocation = new AMap.Geolocation({ convert: true, timeout: LOCATION_TIMEOUT_MS, panToLocation: false, zoomToAccuracy: false, showButton: false, showMarker: false, showCircle: false })
      geolocation.getCurrentPosition(finish)
    } catch {
      finish('error', {})
    }
  }
  return { locate, cancel, dispose }
}
