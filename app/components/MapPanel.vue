<!-- app/components/MapPanel.vue -->
<script setup>
import { mapLabelContent } from '#shared/mapLabel.js'
import { createLocationController } from '../utils/currentLocation.js'

const config = useRuntimeConfig()
const props = defineProps({
  center: { type: Object, default: null },          // {lat, lng}
  radiusKm: { type: Number, default: 10 },
  markers: { type: Array, default: () => [] },       // [{eventid,lat,lng,title,status}]
  selectedId: { type: String, default: '' },
  searchBox: { type: Boolean, default: true }
})
const emit = defineEmits(['update:center', 'locate', 'intent', 'select', 'unavailable'])

const mapEl = ref(null)
const searchKw = ref('')
let AMap = null
let map = null
let circleObj = null
let disposed = false
let intent = 0
const locating = ref(false)
const locationError = ref('')
const location = createLocationController({
  getMap: () => map,
  getAMap: () => AMap,
  onCenter: (center) => emit('locate', center),
  onState: (busy, message) => { locating.value = busy; locationError.value = message }
})

function newIntent(kind = 'pending') {
  intent += 1
  location.cancel()
  emit('intent', kind)
}
function onLocate() {
  newIntent()
  location.locate()
}
/** @type {Map<string, any>} */
const markerObjs = new Map()

const FALLBACK_CENTER = [104.066, 30.657] // 默认成都（天府广场），高德用 [lng, lat]
const MAP_LOAD_TIMEOUT_MS = 8000

function timeoutAfter(ms) {
  return new Promise((_, reject) => {
    setTimeout(() => reject(new Error('地图加载超时')), ms)
  })
}

onMounted(async () => {
  if (!config.public.amapKey) {
    emit('unavailable')
    return
  }
  try {
    // 安全密钥必须在 Loader 加载前设置
    window._AMapSecurityConfig = { securityJsCode: config.public.amapSecret }
    // 动态加载：该包模块顶层访问 window，静态 import 会破坏 SSR
    const loaderModule = await import('@amap/amap-jsapi-loader')
    const AMapLoader = loaderModule.default ?? loaderModule
    AMap = await Promise.race([
      AMapLoader.load({
        key: config.public.amapKey,
        version: '2.0',
        plugins: ['AMap.PlaceSearch', 'AMap.AutoComplete', 'AMap.Geolocation']
      }),
      timeoutAfter(MAP_LOAD_TIMEOUT_MS)
    ])
    if (disposed) return
    map = new AMap.Map(mapEl.value, {
      zoom: 11,
      center: props.center ? [props.center.lng, props.center.lat] : FALLBACK_CENTER
    })
    map.on('click', (e) => {
      newIntent('center')
      emit('update:center', { lat: e.lnglat.getLat(), lng: e.lnglat.getLng() })
    })
    syncCircle()
  } catch (e) {
    if (disposed) return
    console.warn('高德地图加载失败：', e?.message || e)
    emit('unavailable')
  }
})

onBeforeUnmount(() => { disposed = true; intent += 1; location.dispose(); map?.destroy() })

function syncCircle() {
  if (!map || !AMap) return
  const c = props.center ? [props.center.lng, props.center.lat] : FALLBACK_CENTER
  if (!circleObj) {
    circleObj = new AMap.Circle({
      center: c,
      radius: props.radiusKm * 1000,
      strokeColor: '#c2410c',
      strokeWeight: 1.5,
      strokeOpacity: 0.7,
      fillColor: '#c2410c',
      fillOpacity: 0.08
    })
    map.add(circleObj)
  } else {
    circleObj.setCenter(c)
    circleObj.setRadius(props.radiusKm * 1000)
  }
}

function syncMarkers() {
  if (!map || !AMap) return
  const wanted = new Set(props.markers.map((m) => m.eventid))
  for (const [id, mk] of markerObjs) {
    if (!wanted.has(id)) { map.remove(mk); markerObjs.delete(id) }
  }
  for (const m of props.markers) {
    if (m.lat == null || m.lng == null || markerObjs.has(m.eventid)) continue
    const mk = new AMap.Marker({
      position: [m.lng, m.lat],
      title: m.title,
      label: { content: mapLabelContent(m.title), direction: 'top', offset: new AMap.Pixel(0, -4) }
    })
    mk.on('click', () => emit('select', m.eventid))
    map.add(mk)
    markerObjs.set(m.eventid, mk)
  }
}

function panToSelected() {
  if (!map) return
  const m = props.markers.find((x) => x.eventid === props.selectedId)
  if (m && m.lat != null) {
    map.panTo([m.lng, m.lat])
    map.setZoom(14)
  }
}

watch(() => props.center, syncCircle)
watch(() => props.radiusKm, syncCircle)
watch(() => props.markers, syncMarkers, { deep: true })
watch(() => props.selectedId, panToSelected)

function onSearch() {
  const kw = searchKw.value.trim()
  if (!kw || !AMap) return
  newIntent()
  const token = intent
  const placeSearch = new AMap.PlaceSearch({ city: '全国', pageSize: 1 })
  placeSearch.search(kw, (status, result) => {
    if (disposed || token !== intent) return
    if (status === 'complete' && result?.poiList?.pois?.length) {
      const p = result.poiList.pois[0]
      emit('update:center', { lat: p.location.getLat(), lng: p.location.getLng() })
    } else {
      alert('未找到该地址，换个关键词试试')
    }
  })
}
</script>

<template>
  <div class="map-wrap">
    <div v-if="props.searchBox" class="search-bar">
      <input
        v-model="searchKw"
        placeholder="搜索地址，如：西湖文化广场"
        @keydown.enter="onSearch"
      />
      <button @click="onSearch">搜索</button>
      <button :disabled="locating" @click="onLocate">{{ locating ? '定位中…' : '定位并查询' }}</button>
      <span class="tip">点击地图设置中心点</span>
    </div>
    <p v-if="locationError" role="alert" class="location-error">{{ locationError }}</p>
    <div ref="mapEl" class="map" />
  </div>
</template>

<style scoped>
.map-wrap { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.search-bar { display: flex; gap: 8px; align-items: center; padding-bottom: 8px; }
.search-bar input { flex: 1; min-width: 0; max-width: 300px; min-height: 36px; border: 1px solid #c9ddda; border-radius: 7px; background: #fff; }
.search-bar button { min-height: 36px; padding: 0 14px; border: 0; border-radius: 7px; background: #176e66; color: #fff; font-weight: 600; }
.search-bar input:focus-visible, .search-bar button:focus-visible { outline: 2px solid #16837c; outline-offset: 2px; }
.search-bar button:disabled { opacity: .6; cursor: wait; }
.location-error { color: #b91c1c; margin: 0 0 8px; font-size: 13px; }
.tip { color: #66827e; font-size: 12px; }
.map { flex: 1; min-height: 0; border-radius: 8px; overflow: hidden; }
@media (max-width: 500px) { .tip { display: none; } }
</style>
