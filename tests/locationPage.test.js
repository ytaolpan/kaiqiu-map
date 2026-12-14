import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import { compile, createRenderer, h, ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import { applyFilters, defaultFilterState, judgeMatch } from '../shared/filter.js'
import { useMatches } from '../app/composables/useMatches.js'
import { createLocationController } from '../app/utils/currentLocation.js'

const source = readFileSync(new URL('../app/pages/index.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const script = compileScript(descriptor, { id: 'page-test' }).content
  .replace(/^import .*$/gm, '').replace('export default', 'return')
  .replace("Object.defineProperty(__returned__, '__isScriptSetup', { enumerable: false, value: true })", '')
const makePage = new Function('ref', 'reactive', 'computed', 'watch', 'nextTick', 'onBeforeUnmount', 'applyFilters', 'defaultFilterState', 'judgeMatch', 'useMatches', script)
const node = (type) => ({ type, text: '', children: [], parent: null, props: {} })
const renderer = createRenderer({
  createElement: node, createText: node, createComment: node,
  setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text }, patchProp: (el, key, _, value) => { el.props[key] = value },
  insert(el, parent, anchor) { el.parent = parent; const index = parent.children.indexOf(anchor); parent.children.splice(index < 0 ? parent.children.length : index, 0, el) },
  remove(el) { const children = el.parent?.children; if (children) children.splice(children.indexOf(el), 1) },
  parentNode: (el) => el.parent, nextSibling: () => null
})
const mapTag = source.match(/<MapPanel\b[\s\S]*?\/>/)[0]
const listTag = source.match(/<MatchList\b[\s\S]*?<\/MatchList>/)[0]
let root
let app
let mapActions
let locationCallback
let state
function mountPage(fetch) {
  const states = new Map()
  vi.stubGlobal('useState', (key, init) => { if (!states.has(key)) states.set(key, ref(init())); return states.get(key) })
  vi.stubGlobal('$fetch', fetch)
  const useTestMatches = () => { state = useMatches(); return state }
  const page = makePage(ref, reactive, computed, watch, nextTick, onBeforeUnmount, applyFilters, defaultFilterState, judgeMatch, useTestMatches)
  const MapPanel = {
    setup(_, { emit }) {
      const controller = createLocationController({
        getMap: () => ({ panTo() {} }),
        getAMap: () => ({ Geolocation: class { getCurrentPosition(callback) { locationCallback = callback } } }),
        onState() {}, onCenter: (value) => emit('locate', value)
      })
      mapActions = {
        locate() { controller.cancel(); emit('intent'); controller.locate() },
        select(value) { controller.cancel(); emit('intent', 'center'); emit('update:center', value) }
      }
      onBeforeUnmount(controller.dispose)
      return () => h('map-panel')
    }
  }
  page.components = { MapPanel, MatchList: { setup(_, { slots }) { return () => h('match-list', slots.default?.()) } } }
  page.render = compile(`<div>${mapTag}${listTag}</div>`)
  app = renderer.createApp(page)
  root = node('root')
  app.mount(root)
}
const A = { lat: 30, lng: 104 }
const B = { lat: 31, lng: 105 }
const position = { position: { getLat: () => 32, getLng: () => 106 } }
afterEach(() => { app?.unmount(); app = null; vi.useRealTimers(); vi.unstubAllGlobals() })

it('真实地图组件定位按钮连接插件、中心事件及地图平移', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('window', {})
  const source = readFileSync(new URL('../app/components/MapPanel.vue', import.meta.url), 'utf8')
  const script = compileScript(parse(source).descriptor, { id: 'map-test' }).content
    .replace(/^import .*$/gm, '').replace('export default', 'return')
    .replace("import('@amap/amap-jsapi-loader')", 'Promise.resolve(mapLoader)')
    .replace("Object.defineProperty(__returned__, '__isScriptSetup', { enumerable: false, value: true })", '')
  let callback
  const panTo = vi.fn()
  const received = vi.fn()
  const AMap = {
    Map: class { on() {} add() {} destroy() {} panTo(value) { panTo(value) } },
    Circle: class {},
    Geolocation: class { getCurrentPosition(fn) { callback = fn } }
  }
  const loader = { default: { load: async () => AMap } }
  const makeMap = new Function('ref', 'watch', 'onMounted', 'onBeforeUnmount', 'useRuntimeConfig', 'createLocationController', 'mapLabelContent', 'mapLoader', script)
  const component = makeMap(ref, watch, onMounted, onBeforeUnmount, () => ({ public: { amapKey: 'test', amapSecret: '' } }), createLocationController, () => '', loader)
  component.render = compile(source.match(/<button :disabled="locating"[^]*?<\/button>/)[0])
  app = renderer.createApp(component, { onLocate: received })
  root = node('root')
  app.mount(root)
  await vi.advanceTimersByTimeAsync(0)
  root.children[0].props.onClick()
  expect(callback).toBeTypeOf('function')
  callback('complete', position)
  expect(received).toHaveBeenCalledWith({ lat: 32, lng: 106 })
  expect(panTo).toHaveBeenCalledWith([106, 32])
})

it('A 查询完成后定位失败，不重复查询或清空结果', async () => {
  vi.useFakeTimers()
  const fetch = vi.fn(async (url) => url.endsWith('/city')
    ? { data: { city: '成都' } }
    : { ok: true, data: { matches: [] } })
  mountPage(fetch)
  mapActions.select(A)
  await vi.advanceTimersByTimeAsync(800)
  state.matches.value = [{ eventid: 'A' }]
  const calls = fetch.mock.calls.length
  mapActions.locate()
  locationCallback('error', { info: 'PERMISSION_DENIED' })
  await vi.advanceTimersByTimeAsync(1000)
  expect(fetch).toHaveBeenCalledTimes(calls)
  expect(state.matches.value).toEqual([{ eventid: 'A' }])
})

it('等待防抖查询时显示等待状态而非无赛事', async () => {
  vi.useFakeTimers()
  mountPage(vi.fn())
  mapActions.select(A)
  await nextTick()
  const texts = (element) => [element.text, ...element.children.flatMap(texts)]
  expect(texts(root).join(' ')).toContain('等待查询')
  expect(texts(root).join(' ')).not.toContain('周边无赛事')
})

it('连续快速选点只查询最终中心', async () => {
  vi.useFakeTimers()
  const fetch = vi.fn(async (url) => url.endsWith('/city')
    ? { data: { city: '' } }
    : { ok: true, data: { matches: [] } })
  mountPage(fetch)
  mapActions.select(A)
  await vi.advanceTimersByTimeAsync(300)
  mapActions.select(B)
  await vi.advanceTimersByTimeAsync(800)
  expect(fetch.mock.calls.map(([, opts]) => opts.params.lat)).toEqual([B.lat, B.lat])
})

it('定位中选点使定位及旧赛事结果失效，最终只显示新中心赛事', async () => {
  vi.useFakeTimers()
  let releaseA
  const fetch = vi.fn((url, opts) => {
    if (url.endsWith('/city')) return Promise.resolve({ data: { city: '' } })
    if (opts.params.lat === A.lat) return new Promise((resolve) => { releaseA = resolve })
    return Promise.resolve({ ok: true, data: { matches: opts.params.page === 1 ? [{ eventid: 'B' }] : [] } })
  })
  mountPage(fetch)
  mapActions.select(A)
  await vi.advanceTimersByTimeAsync(800)
  mapActions.locate()
  mapActions.select(B)
  locationCallback('complete', position)
  releaseA({ ok: true, data: { matches: [{ eventid: 'old' }] } })
  await vi.advanceTimersByTimeAsync(800)
  expect(state.matches.value.map((m) => m.eventid)).toEqual(['B'])
  expect(fetch.mock.calls.filter(([, opts]) => opts?.params?.lat === A.lat)).toHaveLength(2)
  expect(fetch.mock.calls.some(([, opts]) => opts?.params?.lat === 32)).toBe(false)
})
