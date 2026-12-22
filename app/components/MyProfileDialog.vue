<script setup>
const props = defineProps({
  player: { type: Object, default: null },
  myRating: { type: Number, default: null }
})
const titleId = useId()
const guideId = useId()
const emit = defineEmits(['close', 'use-score'])
const dialog = ref(null)
const showEvents = ref(false)
const detailId = ref('')
let lastButton
let scrollTop = 0
function dismiss() {
  dialog.value.close()
  emit('close')
}
function openDetail(id, button) {
  lastButton = button
  scrollTop = dialog.value.scrollTop
  dialog.value.close()
  detailId.value = id
}
async function returnToEvents() {
  detailId.value = ''
  await nextTick()
  if (!dialog.value) return
  dialog.value.showModal()
  dialog.value.scrollTop = scrollTop
  lastButton?.focus({ preventScroll: true })
}
const data = ref(null)
const loading = ref(false)
const error = ref('')
const avatarFailed = ref(false)
const avatar = computed(() => data.value?.details?.avatar || '')

const details = computed(() => data.value?.details)
const displayName = computed(() => data.value?.name || props.player?.name || '开球网用户')
const nickname = computed(() => details.value?.nickname || props.player?.nickname)
const sex = computed(() => details.value?.sex || ({ 1: '男', 2: '女' })[props.player?.sex])
const latest = computed(() => data.value?.scores?.recent?.[0])
const score = computed(() => details.value?.score ?? latest.value?.score)
const trend = computed(() => data.value?.scores?.trend ?? data.value?.scores?.recent ?? [])
const recentPeak = computed(() => Math.max(0, ...trend.value.map(row => row.score ?? 0)) || null)
const showHelp = ref(false)
const recentSection = ref(null)
const recentLimit = ref(5)
const recentEvents = computed(() => {
  const events = new Map()
  for (const row of trend.value) {
    if (!row.eventid || events.has(row.eventid)) continue
    const result = data.value.scores.eventScores[row.eventid]
    events.set(row.eventid, { ...row, score: result.score })
  }
  return [...events.values()]
})
function goToRecent() {
  recentSection.value?.focus({ preventScroll: true })
  recentSection.value?.scrollIntoView({ block: 'start' })
}
const calendarDate = computed(() => {
  const d = details.value?.snapshotDate || details.value?.updated
  return d?.replace(/^(\d{4})-(\d{1,2})-(\d{1,2})$/, '$1年$2月$3日')
})
const stats = computed(() => [
  ['胜场', details.value?.wins], ['负场', details.value?.losses],
  ['最长连胜', details.value?.streak], ['金牌', details.value?.golds],
  ['参赛城市', details.value?.cities]
].filter(([, value]) => value != null))
const facts = computed(() => [
  ['性别', sex.value], ['所在', details.value?.region],
  ['底板', details.value?.blade], ['正手', details.value?.forehand],
  ['反手', details.value?.backhand],
  ['参赛项目', props.player?.groupName],
  ['名单序号', props.player?.number],
  ['参赛积分', details.value?.annualScore && props.player?.score],
  ['近期参赛', props.player && recentEvents.value.length ? recentEvents.value.length + ' 场已计分' : ''],
  ['UID', !props.player || details.value?.rank ? data.value?.uid : '']
].filter(([, value]) => value))
async function toggleEvents() {
  showEvents.value = !showEvents.value
  showHelp.value = false
  await nextTick()
  dialog.value.scrollTop = 0
}
async function load() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  data.value = null
  avatarFailed.value = false
  recentLimit.value = 5
  try {
    const res = props.player
      ? await $fetch('/api/kaiqiu/player-profile', { params: { uid: props.player.uid }, retry: 0 })
      : await $fetch('/api/kaiqiu/my-profile', { retry: 0 })
    if (res?.ok && (!props.player || res.data?.uid === props.player.uid)) {
      data.value = res.data
      showHelp.value = false
    } else error.value = res?.error || '暂时无法读取个人信息。'
  } catch {
    error.value = '读取失败，请在本机打开页面并检查网络。'
  } finally {
    loading.value = false
  }
}
function applyScore() {
  emit('use-score', score.value)
  dismiss()
}
onMounted(() => {
  dialog.value.showModal()
  load()
})
</script>

<template>
  <MatchDetailModal v-if="detailId" :eventid="detailId" :my-rating="player ? myRating : score" @close="returnToEvents" />
  <dialog ref="dialog" :aria-labelledby="titleId" @cancel.prevent="dismiss" @click.self="dismiss">
    <div class="profile">
      <header>
        <button v-if="showEvents" class="icon" aria-label="返回个人主页" @click="toggleEvents">
          <svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7" /></svg>
        </button>
        <h2 :id="titleId">{{ player ? '选手主页' : showEvents ? '我的比赛' : '个人主页' }}</h2>
        <div class="tools">
          <template v-if="data && !showEvents">
            <button class="refresh" aria-label="刷新资料" title="刷新资料" @click="load">
              <svg viewBox="0 0 24 24"><path d="M20 10a8 8 0 0 0-14-4L3 9m0-5v5h5m-4 5a8 8 0 0 0 14 4l3-3m0 5v-5h-5" /></svg>
              <span>刷新资料</span>
            </button>
            <button v-if="!player" class="switch" @click="toggleEvents">
              <svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M7 3v4m10-4v4M8 15h2m4 0h2"/></svg>
              我的比赛
            </button>
          </template>
          <button class="icon" :aria-label="player ? '关闭选手主页' : '关闭个人信息'" @click="dismiss">
            <svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>
          </button>
        </div>
      </header>
      <p v-if="loading" class="state" role="status">正在读取{{ player ? player.name + '的资料' : '开球网个人信息' }}…</p>
      <div v-else-if="error" class="state" role="alert">
        <p>{{ error }}</p>
        <button class="switch" @click="load">重新加载</button>
      </div>
      <template v-else-if="data">
        <KeepAlive>
          <MyEvents v-if="!player && showEvents" :key="data.uid" :uid="data.uid" :scores="data.scores?.eventScores" @open="openDetail" />
        </KeepAlive>
        <div v-if="!showEvents" class="overview">
          <div class="hero">
            <svg class="paddle" viewBox="0 0 180 164" aria-hidden="true">
              <g transform="rotate(36 100 74)">
                <path d="M82 114 80 174q20 9 40 0l-2-60" fill="#fff" />
                <ellipse cx="100" cy="67" rx="63" ry="69" fill="#fff"/>
                <path d="M52 110h96" stroke="#11726c" stroke-width="7"/>
              </g>
              <circle cx="30" cy="32" r="13" fill="#fff"/>
            </svg>
            <div class="identity">
              <img v-if="avatar && !avatarFailed" class="avatar" :src="avatar" alt="" referrerpolicy="no-referrer" @error="avatarFailed = true" />
              <span v-else class="avatar" aria-hidden="true">{{ Array.from(displayName)[0] }}</span>
              <div>
                <h1>{{ displayName }}</h1>
                <p v-if="nickname && nickname !== displayName">{{ nickname }}</p>
              </div>
            </div>
            <div v-if="!player || details?.rank" class="rank">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v6a6 6 0 0 1-12 0zM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v6m-5 0h10"/></svg>
              全国排名 <b>{{ details?.rank ?? '—' }}</b>
            </div>
            <p v-else class="rank">选手编号 <b>{{ data.uid }}</b></p>
            <dl class="scores">
              <div v-if="player && !details?.score"><dt>最新赛后</dt><dd>{{ latest?.score ?? '—' }}</dd></div>
              <div v-else><dt>当前积分</dt><dd>{{ details?.score ?? '—' }}</dd></div>
              <div v-if="player && !details?.annualScore"><dt>参赛积分</dt><dd>{{ player.score ?? '—' }}</dd></div>
              <div v-else>
                <dt><button class="explain" :aria-expanded="showHelp" :aria-controls="guideId" @click="showHelp = !showHelp">年度积分 <span>?</span></button></dt>
                <dd>{{ details?.annualScore ?? '—' }}</dd>
              </div>
              <div v-if="player && !details?.peak"><dt>近期最高</dt><dd>{{ recentPeak ?? '—' }}</dd></div>
              <div v-else><dt>历史最高</dt><dd>{{ details?.peak ?? '—' }}</dd></div>
            </dl>
            <button class="updated" @click="showHelp = !showHelp" :aria-expanded="showHelp" :aria-controls="guideId">
              <template v-if="player && !details?.score && latest">赛后记录截至 {{ latest.date.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3') }} · 积分说明</template>
              <template v-else-if="details?.snapshotDate">小程序数据更新于{{ calendarDate }}</template>
              <template v-else-if="calendarDate">本数据更新于{{ calendarDate }}</template>
              <template v-else>查看积分来源与更新方式</template>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
            </button>
            <div :id="guideId" class="guide" v-show="showHelp">
              <p v-if="player">参赛积分取自本场名单。最新赛后和近期最高取自趋势图中的比赛记录，最多 40 场。同一天有多个不同赛后分时，不推算当天的最终积分。</p>
              <p>年度积分由开球网计算，受近十二个月的最高积分、参赛奖励和调整分等因素影响。</p>
              <p v-if="details?.snapshotDate">当前积分优先读取账号资料。{{ details.snapshotFields.map(k => ({ rank: '排名', annualScore: '年度积分', peak: '历史最高' })[k]).join('、') }}来自 {{ calendarDate }} 的小程序数据。</p>
              <p v-if="!player">如需同步，请在电脑微信打开“开球网 → 我的 → 我的积分”，停在主页顶部，在项目目录运行 <code>npm run profile:sync</code>，完成后刷新资料。</p>
              <a href="https://kaiqiuwang.cc/home/space-41-do-blog-id-144703.html" target="_blank" rel="noopener noreferrer">查看开球网年度积分规则</a>
            </div>
            <p v-if="!player && (!details?.score || !details?.peak || !details?.annualScore)" class="notice" role="status">
              部分积分暂不可用。<template v-if="!details?.score && latest?.score">最近赛后积分 {{ latest.score }} 分（{{ latest.date }}）。</template>
              <button @click="showHelp = true">如何同步</button>
            </p>
            <button v-if="player && recentEvents.length" class="action" @click="goToRecent">
              查看最近参赛
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16m-7-7 7 7 7-7"/></svg>
            </button>
            <button v-if="!player && score" class="action" @click="applyScore">
              用{{ details?.score ? '' : '赛后' }} {{ score }} 分筛选赛事
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
            </button>
          </div>
          <div class="performance">
            <ProfileTrend v-if="trend.length" :rows="trend" />
            <div v-else class="panel">
              <h3>积分趋势</h3>
              <p class="state">{{ data.scores ? '暂无比赛积分记录。' : '积分记录暂不可用。' }}</p>
            </div>
          </div>
          <section class="panel equipment" :class="{ 'player-facts': player }">
            <h3>个人资料</h3>
            <dl><div v-for="[key, value] in facts" :key="key"><dt>{{ key }}</dt><dd>{{ value }}</dd></div></dl>
          </section>
          <div class="extras">
            <section v-if="stats.length" class="panel stats">
              <h3>比赛统计</h3>
              <dl><div v-for="[key, value] in stats" :key="key"><dt>{{ key }}</dt><dd>{{ value }}</dd></div></dl>
            </section>
            <section v-if="details?.tags?.length" class="panel feedback">
              <h3>球友评价</h3>
              <ul><li v-for="item in details.tags" :key="item.name">{{ item.name }} <b>{{ item.count }}</b></li></ul>
            </section>
            <section v-if="data.scores?.regions?.length" class="panel places">
              <h3>参赛足迹</h3>
              <p>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3" /></svg>
                {{ data.scores.regions.join('、') }}
              </p>
            </section>
          </div>
          <section v-if="player && recentEvents.length" ref="recentSection" class="panel recent" tabindex="-1">
            <h3>最近参赛 <small>按赛事合并，最多展示最近 40 条积分记录</small></h3>
            <button v-for="event in recentEvents.slice(0, recentLimit)" :key="event.eventid"
              class="recent-row" aria-haspopup="dialog" @click="openDetail(event.eventid, $event.currentTarget)">
              <span>
                <strong>{{ event.title || '赛事 ' + event.eventid }}</strong>
                <small>{{ event.date.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3') }}　{{ event.city }}</small>
              </span>
              <b>{{ event.score ? '赛后 ' + event.score + ' 分' : '积分待确认' }}</b>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>
            </button>
            <button v-if="recentLimit < recentEvents.length" class="more" @click="recentLimit += 10">查看更多比赛</button>
          </section>
        </div>
      </template>
    </div>
  </dialog>
</template>

<style scoped>
dialog {
  --ink: #153b3b;
  --muted: #58736f;
  --accent: #08776d;
  --line: #dfeae7;
  width: min(1024px, calc(100% - 48px));
  max-width: 100%;
  max-height: calc(100dvh - 48px);
  padding: 0;
  border: 0;
  border-radius: 20px;
  color: var(--ink);
  background: #f3f7f6;
  box-shadow: 0 25px 90px #0c323e40;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}
dialog::backdrop { background: rgb(10 34 40 / 46%); backdrop-filter: blur(3px); }
.profile { overflow-wrap: anywhere; }
button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; background: none; border: none; border-radius: 9px; font: inherit; color: inherit; padding: 0; }
button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
svg:not(.paddle) { width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
header, .tools, .identity, .rank, .places p { display: flex; align-items: center; gap: 10px; }
header { position: sticky; top: 0; padding: 15px 20px 15px 26px; z-index: 2; background: white; border-bottom: 1px solid var(--line); }
.tools { margin-left: auto; }
.refresh, .icon { height: 36px; color: var(--muted); }
.icon { width: 36px; }
.icon svg { width: 22px; height: 22px; }
.refresh { padding: 0 10px; }
.refresh:hover, .icon:hover { color: var(--accent); background: #edf6f3; }
.switch { height: 36px; padding: 0 15px; color: white; background: var(--accent); font-weight: 600; }
.switch:hover { background: #065f56; }
h1,h2,h3,dl,dd,p,ul { margin: 0; }
h2 { font-size: 20px; }
h3 { font-size: 16px; line-height: 1.5; }
.state { padding: 52px 20px; text-align: center; color: var(--muted); }
.state button { margin-top: 16px; }
.my-events { background: white; padding: 18px 26px 24px; }
.overview { padding: 22px; display: grid; grid-template-columns: minmax(326px, 37%) minmax(0, 1fr); gap: 18px; }
.panel, .performance { background: white; border: 1px solid var(--line); border-radius: 15px; min-width: 0; }
.panel { padding: 18px 22px; }
.performance:has(> .panel) { align-self: start; }
.performance > .panel { border: 0; }
.overview:has(.extras:empty) .equipment { grid-column: 1 / -1; }
.extras:empty { display: none; }
.hero {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 14px;
  padding: 26px 24px 22px;
  border-radius: 16px;
  color: white;
  background: linear-gradient(132deg, #103c42, #07695f 78%, #097d70);
}
.paddle { position: absolute; z-index: -1; width: 153px; top: -8px; right: -16px; opacity: .085; }
.identity { gap: 16px; }
.avatar { display: grid; place-items: center; flex: none; width: 76px; height: 76px; border-radius: 50%; border: 3px solid #ffffffcc; background: #28766f; font-size: 32px; object-fit: cover; }
h1 { font-size: 26px; line-height: 1.28; }
.identity p { color: #cef1ea; margin-top: 5px; }
.rank { gap: 7px; font-size: 13px; color: #e0f4f0; }
.rank svg { color: #ffda84; }
.rank b { color: white; font: 600 18px Arial, sans-serif; }
.scores { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); text-align: center; padding-top: 19px; border-top: 1px solid #ffffff40; }
.scores div + div { border-left: 1px solid #ffffff45; }
.scores dt { color: #def4f0; font-size: 14px; line-height: 20px; }
.scores dd { margin-top: 6px; font: 700 clamp(25px,3vw,31px)/1.1 Arial, sans-serif; }
.explain { gap: 4px; }
.explain span { border: 1px solid currentColor; font: 11px/12px Arial; width: 14px; border-radius: 50%; }
.updated { color: #cff0eb; font-size: 12px; align-self: center; padding: 3px 0; }
.updated svg { width: 14px; height: 14px; }
.updated[aria-expanded=true] svg { transform: rotate(180deg); }
.updated:hover, .notice button { color: white; text-decoration: underline; }
.guide,.notice { line-height: 1.7; font-size: 13px; }
.guide p { margin-bottom: 6px; }
.guide a { color: #d5fff5; }
.action { padding: 12px 8px; font-weight: 600; background: #fff; color: #075e55; }
.action:hover { background: #dcfbf1; }
.action:focus-visible, .switch:focus-visible { outline-color: #f6af3d; }
.equipment dl { color: var(--muted); margin-top: 12px; }
.equipment dl div { display: grid; gap: 8px; grid-template-columns: 52px 1fr; line-height: 1.6; padding: 5px 0; }
.player-facts dl div { grid-template-columns: 68px 1fr; }
.equipment dd { color: var(--ink); }
.recent { grid-column: 1 / -1; scroll-margin-top: 80px; }
.recent h3 { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; margin-bottom: 8px; }
.recent small { display: block; font-size: 12px; font-weight: 400; color: var(--muted); }
.recent-row { width: 100%; text-align: left; line-height: 1.7; padding: 12px 8px; border-radius: 0; border-top: 1px solid var(--line); }
.recent-row:hover { background: #f1faf7; }
.recent-row span { min-width: 0; flex: 1; }
.recent-row b, .recent-row svg, .more { color: var(--accent); }
.recent-row b { white-space: nowrap; font-size: 13px; }
.more { width: 100%; padding: 10px; background: #edf8f4; }
.extras { display: flex; flex-direction: column; gap: 16px; }
.extras .panel { flex: 1; }
.stats dl, .feedback ul { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; padding: 0; }
.feedback ul { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.feedback li { display: flex; justify-content: space-between; gap: 6px; align-items: center; background: #eaf7f3; color: #12675d; font-size: 14px; border-radius: 8px; padding: 7px 12px; }
.feedback b { color: #08776d; font-size: 13px; }
.feedback li:only-child { grid-column: 1 / -1; justify-self: start; }
@media (max-width: 390px), (min-width: 761px) and (max-width: 795px) {
  .feedback ul { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.stats dl { justify-content: space-around; text-align: center; color: var(--muted); }
.stats dd { color: var(--accent); font-size: 19px; margin-top: 3px; font-weight: 600; }
.places p { color: var(--muted); margin-top: 12px; line-height: 1.6; gap: 6px; align-items: flex-start; }
.places svg { color: var(--accent); margin-top: 2px; }
@media (max-width: 940px) {
  .overview { padding: 16px; gap: 14px; grid-template-columns: minmax(290px, 40%) minmax(0, 1fr); }
  .hero, .panel { padding: 18px 16px; }
  .hero { gap: 11px; }
  .avatar { width: 66px; height: 66px; }
}
@media (min-width: 761px) and (max-height: 830px) {
  dialog { max-height: calc(100dvh - 24px); }
  header { padding-block: 9px; }
  .overview { padding: 14px; gap: 12px; }
  .hero { padding-block: 18px; gap: 12px; }
  .panel { padding-block: 13px; }
  .extras { gap: 12px; }
  .equipment dl, .places p, .feedback ul { margin-top: 8px; }
  .equipment dl div { padding-block: 4px; }
}
@media (max-width: 760px) {
  dialog { width: calc(100% - 24px); max-height: calc(100dvh - 24px); }
  .overview { grid-template-columns: minmax(0, 1fr); }
  .scores dd { font-size: 28px; }
  .my-events { padding: 12px 16px 18px; }
  .hero { gap: 14px; }
}
@media (max-width: 540px) {
  dialog { width: 100%; max-height: 100dvh; border-radius: 0; }
  header { padding: 10px 10px 10px 16px; }
  h2 { font-size: 17px; }
  .tools { gap: 4px; }
  .refresh span { display: none; }
  .overview { padding: 12px; gap: 12px; }
  .extras { gap: 12px; }
  .switch { padding: 0 11px; }
  .scores dt { font-size: 13px; }
  .scores dd { font-size: clamp(22px,7vw,28px); }
}
</style>
