<script setup>
const props = defineProps({ rows: { type: Array, required: true } })
const selected = ref(null)
const gradientId = useId()
const rows = computed(() => [...props.rows].reverse())
const active = computed(() => selected.value ?? rows.value.length - 1)
const current = computed(() => rows.value[active.value])
function date(day) {
  return day.slice(0, 4) + '-' + day.slice(4, 6) + '-' + day.slice(6)
}
const chart = computed(() => {
  const values = rows.value.map(r => r.score).filter(Number.isFinite)
  if (!values.length) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const step = [10, 20, 25, 50, 100, 200, 500, 1000, 2000].find(v => (max - min) / v <= 3.8) || 2500
  const lo = Math.floor((min - step * 0.25) / step) * step
  const hi = Math.max(lo + 2 * step, Math.ceil((max + step * 0.75) / step) * step)
  const y = n => 142 - (n - lo) / (hi - lo) * 123
  const ticks = Array.from({length: (hi - lo) / step + 1}, (_, i) => lo + step * i)
  const times = rows.value.map(row => Date.parse(date(row.date)))
  const first = times[0]
  const span = times.at(-1) - first
  const x = i => span > 0 ? 40 + (times[i] - first) / span * 329 : 204
  const points = rows.value.map((r, i) => ({ x: x(i), y: r.score ? y(r.score) : null, score: r.score }))
  const line = points.map((p,i) => p.y === null ? '' :
    (points[i - 1]?.y == null ? 'M' : 'L') + p.x + ' ' + p.y).join(' ')
  // 不跨年的时间轴仅标注月日，短周期避免多次显示同一天。
  const days = span / 86400000
  const sameYear = rows.value[0].date.slice(0, 4) === rows.value.at(-1).date.slice(0, 4)
  const divisions = Math.min(sameYear ? 4 : 3, days)
  const labels = divisions ? Array.from({ length: divisions + 1 }, (_, i) => {
    const offset = Math.round(i * days / divisions)
    return {
      x: 40 + 329 * offset / days,
      text: new Date(first + offset * 86400000).toISOString().slice(sameYear ? 5 : 0, 10)
    }
  }) : [{ x: 204, text: date(rows.value[0].date) }]
  const area = points.map((p, i) => {
    if (p.y == null) return ''
    const start = points[i - 1]?.y == null ? 'M' + p.x + ' 142' : ''
    const end = points[i + 1]?.y == null ? 'L' + p.x + ' 142Z' : ''
    return start + 'L' + p.x + ' ' + p.y + end
  }).join(' ')
  const indices = [active.value, points.findIndex(p => p.score === max), points.findIndex(p => p.score === min)]
  const annotations = []
  for (const i of new Set(indices)) {
    const p = points[i]
    if (p.y == null) continue
    const label = { x: p.x, y: p.y - 10, score: p.score }
    if (!annotations.some(a => Math.abs(a.x - label.x) < 32 && Math.abs(a.y - label.y) < 14)) annotations.push(label)
  }
  return { ticks, y, labels, points, line, area, annotations }
})
function selectPoint(event) {
  const box = event.currentTarget.getBoundingClientRect()
  const x = (event.clientX - box.left) * 400 / box.width
  const points = chart.value.points
  const y = (event.clientY - box.top) * 168 / box.height
  const distance = p => Math.abs(p.x - x)
  selected.value = points.reduce((best, p, i) => {
    const previous = points[best]
    if (p.x === previous.x && p.y != null && (previous.y == null || Math.abs(y - p.y) < Math.abs(y - previous.y))) return i
    return distance(p) < distance(previous) ? i : best
  }, 0)
}
</script>

<template>
  <section class="trend">
    <div class="heading">
      <h3>积分趋势</h3>
      <span>最近 {{ rows.length }} 场比赛</span>
    </div>
    <svg v-if="chart" viewBox="0 0 400 168" aria-hidden="true" @pointermove="selectPoint" @click="selectPoint">
      <defs>
        <linearGradient :id="gradientId" x1="0" y1="0" x2="0" y2="1">
          <stop stop-color="#0baa91" stop-opacity=".23" />
          <stop offset="1" stop-color="#0baa91" stop-opacity=".02" />
        </linearGradient>
      </defs>
      <g v-for="v in chart.ticks" :key="v">
        <path :d="'M40 ' + chart.y(v) + 'H369'" stroke="#dfeae7" stroke-dasharray="3 3" />
        <text x="30" :y="chart.y(v)+3" text-anchor="end">{{ v }}</text>
      </g>
      <text v-for="tick in chart.labels" :key="tick.x" :x="tick.x" y="159">{{ tick.text }}</text>
      <path :d="chart.area" :fill="'url(#' + gradientId + ')'" />
      <path :d="chart.line" stroke="#079785" stroke-width="2.1" fill="none" stroke-linejoin="round" />
      <g v-for="(p,i) in chart.points" :key="i">
        <template v-if="p.y !== null">
          <circle v-if="active === i" :cx="p.x" :cy="p.y" r="7" fill="#079785" opacity=".18"/>
          <circle :cx="p.x" :cy="p.y" :r="active === i ? 3.8 : 2.2" fill="#079785" stroke="white" :stroke-width="active === i ? 1.3 : .6" />
        </template>
      </g>
      <text v-for="a in chart.annotations" :key="a.x" class="mark" :x="a.x" :y="a.y">{{ a.score }}</text>
    </svg>
    <div class="picked">
      <div>
        <time>{{ date(current.date) }}</time>
        <p>{{ current.title || '比赛记录' }}</p>
      </div>
      <strong>{{ current.score ?? '待确认' }}{{ current.score ? ' 分' : '' }}</strong>
    </div>
    <details>
      <summary>查看逐场积分</summary>
      <div class="records">
        <button v-for="(row, i) in props.rows" :key="i" :aria-pressed="active === rows.length - 1 - i"
          @click="selected = rows.length - 1 - i" @focus="selected = rows.length - 1 - i">
          <time>{{ date(row.date) }}</time>
          <span>{{ row.title || '赛后积分' }}</span>
          <strong>{{ row.score ?? '待确认' }}</strong>
        </button>
      </div>
    </details>
  </section>
</template>

<style scoped>
.trend { padding: 18px 22px 12px; }
.heading, .picked { display: flex; justify-content: space-between; align-items: center; gap: 14px; }
h3 { font-size: 16px; margin: 0; }
.heading span, time { font-size: 12px; color: var(--muted); }
svg { width: 100%; display: block; cursor: crosshair; margin: 9px 0; }
text { fill: #607b77; font: 9px system-ui; }
text:not([text-anchor]) { text-anchor: middle; }
.mark { fill: #057569; font: 600 10px Arial; paint-order: stroke; stroke: #fff; stroke-width: 3px; }
.picked { padding: 10px 14px; background: #f1f8f6; border-radius: 10px; }
.picked p { margin: 3px 0 0; line-height: 1.5; font-size: 13px; }
strong { color: var(--accent); white-space: nowrap; }
.picked strong { font-size: 16px; }
summary { cursor: pointer; font-size: 13px; padding: 12px 0 3px; color: var(--accent); text-align: center; }
.records { max-height: 205px; overflow: auto; margin-top: 8px; }
button { border: 0; background: none; display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: center; padding: 10px 7px; width: 100%; border-radius: 6px; font-size: 13px; text-align: left; color: var(--ink); }
button:hover, button[aria-pressed=true] { background: #eaf7f3; }
@media (min-width: 761px) and (max-height: 830px) {
  .trend { padding-block: 14px 9px; }
  svg { max-width: 490px; margin: 4px auto; }
  .picked { padding-block: 8px; }
  summary { padding-top: 8px; }
}
@media (max-width: 940px) {
  .trend { padding: 16px 14px 12px; }
  text { font-size: 10.5px; }
  .mark { font-size: 12px; }
}
</style>
