<!-- app/components/MatchCard.vue -->
<script setup>
import { isCompetitionGroup, judgeMatch, parseRatingHint } from '#shared/filter.js'

const props = defineProps({
  match: { type: Object, required: true },
  selected: { type: Boolean, default: false },
  groups: { type: Array, default: null },
  myRating: { type: Number, default: null },
  ratingState: { type: String, default: 'none' } // playable|not-playable|no-group-data|pending|none
})
const emit = defineEmits(['select'])

const RATING_LABEL = {
  playable: '可报', 'not-playable': '不可报', 'no-group-data': '暂无积分分组',
  pending: '积分加载中…', none: ''
}

const bestGroup = computed(() => {
  const competitionGroups = (props.groups || []).filter(isCompetitionGroup)
  if (!competitionGroups.length) return null

  if (Number.isFinite(props.myRating)) {
    const playableGroup = competitionGroups.find((group) =>
      judgeMatch([group], props.myRating) === 'playable'
    )
    if (playableGroup) return playableGroup
  }

  return competitionGroups.slice().sort((a, b) =>
    (a.point2 - a.point1) - (b.point2 - b.point1)
  )[0]
})
</script>

<template>
  <div
    :id="'card-' + props.match.eventid"
    :data-eventid="props.match.eventid"
    class="card"
    :class="{ selected: props.selected }"
    role="button"
    tabindex="0"
    :aria-label="`查看赛事详情：${props.match.title}`"
    @click="emit('select', props.match.eventid)"
    @keydown.enter.prevent="emit('select', props.match.eventid)"
    @keydown.space.prevent="emit('select', props.match.eventid)"
  >
    <div class="row1">
      <span class="title">{{ props.match.title }}</span>
      <span v-if="RATING_LABEL[props.ratingState]" class="badge" :class="props.ratingState">
        {{ RATING_LABEL[props.ratingState] }}
      </span>
    </div>
    <div class="meta">
      <span>🗓 {{ props.match.starttime || '-' }}</span>
      <span v-if="props.match.juli != null">📍 {{ props.match.juli.toFixed(1) }}km</span>
      <span :class="{ dim: props.match.status !== '报名中' }">{{ props.match.status || '-' }}</span>
      <span v-if="bestGroup" class="group-chip">
        {{ bestGroup.name }}（{{ bestGroup.point1 || 0 }}~{{ bestGroup.point2 || 0 }}）
      </span>
      <span v-else-if="parseRatingHint(props.match.title)" class="hint">
        标题含 U{{ parseRatingHint(props.match.title) }}
      </span>
    </div>
    <div class="meta2">
      <span>🏟 {{ props.match.arenaName || '-' }}</span>
      <span>👥 {{ props.match.membernum }} 人已报</span>
      <span class="dim">截止 {{ props.match.deadline || '-' }}</span>
    </div>
  </div>
</template>

<style scoped>
.card { border: 1px solid #dbe8e6; border-left: 3px solid #a8c9c4; border-radius: 8px; padding: 13px 14px; margin-bottom: 9px; cursor: pointer; background: #fff; transition: border-color .15s, background-color .15s; }
.card:hover { border-color: #73aea5; background: #f7fbfa; }
.card:focus-visible { outline: 3px solid #16837c; outline-offset: 2px; }
.card.selected { border-color: #167970; border-left-color: #167970; background: #eff9f6; }
.row1 { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
.title { color: #163e3a; font-size: 15px; font-weight: 700; line-height: 1.45; }
.meta, .meta2 { display: flex; gap: 6px 14px; flex-wrap: wrap; margin-top: 8px; color: #47635f; font-size: 12.5px; line-height: 1.5; }
.meta > span:first-child { color: #176e66; font-weight: 700; }
.dim { color: #778d8a; }
.badge { font-size: 12px; padding: 1px 8px; border-radius: 10px; white-space: nowrap; }
.badge.playable { background: #dcfce7; color: #166534; }
.badge.not-playable { background: #f1f1f1; color: #888; }
.badge.no-group-data, .badge.pending { background: #fef9c3; color: #854d0e; }
.hint { color: #9a3412; }
.group-chip { color: #0369a1; background: #e0f2fe; border-radius: 10px; padding: 1px 7px; }
</style>
