import { readFileSync } from 'node:fs'
import { compile, createRenderer, h, nextTick, ref } from 'vue'
import { expect, it } from 'vitest'

// Compile the actual modal invocation from the page, while replacing its child
// with a stateful stand-in so Vue's component reuse is exercised without a DOM.
const page = readFileSync(new URL('../app/pages/index.vue', import.meta.url), 'utf8')
const modalTag = page.match(/<MatchDetailModal\b[\s\S]*?\/>/)?.[0]
if (!modalTag) throw new Error('页面中未找到 MatchDetailModal')

const node = (type, text = '') => ({ type, text, children: [], parent: null })
const renderer = createRenderer({
  createElement: (type) => node(type),
  createText: (text) => node('text', text),
  createComment: (text) => node('comment', text),
  setText: (el, text) => { el.text = text },
  setElementText: (el, text) => { el.text = text },
  patchProp: () => {},
  insert: (el, parent, anchor) => {
    el.parent = parent
    const index = anchor ? parent.children.indexOf(anchor) : -1
    parent.children.splice(index < 0 ? parent.children.length : index, 0, el)
  },
  remove: (el) => {
    const siblings = el.parent.children
    siblings.splice(siblings.indexOf(el), 1)
    el.parent = null
  },
  parentNode: (el) => el.parent,
  nextSibling: (el) => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null
})

it('直接切换赛事时重建详情，清除上一场的本地状态', async () => {
  const selectedId = ref('a')
  const instances = []
  const Modal = {
    props: ['eventid', 'myRating', 'match'],
    setup(props) {
      const localState = ref('初始状态')
      instances.push({ eventid: props.eventid, localState })
      return () => h('detail', `${props.eventid}:${localState.value}`)
    }
  }
  const root = node('root')
  const app = renderer.createApp({
    components: { MatchDetailModal: Modal },
    setup: () => ({ selectedId, filterState: { rating: { myRating: null } }, selectedMatch: null }),
    render: compile(modalTag)
  })
  app.mount(root)

  instances[0].localState.value = '上一场的数据'
  await nextTick()
  expect(root.children[0].text).toBe('a:上一场的数据')

  selectedId.value = 'b'
  await nextTick()
  expect(root.children[0].text).toBe('b:初始状态')
  expect(instances.map((instance) => instance.eventid)).toEqual(['a', 'b'])
  app.unmount()
})
