<!-- app/pages/index.vue -->
<script setup>
import { applyFilters, defaultFilterState, judgeMatch } from '#shared/filter.js'
import { useMatches } from '../composables/useMatches.js'

const mapAvailable = ref(true)
const center = ref(null) // {lat, lng}
const filterState = reactive(defaultFilterState())
const selectedId = ref('')
const profileOpen = ref(false)

function useProfileScore(score) {
  filterState.rating = { ...filterState.rating, type: 'mine', myRating: score }
}

const {
  city, matches, loading, error, exhausted, capped, groupsByEvent, failedGroupIds, ensureGroups, search, retrySearch, loadMore, invalidate
} = useMatches()

const matchesWithGroups = computed(() =>
  matches.value.map((match) => ({
    ...match,
    groups: Array.isArray(groupsByEvent.value[match.eventid])
      ? groupsByEvent.value[match.eventid]
      : undefined
  }))
)

const filtered = computed(() =>
  center.value ? applyFilters(matchesWithGroups.value, filterState) : []
)

const selectedMatch = computed(() =>
  filtered.value.find((m) => m.eventid === selectedId.value) || null
)

const detailCandidates = computed(() => {
  if (!center.value) return []
  return applyFilters(matches.value, {
    ...filterState,
    rating: { type: 'none', myRating: null, min: null, max: null }
  })
})

const failedCandidateIds = computed(() =>
  detailCandidates.value.map((match) => match.eventid).filter((id) => failedGroupIds.value[id] && groupsByEvent.value[id] !== 'pending')
)
const groupsPending = computed(() => needsAllGroups.value && detailCandidates.value.some((match) =>
  groupsByEvent.value[match.eventid] === 'pending' || groupsByEvent.value[match.eventid] === undefined
))

function ratingStateOf(match) {
  const groups = groupsByEvent.value[match.eventid]
  if (groups === undefined) return 'none'
  if (groups === 'pending') return 'pending'
  if (!Number.isFinite(filterState.rating.myRating)) return 'none'
  return judgeMatch(groups, filterState.rating.myRating)
}

// 仅在启用积分筛选时才需要全量分组（否则无法判定/过滤）；其余情况按卡片可见性按需加载
const needsAllGroups = computed(() => {
  const r = filterState.rating
  if (r.type === 'mine') return Number.isFinite(r.myRating)
  if (r.type === 'range') return r.min != null || r.max != null
  return false
})

watch([detailCandidates, needsAllGroups], ([candidates, needAll]) => {
  if (needAll) ensureGroups(candidates.map((match) => match.eventid))
}, { immediate: true })

// 浏览时按视口可见卡片加载积分详情（子组件已按列表容器做 IO 观察与 200ms 合批）
function onCardsVisible(eventids) {
  ensureGroups(eventids)
}

watch(selectedId, (id) => {
  if (!id) return
  nextTick(() => {
    document.getElementById(`card-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
})

const markerList = computed(() =>
  filtered.value.map((m) => ({
    eventid: m.eventid, lat: m.lat, lng: m.lng, title: m.title, status: m.status
  }))
)

let debounceTimer = null
const searchPending = ref(false)
function cancelPendingSearch() {
  clearTimeout(debounceTimer)
  debounceTimer = null
  searchPending.value = false
}
function onNewIntent(kind) {
  if (debounceTimer !== null && center.value) {
    cancelPendingSearch()
    if (kind !== 'center') search(center.value)
  }
}
function onMapCenter(c) {
  cancelPendingSearch()
  invalidate()
  center.value = c
  searchPending.value = true
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    searchPending.value = false
    search(c)
  }, 800) // spec：防抖 800ms
}

function onManualSearch(c) {
  cancelPendingSearch()
  center.value = c
  search(c)
}
onBeforeUnmount(() => { cancelPendingSearch(); invalidate() })

function onLoadMore() {
  if (center.value) loadMore(center.value)
}
</script>

<template>
  <div class="page">
    <header class="topbar">
      <strong>开球网周边赛事查询</strong>
      <span v-if="city">城市：{{ city }}</span>
      <span v-else-if="center" class="dim">城市未知（仍按坐标查询）</span>
      <span v-if="center" class="dim">已拉取 {{ matches.length }} 场，命中 {{ filtered.length }} 场</span>
      <span v-if="error" class="error topbar-error">
        {{ error }}
        <button @click="center && retrySearch(center)">重试</button>
      </span>
      <button class="my-profile" aria-haspopup="dialog" @click="profileOpen = true">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21v-1a7 6 0 0 1 7-6h2a7 6 0 0 1 7 6v1" />
        </svg>
        个人信息
      </button>
    </header>
    <MyProfileDialog v-if="profileOpen" @close="profileOpen = false" @use-score="useProfileScore" />
    <p v-if="capped" role="status" class="warn">已达到查询页数上限，赛事结果可能不完整。</p>
    <p v-if="needsAllGroups && failedCandidateIds.length" role="status" class="warn">
      {{ failedCandidateIds.length }} 场赛事的组别获取失败，积分筛选结果可能不完整。
      <button @click="ensureGroups(failedCandidateIds)">重试组别</button>
    </p>
    <div class="body">
      <section class="left">
        <template v-if="mapAvailable">
          <MapPanel
            :center="center"
            :radius-km="filterState.radiusKm ?? 10"
            :markers="markerList"
            :selected-id="selectedId"
            @update:center="onMapCenter"
            @locate="onManualSearch"
            @intent="onNewIntent"
            @select="(id) => (selectedId = id)"
            @unavailable="mapAvailable = false"
          />
        </template>
        <template v-else>
          <p class="warn">⚠ 地图不可用（Key 无效或加载失败），已切换手动输入模式，查询功能不受影响</p>
          <ManualLocationForm @search="onManualSearch" />
        </template>
      </section>
      <aside class="right">
        <FilterBar :state="filterState" @update:state="(state) => Object.assign(filterState, state)" />
        <div class="list-heading"><strong>附近赛事</strong><span v-if="center">{{ filtered.length }} 场符合条件</span></div>
        <MatchList
          :matches="filtered"
          :selected-id="selectedId"
          :groups-by-event="groupsByEvent"
          :my-rating="filterState.rating.myRating"
          :rating-state-of="ratingStateOf"
          :loading="loading"
          :exhausted="exhausted"
          @select="(id) => (selectedId = id)"
          @visible="onCardsVisible"
          @load-more="onLoadMore"
        >
          <div v-if="!center" class="state">点击地图或输入经纬度开始查询</div>
          <div v-else-if="searchPending" class="state" role="status">等待查询附近赛事…</div>
          <div v-else-if="!loading && !filtered.length && groupsPending" class="state">正在获取组别信息，筛选结果尚未完整。</div>
          <div v-else-if="!loading && !filtered.length && (error || (needsAllGroups && failedCandidateIds.length))" class="state">部分数据获取失败，无法确认筛选结果；请重试。</div>
          <div v-else-if="!loading && !filtered.length && capped" class="state">已达到页数上限，无法确认是否有更多符合条件的赛事。</div>
          <div v-else-if="!loading && !filtered.length" class="state">
            周边无赛事——试试放大半径、放宽筛选或移动中心点
          </div>
        </MatchList>
      </aside>
    </div>
    <MatchDetailModal
      v-if="selectedId"
      :key="selectedId"
      :eventid="selectedId"
      :my-rating="filterState.rating.myRating"
      :match="selectedMatch"
      @close="selectedId = ''"
    />
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; height: 100vh; height: 100dvh; background: #f2f7f6; }
.topbar { display: flex; flex-wrap: wrap; gap: 8px 18px; align-items: baseline; padding: 12px 18px; border-bottom: 1px solid #d5e5e2; background: #fff; }
.topbar strong { color: #123c3b; font-size: 17px; letter-spacing: .02em; }
.my-profile { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; background: #edf8f5; color: #11665e; border: 1px solid #b9dcd5; border-radius: 8px; padding: 7px 12px; font: inherit; font-weight: 600; }
.my-profile:hover { background: #dbf2ec; }
.body { flex: 1; display: flex; min-height: 0; }
.left { width: 45%; min-width: 380px; padding: 12px; border-right: 1px solid #dbe7e5; display: flex; flex-direction: column; }
.right { flex: 1; min-width: 0; padding: 16px 18px 10px; overflow: hidden; display: flex; flex-direction: column; background: #f8fbfa; }
.list-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 16px 0 10px; color: #163e3a; }
.list-heading strong { font-size: 15px; }
.list-heading span { color: #6b8583; font-size: 12px; }
.right :deep(.match-list) { flex: 1; min-height: 0; }
.dim { color: #999; }
.error { color: #b91c1c; }
.topbar-error { display: inline-flex; gap: 8px; align-items: center; }
.warn { color: #92400e; background: #fef3c7; border-radius: 6px; padding: 8px 10px; }
.state { color: #999; text-align: center; padding: 30px 0; }
@media (max-width: 900px) {
  .page { height: auto; min-height: 100dvh; }
  .body { flex-direction: column; }
  .left { width: auto; min-width: 0; height: clamp(220px, 38vh, 380px); flex: 0 0 auto; border-right: 0; border-bottom: 1px solid #dbe7e5; }
  .right { flex: 1; min-height: 420px; overflow: visible; padding: 12px 14px; }
  .right :deep(.match-list) { min-height: 240px; max-height: 65vh; }
}
</style>
