<!-- app/components/MatchList.vue -->
<script setup>
const props = defineProps({
  matches: { type: Array, default: () => [] },
  selectedId: { type: String, default: '' },
  groupsByEvent: { type: Object, default: () => ({}) },
  myRating: { type: Number, default: null },
  ratingStateOf: { type: Function, required: true },
  loading: { type: Boolean, default: false },
  exhausted: { type: Boolean, default: false }
})
const emit = defineEmits(['select', 'load-more', 'visible'])

const listEl = ref(null)

function onScroll() {
  const el = listEl.value
  if (!el) return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 60) {
    if (!props.loading && !props.exhausted && props.matches.length) emit('load-more')
  }
}

// 以列表容器为观察根：只有滚入（或贴近）视野的卡片才请求积分详情，
// 避免一次搜索打出几十个上游请求。默认视口作根在嵌套滚动容器里判断不准。
let observer = null
let visibleBatch = new Set()
let flushTimer = null

function flushVisible() {
  if (!visibleBatch.size) return
  emit('visible', [...visibleBatch])
  visibleBatch.clear()
}

function observeNewCards() {
  if (!listEl.value) return
  if (observer === null) {
    if (typeof IntersectionObserver === 'undefined') return
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const id = entry.target.getAttribute('data-eventid')
        if (id) visibleBatch.add(id)
      }
      clearTimeout(flushTimer)
      flushTimer = setTimeout(flushVisible, 200)
    }, { root: listEl.value, rootMargin: '300px 0px' })
  }
  for (const el of listEl.value.querySelectorAll('.card:not([data-observed])')) {
    el.setAttribute('data-observed', '1')
    observer.observe(el)
  }
}

watch(
  () => [props.matches, props.loading],
  ([, loading]) => {
    if (loading) {
      // 流式翻页期间列表反复重排，此时观察会让每张卡都路过视口而触发请求；
      // 等搜索落定后再观察，只有真正可见的卡片才加载。
      clearTimeout(flushTimer)
      visibleBatch.clear()
      observer?.disconnect()
      observer = null
      return
    }
    nextTick(observeNewCards)
  },
  { immediate: true, deep: false }
)

onMounted(() => {
  if (!props.loading) nextTick(observeNewCards)
})
onBeforeUnmount(() => {
  clearTimeout(flushTimer)
  observer?.disconnect()
})
</script>

<template>
  <div ref="listEl" class="match-list" @scroll="onScroll">
    <slot />
    <div v-if="props.loading && !props.matches.length" class="skeleton-wrap" aria-hidden="true">
      <div v-for="n in 5" :key="n" class="skeleton" />
    </div>
    <MatchCard
      v-for="m in props.matches"
      :key="m.eventid"
      :match="m"
      :selected="m.eventid === props.selectedId"
      :groups="props.groupsByEvent[m.eventid] === 'pending' ? null : (props.groupsByEvent[m.eventid] ?? null)"
      :my-rating="props.myRating"
      :rating-state="props.ratingStateOf(m)"
      @select="(id) => emit('select', id)"
    />
    <div v-if="props.loading && props.matches.length" class="state">加载中…</div>
    <div v-else-if="props.exhausted && props.matches.length" class="state">没有更多了</div>
  </div>
</template>

<style scoped>
.match-list { overflow-y: auto; }
.state { text-align: center; color: #999; padding: 10px 0; font-size: 12.5px; }
.skeleton { height: 74px; border-radius: 8px; margin-bottom: 8px;
  background: linear-gradient(90deg, #f1f1f1 25%, #e9e9e9 37%, #f1f1f1 63%);
  background-size: 400% 100%; animation: shimmer 1.2s infinite; }
@keyframes shimmer { 0% { background-position: 100% 0; } 100% { background-position: 0 0; } }
</style>
