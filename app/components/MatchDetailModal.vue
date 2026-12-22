<!-- app/components/MatchDetailModal.vue -->
<script setup>
import { isCompetitionGroup, judgeMatch } from '#shared/filter.js'
import { shouldLoadScore } from '#shared/scoreState.js'
import { canPredictPlayerMatch, predictRatingChange } from '#shared/ratingPrediction.js'

const props = defineProps({
  eventid: { type: String, required: true },
  myRating: { type: Number, default: null },
  match: { type: Object, default: null } // 列表项（取状态/距离）
})
const emit = defineEmits(['close'])

const loading = ref(false)
const error = ref('')
const data = ref(null)

async function load() {
  loading.value = true
  error.value = ''
  try {
    const res = await $fetch(`/api/kaiqiu/match/${props.eventid}`)
    if (!res?.ok) throw new Error(res?.error || '获取失败')
    data.value = res.data
  } catch (caught) {
    error.value = caught?.message || '获取失败'
  } finally {
    loading.value = false
  }
}

const modalElement = ref(null)
const selectedPlayer = ref(null)
let playerButton
let rosterScroll = 0

function openPlayer(member, group, button) {
  playerButton = button
  rosterScroll = modalElement.value.scrollTop
  selectedPlayer.value = { ...member, groupName: group.name }
}

async function closePlayer() {
  selectedPlayer.value = null
  await nextTick()
  if (!modalElement.value) return
  modalElement.value.scrollTop = rosterScroll
  playerButton?.focus({ preventScroll: true })
}
let previousFocus = null

function onKeydown(event) {
  // 上层选手主页或从该主页进入的赛事自行处理键盘事件。
  if (selectedPlayer.value) return
  if (event.key === 'Escape') {
    // 防止同一次 Escape 继续关闭刚恢复的个人信息对话框。
    event.preventDefault()
    emit('close')
    return
  }
  if (event.key !== 'Tab' || !modalElement.value) return
  const modal = modalElement.value
  const controls = Array.from(modal.querySelectorAll('a[href], button, input, select, textarea, [tabindex]'))
    .filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') && !element.closest('[hidden], [inert], [aria-hidden="true"]') && element.getClientRects().length && window.getComputedStyle(element).visibility === 'visible')
  if (!controls.length) {
    event.preventDefault()
    modal.focus()
    return
  }
  const index = controls.indexOf(document.activeElement)
  if (index === -1 || (event.shiftKey && index === 0) || (!event.shiftKey && index === controls.length - 1)) {
    event.preventDefault()
    controls[event.shiftKey ? controls.length - 1 : 0].focus()
  }
}

onMounted(() => {
  previousFocus = document.activeElement
  modalElement.value?.focus()
  load()
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  if (previousFocus?.isConnected) previousFocus.focus?.()
})

const competitionGroups = computed(() =>
  (data.value?.items || []).filter(isCompetitionGroup)
)
const extraGroups = computed(() =>
  (data.value?.items || []).filter((group) => !isCompetitionGroup(group))
)
const isPlayable = (group) =>
  Number.isFinite(props.myRating) && judgeMatch([group], props.myRating) === 'playable'

const detail = computed(() => data.value?.detail ?? null)

const openMemberIds = ref([])
const memberMap = ref({})
const playerScores = ref({})
const ownScore = ref({ loading: false, loaded: false, uid: '', currentScore: null, scoreDate: null, error: '' })
const manualScore = ref('')
const effectiveOwnScore = computed(() => {
  if (manualScore.value === '') return ownScore.value.loading ? null : ownScore.value.currentScore
  return /^\d+$/.test(manualScore.value) ? Number(manualScore.value) : null
})

async function loadOwnScore() {
  if (ownScore.value.loading) return
  ownScore.value = { ...ownScore.value, loading: true, error: '' }
  try {
    const result = await $fetch('/api/kaiqiu/my-score')
    if (!result?.ok) throw new Error(result?.error || '获取积分失败')
    ownScore.value = { ...ownScore.value, ...result.data, loading: false, loaded: true }
  } catch (error) {
    ownScore.value = { loading: false, loaded: false, uid: '', currentScore: null, scoreDate: null, error: error?.message || '获取积分失败' }
  }
}

function prediction(member, group) {
  if (!canPredictPlayerMatch(group.matchType, member)) return null
  if (ownScore.value.uid && member.uid === ownScore.value.uid) return null
  return predictRatingChange(effectiveOwnScore.value, playerScores.value[member.uid]?.currentScore)
}

function predictionText(member, group, outcome) {
  if (!canPredictPlayerMatch(group.matchType, member)) return '不适用'
  const result = prediction(member, group)
  if (!result) return '—'
  const value = result[outcome]
  return value > 0 ? `+${value}` : String(value)
}

let scoreQueue = Promise.resolve()
let modalClosed = false
onBeforeUnmount(() => { modalClosed = true })

function loadPlayerScore(uid) {
  if (!/^[1-9]\d*$/.test(String(uid)) || !shouldLoadScore(playerScores.value[uid])) return
  playerScores.value = { ...playerScores.value, [uid]: { loading: true } }
  scoreQueue = scoreQueue.then(async () => {
    if (modalClosed) return
    try {
      const result = await $fetch('/api/kaiqiu/player-scores', { params: { uid } })
      if (!result?.ok) {
        playerScores.value = { ...playerScores.value, [uid]: { error: result?.error || '查询失败' } }
        return
      }
      playerScores.value = { ...playerScores.value, [uid]: { ...result.data, fetchedAt: Date.now() } }
    } catch {
      playerScores.value = { ...playerScores.value, [uid]: { error: '网络请求失败，请稍后重试' } }
    }
  })
}

function refreshGroupScores(group) {
  loadOwnScore()
  memberState(group.id).rows.forEach((member) => loadPlayerScore(member.uid))
}

function scoreText(uid, field) {
  const result = playerScores.value[uid]
  if (result?.loading) return '加载中…'
  return result?.[field] ?? '暂无'
}

const memberState = (groupId) =>
  memberMap.value[String(groupId)] || { loading: false, error: '', rows: [] }
const isMembersOpen = (groupId) => openMemberIds.value.includes(String(groupId))
const sexLabel = (sex) => (sex === 1 ? '男' : sex === 2 ? '女' : '-')

async function ensureMembers(group) {
  const id = String(group.id)
  const current = memberMap.value[id]
  if (current?.loading) return
  if (current?.rows?.length) {
    current.rows.forEach((member) => loadPlayerScore(member.uid))
    return
  }
  memberMap.value = { ...memberMap.value, [id]: { loading: true, error: '', rows: [] } }
  try {
    const res = await $fetch('/api/kaiqiu/members', { params: { id, eventid: props.eventid } })
    if (!res?.ok) throw new Error(res?.error || '获取失败')
    const rows = Array.isArray(res.data?.members) ? res.data.members : []
    memberMap.value = {
      ...memberMap.value,
      [id]: { loading: false, error: '', rows }
    }
    rows.forEach((member) => loadPlayerScore(member.uid))
  } catch (caught) {
    memberMap.value = {
      ...memberMap.value,
      [id]: { loading: false, error: caught?.message || '获取失败', rows: [] }
    }
  }
}

async function toggleMembers(group) {
  const id = String(group.id)
  if (!id) return
  if (isMembersOpen(id)) {
    openMemberIds.value = openMemberIds.value.filter((x) => x !== id)
    return
  }
  openMemberIds.value = [...openMemberIds.value, id]
  await nextTick()
  if (!isMembersOpen(id) || modalClosed) return
  const panel = Array.from(modalElement.value?.querySelectorAll('.members-panel') || [])
    .find((element) => element.dataset.groupId === id)
  panel?.scrollIntoView({ block: 'nearest' })
  if (!ownScore.value.loaded && !ownScore.value.loading) loadOwnScore()
  await ensureMembers(group)
}

const enrollStartText = computed(() => {
  const sec = Number(detail.value?.startenrolltime)
  if (!Number.isFinite(sec) || sec <= 0) return ''
  const dte = new Date(sec * 1000)
  const pad = (n) => String(n).padStart(2, '0')
  return `${dte.getFullYear()}-${pad(dte.getMonth() + 1)}-${pad(dte.getDate())} ${pad(dte.getHours())}:${pad(dte.getMinutes())}`
})

const organizerName = computed(() =>
  detail.value?.contact || detail.value?.username || ''
)

const mapUrl = computed(() => {
  const { lng, lat } = detail.value ?? {}
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return ''
  const name = encodeURIComponent(detail.value?.arenaName || detail.value?.title || '')
  return `https://uri.amap.com/marker?position=${lng},${lat}&name=${name}`
})

const copiedKey = ref('')
let copiedTimer = null
async function copyText(key, text) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    ta.remove()
  }
  copiedKey.value = key
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => { copiedKey.value = '' }, 1500)
}

onBeforeUnmount(() => clearTimeout(copiedTimer))
</script>

<template>
  <Teleport to="body">
    <div class="mask" :inert="!!selectedPlayer" @click.self="emit('close')">
      <section ref="modalElement" class="modal" aria-modal="true" :aria-label="detail?.title || '赛事详情'" role="dialog" tabindex="-1">
        <button class="x" aria-label="关闭详情" @click="emit('close')">✕</button>
        <template v-if="loading">
          <div class="state">加载中…</div>
        </template>
        <template v-else-if="error">
          <div class="state error">{{ error }}</div>
          <button @click="load">重试</button>
        </template>
        <template v-else-if="detail">
          <header>
            <img
              v-if="detail.poster"
              class="poster"
              :src="detail.poster"
              alt="赛事海报"
              @error="(event) => (event.target.style.display = 'none')"
            />
            <div class="head-main">
              <h3>{{ detail.title }}</h3>
              <div class="chips">
                <span v-if="match?.status" class="chip" :class="{ ok: match.status === '报名中' }">{{ match.status }}</span>
                <span v-if="match?.juli != null" class="chip">距我 {{ match.juli.toFixed(1) }}km</span>
                <span v-if="detail.tagid" class="chip">{{ detail.tagid }}</span>
                <span class="chip" :class="detail.ifScoreCal === 1 || detail.ifScoreCal === '1' ? 'ok' : 'dim'">
                  {{ detail.ifScoreCal === 1 || detail.ifScoreCal === '1' ? '计入开球网积分' : '不计积分' }}
                </span>
              </div>
            </div>
          </header>

          <section class="info-grid">
            <div class="info"><span class="k">开赛时间</span><span>🗓 {{ detail.starttime || '-' }}<template v-if="detail.starttime0">（{{ detail.starttime0 }} 签到）</template></span></div>
            <div class="info"><span class="k">报名截止</span><span>⏰ {{ detail.deadline || '-' }}<template v-if="enrollStartText">（{{ enrollStartText }} 开报）</template></span></div>
            <div class="info"><span class="k">地点</span><span>🏟 {{ detail.arenaName || '-' }}<template v-if="detail.location">，{{ detail.location }}</template></span></div>
            <div class="info"><span class="k">城市</span><span>📍 {{ detail.province }} {{ detail.city }}</span></div>
            <div class="info"><span class="k">报名情况</span><span>👥 {{ detail.membernum }} 人已报名 · 👀 {{ detail.viewnum }} 浏览 · ⭐ {{ detail.follownum }} 关注</span></div>
            <div v-if="mapUrl" class="info"><span class="k">导航</span><a :href="mapUrl" target="_blank" rel="noopener">🗺 在高德地图中查看</a></div>
          </section>

          <h4 v-if="competitionGroups.length" class="sec">组别与积分限制</h4>
          <div v-if="competitionGroups.length" class="group-table-wrap">
          <table>
            <thead>
              <tr>
                <th>组名</th><th>类型</th><th>积分范围</th>
                <th>名额</th><th>费用</th><th>限制说明</th><th>操作</th>
              </tr>
            </thead>
            <tbody>
              <template v-for="group in competitionGroups" :key="group.id || group.name">
                <tr :class="{ playable: isPlayable(group) }">
                  <td>{{ isPlayable(group) ? '✅ ' : '' }}{{ group.name }}</td>
                  <td>{{ group.matchType || '-' }}</td>
                  <td>{{ group.point1 === 0 && group.point2 === 0 ? '不限' : `${group.point1}~${group.point2}` }}</td>
                  <td>{{ group.currCount }}/{{ group.count }}</td>
                  <td>¥{{ group.cost }}</td>
                  <td class="cond">{{ group.condition || '-' }}</td>
                  <td>
                    <button v-if="group.id" class="mini" :aria-expanded="isMembersOpen(group.id)" @click="toggleMembers(group)">
                      {{ isMembersOpen(group.id) ? '收起' : '查看名单' }}
                    </button>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
          </div>
          <p v-else class="state">无分组数据</p>

          <template v-for="group in competitionGroups" :key="group.id || group.name">
                <section v-if="group.id && isMembersOpen(group.id)" class="members-panel" :data-group-id="String(group.id)">
                  <h5 class="members-title">{{ group.name }} <span>参赛名单</span></h5>
                    <div v-if="memberState(group.id).loading" class="state">名单加载中…</div>
                    <div v-else-if="memberState(group.id).error" class="state error">
                      {{ memberState(group.id).error }}
                      <button class="mini" @click="ensureMembers(group)">重试</button>
                    </div>
                    <div v-else-if="!memberState(group.id).rows.length" class="state">暂无参赛名单</div>
                    <template v-else>
                      <div class="own-score">
                        <span v-if="ownScore.loading">正在获取登录账号积分…</span>
                        <span v-else-if="ownScore.uid">登录账号 UID：{{ ownScore.uid }}；最新赛后积分：{{ ownScore.currentScore ?? '暂无' }}<template v-if="ownScore.scoreDate">（{{ ownScore.scoreDate.slice(0, 4) }}-{{ ownScore.scoreDate.slice(4, 6) }}-{{ ownScore.scoreDate.slice(6, 8) }}）</template>。请确认是本人账号。</span>
                        <span v-else>{{ ownScore.error || '暂无登录账号积分' }}</span>
                        <button v-if="ownScore.error" class="mini" @click="loadOwnScore">重新获取</button>
                        <label>手动覆盖当前积分：<input v-model.trim="manualScore" type="number" min="1" step="1" placeholder="自动获取" /></label>
                      </div>
                      <div class="members">
                          <article v-for="member in memberState(group.id).rows" :key="member.enterId || `${member.uid}-${member.number}`" class="member-card" :class="{ 'team-heading': member.rowType === 'team' }">
                            <template v-if="member.rowType === 'team'"><strong>队伍：{{ member.name }}</strong></template>
                            <template v-else>
                            <div class="member-identity">
                              <span class="member-number">{{ member.number || '-' }}</span>
                              <button v-if="/^[1-9]\d{0,14}$/.test(member.uid)" class="player-link" type="button"
                                aria-haspopup="dialog" :aria-label="'查看' + member.name + '的选手主页'"
                                @click="openPlayer(member, group, $event.currentTarget)">
                                {{ member.name }}
                                <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
                              </button>
                              <strong v-else>{{ member.name }}</strong>
                              <span>{{ sexLabel(member.sex) }} · {{ member.paid ? '已交费' : '未交费' }}</span>
                            </div>
                            <div class="member-stat"><span class="stat-label">参赛积分</span>
                              <span v-if="member.score != null" class="score-now">{{ member.score }}</span>
                              <span v-if="member.initialScore != null && member.initialScore !== member.score" class="score-init">{{ member.initialScore }}</span>
                              <span v-if="member.score == null && member.initialScore == null">-</span>
                            </div>
                            <div class="member-stat"><span class="stat-label">当前积分（按最新赛后）</span>
                              <template v-if="playerScores[member.uid]?.error">
                                {{ playerScores[member.uid].error }} <button class="mini" @click="loadPlayerScore(member.uid)">重试</button>
                              </template>
                              <template v-else>
                                {{ scoreText(member.uid, 'currentScore') }}
                                <button v-if="playerScores[member.uid] && !playerScores[member.uid].loading && playerScores[member.uid].currentScore == null" class="mini" @click="loadPlayerScore(member.uid)">重试</button>
                                <small v-if="playerScores[member.uid]?.currentScore != null && playerScores[member.uid]?.scoreDate" class="score-date">
                                  {{ playerScores[member.uid].scoreDate.slice(0, 4) }}-{{ playerScores[member.uid].scoreDate.slice(4, 6) }}-{{ playerScores[member.uid].scoreDate.slice(6, 8) }}
                                </small>
                              </template>
                            </div>
                            <div class="member-outcomes"><span class="outcome win">我赢了（理论） <strong>{{ predictionText(member, group, 'win') }}</strong></span><span class="outcome lose">我输了（理论） <strong>{{ predictionText(member, group, 'lose') }}</strong></span></div>
                            </template>
                          </article>
                      </div>
                      <p class="member-legend">
                        <span class="score-now">绿色</span>：名单返回的参赛积分（年度积分） ·
                        <span class="score-init">橙色</span>：组织者预设初始积分。当前积分取最新赛后记录，可能与实时积分不同。
                        <button class="mini" @click="refreshGroupScores(group)">检查积分更新（缓存 5 分钟）</button>
                        <br />输赢积分依据 <a href="https://kaiqiuwang.cc/home/space-24-do-blog-id-1124.html" target="_blank" rel="noopener noreferrer">ChinaTT 2021 公开分档</a>，仅为个人单打的理论预估，团体赛只针对队员个人单打，双打及团体总结果不适用，并不代表该赛事实际计分；赛事是否计分请查看赛事规程。首赛、弃权、积分调整及规则变更等情况不适用，实际以官方结算为准。
                      </p>
                    </template>
                </section>
          </template>

          <div v-if="extraGroups.length" class="extra">
            <strong>附加项：</strong>
            <span v-for="group in extraGroups" :key="group.id || group.name" class="chip">
              {{ group.name }} ¥{{ group.cost }}（{{ group.currCount }}/{{ group.count }}）
            </span>
          </div>

          <section v-if="organizerName || detail.mobile || detail.weixin" class="contact">
            <h4 class="sec">联系组织者</h4>
            <p v-if="organizerName" class="c-row">👤 {{ organizerName }}</p>
            <p v-if="detail.mobile" class="c-row">
              📱 <a :href="`tel:${detail.mobile}`">{{ detail.mobile }}</a>
              <button class="mini" @click="copyText('mobile', detail.mobile)">
                {{ copiedKey === 'mobile' ? '已复制 ✓' : '复制' }}
              </button>
            </p>
            <p v-if="detail.weixin" class="c-row">
              💬 微信号：{{ detail.weixin }}
              <button class="mini" @click="copyText('weixin', detail.weixin)">
                {{ copiedKey === 'weixin' ? '已复制 ✓' : '复制' }}
              </button>
            </p>
          </section>

          <p v-if="detail.note" class="note">{{ detail.note }}</p>
        </template>
      </section>
    </div>
    <LazyMyProfileDialog v-if="selectedPlayer" :key="selectedPlayer.uid" :player="selectedPlayer"
      :my-rating="myRating" @close="closePlayer" />
  </Teleport>
</template>

<style scoped>
.mask { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.45); display: flex; align-items: center; justify-content: center; z-index: 50; }
.modal { position: relative; background: #fff; border-radius: 10px; padding: 16px 20px; width: min(760px, 92vw); max-height: 84vh; overflow-y: auto; }
header { display: flex; gap: 12px; align-items: flex-start; padding-right: 30px; }
.poster { width: 88px; height: 66px; object-fit: cover; border-radius: 6px; flex-shrink: 0; }
.head-main { flex: 1; }
h3 { margin: 0 0 6px; font-size: 16px; }
.x { position: sticky; float: right; top: 0; z-index: 2; margin: 0 0 -36px 8px; width: 36px; height: 36px; border: 1px solid #c9dedc; border-radius: 50%; background: #fff; color: #17383e; font-size: 16px; cursor: pointer; }
.chips { display: flex; gap: 6px; flex-wrap: wrap; }
.chip { background: #f5f5f5; border-radius: 10px; padding: 1px 8px; margin-right: 6px; font-size: 12px; color: #555; }
.chip.ok { background: #dcfce7; color: #166534; }
.chip.dim { background: #f1f1f1; color: #999; }
.info-grid { margin-top: 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; font-size: 13px; }
.info .k { color: #999; margin-right: 6px; }
.info a { color: #1d4ed8; }
.sec { margin: 14px 0 4px; font-size: 13.5px; color: #333; }
table { width: 100%; border-collapse: collapse; margin-top: 4px; font-size: 13px; }
th, td { border: 1px solid #eee; padding: 6px 8px; text-align: left; }
th { background: #fafafa; }
tr.playable td { background: #f0fdf4; }
.cond { color: #777; }
.extra { margin-top: 10px; font-size: 12.5px; }
.contact { margin-top: 6px; }
.c-row { margin: 4px 0; font-size: 13px; display: flex; gap: 8px; align-items: center; }
.c-row a { color: #1d4ed8; }
.mini { font-size: 12px; padding: 1px 8px; border: 1px solid #ddd; border-radius: 10px; background: #fff; }
.mini:hover { background: #f5f5f5; }
.note { margin-top: 10px; white-space: pre-wrap; color: #555; font-size: 13px; background: #fafafa; padding: 8px; border-radius: 6px; }
.state { color: #999; padding: 20px 0; text-align: center; }
tr.members-row > td { background: #fbfdff; }
table.members { margin: 4px 0 2px; }
.score-now { color: #15803d; font-weight: 600; margin-right: 6px; }
.score-init { color: #ea580c; font-weight: 600; }
.score-date { display: block; color: #666; font-size: 11px; }
.member-legend { margin: 2px 0 0; font-size: 12px; color: #777; }
.own-score { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 6px 0; font-size: 12px; }
.own-score input { width: 100px; }
.members { min-width: 680px; }
.members-row > td { overflow-x: auto; }
.error { color: #b91c1c; }
.modal { color: #17383e; border-radius: 16px; box-shadow: 0 24px 80px #092e3880; }
.head-main { min-width: 0; }
h3 { font-size: 20px; line-height: 1.35; color: #103941; }
.chip { background: #eaf5f5; color: #24636a; }
.sec { margin: 22px 0 9px; color: #153f46; font-size: 15px; }
.group-table-wrap { overflow-x: auto; }
.group-table-wrap table { min-width: 620px; }
.group-table-wrap th { background: #edf6f6; color: #41676b; }
.group-table-wrap th, .group-table-wrap td { border-color: #dce9e9; }
.mini { color: #12656e; border-color: #a8d2d2; padding: 4px 10px; cursor: pointer; }
.mini:hover { background: #e6f6f5; }
button:focus-visible, input:focus-visible, a:focus-visible { outline: 3px solid #008b99; outline-offset: 2px; }
.members-panel { margin-top: 14px; padding: 16px; background: #f3f9f9; border: 1px solid #d2e7e6; border-radius: 12px; }
.members-title { margin: 0 0 12px; color: #123d43; font-size: 16px; }
.members-title span { margin-left: 6px; font-size: 12px; font-weight: 500; color: #527578; }
.own-score { padding: 12px; margin: 0 0 10px; background: #123f47; color: #fff; border-radius: 8px; font-size: 13px; line-height: 1.6; }
.own-score label { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
.own-score input { box-sizing: border-box; width: 100px; border: 1px solid #a5cbcd; border-radius: 5px; padding: 5px 7px; }
.members { min-width: 0; display: grid; gap: 7px; }
.member-card { display: grid; grid-template-columns: minmax(125px, 1.1fr) minmax(80px, .65fr) minmax(120px, 1fr) minmax(150px, 1fr); align-items: center; gap: 10px; padding: 11px 12px; background: #fff; border: 1px solid #deebeb; border-radius: 8px; font-size: 13px; }
.member-card.team-heading { display: block; background: #dcefeb; color: #184b49; padding: 9px 12px; }
.member-identity { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; }
.player-link { display: inline-flex; align-items: center; max-width: 100%; gap: 2px; color: #00736a; background: #eaf7f3; border: 0; border-radius: 6px; padding: 5px 6px 5px 8px; line-height: 1.35; font-family: inherit; font-weight: 600; font-size: 15px; text-align: left; overflow-wrap: anywhere; }
.player-link svg { flex-shrink: 0; }
.player-link:hover { background: #d2f0e8; color: #034d47; }
.member-identity strong { color: #123d43; font-size: 15px; }
.member-identity > span:last-child, .stat-label { color: #577378; font-size: 12px; }
.member-number { color: #167982; font-weight: 700; }
.member-stat { min-width: 0; overflow-wrap: anywhere; }
.stat-label { display: block; margin-bottom: 3px; }
.member-outcomes { display: flex; flex-wrap: wrap; gap: 5px; }
.outcome { border-radius: 5px; padding: 4px 6px; font-size: 11px; }
.outcome strong { font-size: 14px; }
.win { background: #e4f5ed; color: #14683e; }
.lose { background: #fff0ed; color: #a43a2a; }
.member-legend { margin-top: 12px; line-height: 1.7; color: #4e696c; }
@media (max-width: 700px) {
  .modal { width: 94vw; max-height: 90vh; padding: 14px; box-sizing: border-box; }
  .info-grid { grid-template-columns: 1fr; }
  .poster { width: 64px; height: 56px; }
  .members-panel { padding: 11px; }
  .member-card { grid-template-columns: 1fr 1fr; }
  .member-identity, .member-outcomes { grid-column: 1 / -1; }
}
</style>
