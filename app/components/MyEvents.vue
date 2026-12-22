<script setup>
import { groupOwnEvents } from '#shared/ownEvents.js'

const props = defineProps({
  uid: { type: String, required: true },
  scores: { type: Object, default: null }
})
const emit = defineEmits(['open'])
const events = ref([])
const page = ref(0)
const more = ref(false)
const loading = ref(false)
const error = ref('')
const retryPage = ref(null)
const incomplete = ref(false)
const now = ref(Date.now())
const groups = computed(() => groupOwnEvents(events.value, now.value))
const sections = computed(() => [
  { name: '已报名', key: 'upcoming', rows: groups.value.upcoming, empty: '暂无待开赛的报名。' },
  { name: '最近参赛', key: 'recent', rows: groups.value.recent, empty: '暂无已开赛的记录。' },
  { name: '时间待确认', key: 'unknown', rows: groups.value.unknown }
].filter(group => group.rows.length || group.empty))
let timer
let controller

async function load(nextPage) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  retryPage.value = null
  controller = new AbortController()
  try {
    const res = await $fetch('/api/kaiqiu/my-events', {
      params: { page: nextPage }, retry: 0, signal: controller.signal
    })
    const result = res?.data
    if (!res?.ok || result?.page !== nextPage || !Array.isArray(result.events)) throw new Error()
    if (result.uid !== props.uid) {
      events.value = []
      page.value = 0
      more.value = false
      error.value = '登录账号已变更，请关闭个人信息后重新打开。'
      return
    }
    const previous = nextPage === 1 ? [] : events.value
    const merged = new Map(previous.map(item => [item.eventid, item]))
    for (const item of result.events) merged.set(item.eventid, item)
    const stalled = merged.size === previous.length && result.hasMore
    incomplete.value = Boolean((nextPage > 1 && incomplete.value) || result.incomplete || stalled)
    events.value = [...merged.values()]
    more.value = result.hasMore && !stalled
    page.value = nextPage
    now.value = Date.now()
  } catch {
    error.value = '参赛记录读取失败，请重试。'
    retryPage.value = nextPage
  } finally {
    loading.value = false
  }
}
onMounted(() => {
  load(1)
  timer = setInterval(() => { now.value = Date.now() }, 30000)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  controller?.abort()
})
</script>

<template>
  <div class="my-events">
    <div class="source">
      <span>开球网 · 本人参赛 · 北京时间</span>
      <button v-if="page" :disabled="loading" @click="load(1)">刷新</button>
    </div>
    <p v-if="error" class="warning" role="alert">{{ error }}
      <button v-if="retryPage" @click="load(retryPage)">重试</button>
    </p>
    <p v-if="incomplete" class="warning" role="status">部分记录缺失或重复，列表可能不完整。</p>
    <template v-if="page">
      <section v-for="section in sections" :key="section.key" :class="section.key">
        <h3>{{ section.name }} <span>{{ section.rows.length }}</span></h3>
        <p v-if="!section.rows.length" class="empty">
          {{ incomplete || (more && !groups.recent.length) ? '已加载的记录中暂无此类比赛。' : section.empty }}
        </p>
        <button v-for="event in section.rows" :key="event.eventid" class="event"
          aria-haspopup="dialog" @click="emit('open', event.eventid, $event.currentTarget)">
          <span class="calendar" v-if="event.starttime">
            <b>{{ event.starttime.slice(5, 10).replace('-', '/') }}</b>
            <span>{{ event.starttime.slice(11) }}</span>
          </span>
          <span class="info">
            <strong>{{ event.title }}</strong>
            <span class="meta">
              <span v-if="event.starttime">{{ event.starttime.slice(0, 4) }} 年</span>
              <span v-if="event.region">{{ event.region }}</span>
              <em v-if="section.key === 'upcoming'">待开赛</em>
              <em v-else-if="scores?.[event.eventid]?.score">赛后 {{ scores[event.eventid].score }} 分</em>
            </span>
          </span>
          <span class="arrow" aria-hidden="true">›</span>
        </button>
      </section>
    </template>
    <p v-if="loading" role="status">正在读取参赛记录…</p>
    <button v-else-if="more && !error" class="more" @click="load(page + 1)">加载更多比赛</button>
    <p v-if="page" class="note">按开赛时间分组。已开赛的记录包含未计分场次，实际出席和缴费状态请以赛事详情为准。</p>
  </div>
</template>

<style scoped>
button { color: #087060; background: none; border: none; font: inherit; border-radius: 8px; }
button:disabled { cursor: wait; opacity: .6; }
.source, .meta, h3, .event { display: flex; align-items: center; gap: 8px; }
.source, .meta, .note, .empty { color: #526d69; font-size: 12px; }
.source { justify-content: space-between; min-height: 30px; }
.source button, .warning button { padding: 6px; font-weight: 600; }
.warning { color: #94460e; }
h3 { margin: 14px 0 8px; font-size: 15px; }
h3 span { font: 600 12px system-ui; padding: 2px 7px; border-radius: 12px; background: #eaf5f3; color: #107060; }
.event { width: 100%; text-align: left; padding: 12px 8px; gap: 12px; color: #163d38; }
.event + .event { border-top: 1px solid #e4eeeb; }
.calendar { display: grid; gap: 3px; justify-items: center; font: 12px system-ui; color: #506d68; min-width: 50px; }
.calendar b { font-size: 15px; color: #17534a; }
.info { flex: 1; overflow-wrap: anywhere; line-height: 1.5; }
.meta { flex-wrap: wrap; gap: 2px 8px; margin-top: 4px; }
em { font-style: normal; font-weight: 600; color: #087060; }
.arrow { font-size: 22px; color: #60847e; }
.upcoming .event { background: #eff9f6; box-shadow: inset 3px 0 #168874; }
.event:hover, .more:hover, .source button:hover { background: #e5f4ef; }
.more { width: 100%; padding: 10px; border: 1px solid #c5ddd6; margin-top: 10px; }
.note { line-height: 1.7; margin-bottom: 0; }
@media (min-width: 761px) {
  section { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 14px; }
  h3, .empty { grid-column: 1 / -1; margin-bottom: 0; }
  h3 { font-size: 16px; margin-top: 18px; }
  .event { border: 1px solid #e0ebe8; border-radius: 12px; padding: 14px; }
  .event:hover { border-color: #98c9bf; }
  .calendar { border-right: 1px solid #dceae7; padding-right: 12px; }
  .calendar b { font-size: 16px; color: #08776d; }
  .meta { margin-top: 6px; }
}
</style>
