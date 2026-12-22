import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

const source = readFileSync(new URL('../app/components/MatchDetailModal.vue', import.meta.url), 'utf8')

function setup() {
  const script = source.match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
  const mounted = []
  const unmounted = []
  const listeners = {}
  const previous = { isConnected: true, focus: vi.fn() }
  const document = { activeElement: previous }
  const window = { addEventListener: (name, fn) => { listeners[name] = fn }, removeEventListener: vi.fn(), getComputedStyle: () => ({ visibility: 'visible', display: 'block' }) }
  const emit = vi.fn()
  const context = new Function('ref', 'computed', 'onMounted', 'onBeforeUnmount', 'defineProps', 'defineEmits', 'document', 'window', 'isCompetitionGroup', 'judgeMatch', 'shouldLoadScore', 'isSinglesMatch', 'predictRatingChange', 'nextTick', `${script}\nreturn { modalElement, toggleMembers, openPlayer, closePlayer }`)(
    (value) => ({ value }), (fn) => ({ get value() { return fn() } }),
    (fn) => mounted.push(fn), (fn) => unmounted.push(fn), () => ({ eventid: '1' }), () => emit,
    document, window, () => true, () => '', () => false, () => false, () => null, () => Promise.resolve()
  )
  const controls = []
  const modal = { focus: vi.fn(), contains: (node) => controls.includes(node), querySelectorAll: () => controls }
  context.modalElement.value = modal
  return { ...context, mounted, unmounted, listeners, previous, document, controls, modal, emit, window }
}

function key(key, shiftKey = false) {
  return { key, shiftKey, preventDefault: vi.fn() }
}

describe('赛事详情焦点管理', () => {
  it('打开时聚焦弹窗，卸载时恢复此前焦点并移除监听', () => {
    const state = setup()
    globalThis.$fetch = () => new Promise(() => {})
    state.mounted.forEach((fn) => fn())
    expect(state.modal.focus).toHaveBeenCalled()
    state.unmounted.forEach((fn) => fn())
    expect(state.previous.focus).toHaveBeenCalled()
    expect(state.window.removeEventListener).toHaveBeenCalledWith('keydown', state.listeners.keydown)
  })

  it('Tab 从首尾循环，焦点离开弹窗时重新进入', () => {
    const state = setup()
    globalThis.$fetch = () => new Promise(() => {})
    const first = { focus: vi.fn(), tabIndex: 0, getClientRects: () => [1], matches: () => false, closest: () => null }
    const last = { focus: vi.fn(), tabIndex: 0, getClientRects: () => [1], matches: () => false, closest: () => null }
    state.controls.push(first, last)
    state.mounted.forEach((fn) => fn())
    state.document.activeElement = last
    const forward = key('Tab')
    state.listeners.keydown(forward)
    expect(forward.preventDefault).toHaveBeenCalled()
    expect(first.focus).toHaveBeenCalled()
    state.document.activeElement = first
    state.listeners.keydown(key('Tab', true))
    expect(last.focus).toHaveBeenCalled()
    state.document.activeElement = state.previous
    state.listeners.keydown(key('Tab'))
    expect(first.focus).toHaveBeenCalledTimes(2)
  })

  it('跳过禁用或隐藏的控件', () => {
    const state = setup()
    globalThis.$fetch = () => new Promise(() => {})
    const disabled = { focus: vi.fn(), tabIndex: 0, getClientRects: () => [1], matches: () => true, closest: () => null }
    const hidden = { focus: vi.fn(), tabIndex: 0, getClientRects: () => [1], matches: () => false, closest: () => ({}) }
    const visible = { focus: vi.fn(), tabIndex: 0, getClientRects: () => [1], matches: () => false, closest: () => null }
    state.controls.push(disabled, visible, hidden)
    state.mounted.forEach((fn) => fn())
    state.document.activeElement = visible
    state.listeners.keydown(key('Tab'))
    expect(visible.focus).toHaveBeenCalled()
    expect(disabled.focus).not.toHaveBeenCalled()
    expect(hidden.focus).not.toHaveBeenCalled()
  })

  it('无可用控件时 Tab 留在弹窗，Escape 可关闭', () => {
    const state = setup()
    globalThis.$fetch = () => new Promise(() => {})
    state.mounted.forEach((fn) => fn())
    const event = key('Tab')
    state.listeners.keydown(event)
    expect(event.preventDefault).toHaveBeenCalled()
    expect(state.modal.focus).toHaveBeenCalledTimes(2)
    const escape = key('Escape')
    state.listeners.keydown(escape)
    expect(escape.preventDefault).toHaveBeenCalled()
    expect(state.emit).toHaveBeenCalledWith('close')
  })

  it('选手主页打开时暂停下层弹窗的键盘操作，关闭后恢复滚动与焦点', async () => {
    const state = setup()
    globalThis.$fetch = () => new Promise(() => {})
    state.mounted.forEach(fn => fn())
    const button = { focus: vi.fn() }
    state.modal.scrollTop = 350
    state.openPlayer({ uid: '12' }, { name: '单打' }, button)
    state.modal.scrollTop = 0
    const tab = key('Tab')
    state.listeners.keydown(tab)
    state.listeners.keydown(key('Escape'))
    expect(tab.preventDefault).not.toHaveBeenCalled()
    expect(state.emit).not.toHaveBeenCalled()
    await state.closePlayer()
    expect(state.modal.scrollTop).toBe(350)
    expect(button.focus).toHaveBeenCalledWith({ preventScroll: true })
    state.listeners.keydown(key('Escape'))
    expect(state.emit).toHaveBeenCalledWith('close')
  })

  it('展开名单后将对应面板滚动至可见', async () => {
    const state = setup()
    const panel = { dataset: { groupId: '2' }, scrollIntoView: vi.fn() }
    state.modal.querySelectorAll = () => [panel]
    globalThis.$fetch = () => new Promise(() => {})
    state.toggleMembers({ id: '2' })
    await Promise.resolve()
    expect(panel.scrollIntoView).toHaveBeenCalled()
  })

  it('关闭按钮在加载和错误状态下也存在', () => {
    const template = source.split('<template>')[1]
    expect(template.indexOf('aria-label="关闭详情"')).toBeLessThan(template.indexOf('v-if="loading"'))
    expect(template).toContain('ref="modalElement"')
    expect(template).toContain('tabindex="-1"')
  })
})
