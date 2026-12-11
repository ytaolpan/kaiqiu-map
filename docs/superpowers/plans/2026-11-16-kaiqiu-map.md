# kaiqiu-map 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建网页版开球网周边赛事查询工具——高德地图选点 → 查看周边积分赛 → 多维排序 → 时间/积分/关键词筛选。

**Architecture:** Nuxt 4 单体应用。浏览器不直连开球网：Nitro server routes 做代理（浏览器 UA、form-urlencoded、串行 ≥500ms 限速、内存 SWR 缓存）；前端单页 = 地图区 + 筛选栏 + 列表，过滤/排序为纯客户端管道（`shared/filter.js`），积分数据按可见卡片渐进加载。

**Tech Stack:** Nuxt 4（Vue 3 + Nitro）、`@amap/amap-jsapi-loader`（JS API 2.0）、vitest。纯 JavaScript + JSDoc，无 TypeScript，无 UI 组件库。

**Spec:** `docs/superpowers/specs/2026-11-16-kaiqiu-map-design.md`（本计划从 spec 论证；执行者两份都要读）

## Global Constraints

- Node ≥ 20.19；包管理器 npm；平台 Windows（Git Bash）
- 纯 JavaScript，无 TypeScript；类型用 JSDoc（`shared/types.js`）
- 运行时依赖仅限：`nuxt`、`vue`、`@amap/amap-jsapi-loader`；dev 依赖仅 `vitest`
- 上游请求（kaiqiuwang.cc）只能经 `server/utils/upstream.js` 发出：串行队列、间隔 ≥500ms、浏览器 UA
- 浏览器代码不得出现 kaiqiuwang.cc 直连
- 面向用户的文本一律中文
- `AMAP_KEY` / `AMAP_SECRET` 只存在于 `.env`（已 gitignore）；**任何被提交的文件不得出现密钥明文**
- 模块导入用显式相对路径（`../../shared/filter`），不依赖 Nuxt auto-import，保证 vitest 可直接测
- 每个任务结束：`npm run test` 全绿 + 手动验证通过后才 commit
- 提交信息：conventional commits（中文描述），结尾 `Co-Authored-By: Claude Code <noreply@anthropic.com>`
- UI 组件任务按 spec §9 以手动验证代替组件测试（spec 的测试分层决策）；纯逻辑任务严格 TDD

## Review Focus

spec 隐含但任务测试之外最容易咬人的五种输入（每种已钉了测试或验证步骤）：

1. **附加项组别（订餐/酒店 0~0 组）混入积分判定** → 每场比赛都被判"可报"。期望：`match_type` 为空的组不参与判定。→ Task 2 测试钉住。
2. **`juli` 上游是字符串**（"255.5748"）→ 字符串排序 "100" < "20" 错乱。期望：归一化为数字后数值排序。→ Task 6 归一化测试 + Task 2 排序测试钉住。
3. **`starttime` 格式 `"2025-08-24 12:00"`（空格分隔）** → 部分 JS 环境 `new Date` 解析失败。期望：统一空格→T 替换后解析。→ Task 2 `parseDate` 测试钉住。
4. **上游字段缺失/改版**（如无 `status`、无 `items`）→ 显示 "-"，整页不崩。→ Task 6 容错测试钉住。
5. **高德 Key 无效/欠费** → 页面卡死白屏。期望：加载失败进入"手动输入经纬度"降级模式，查询可用。→ Task 9 手动验证步骤 + Task 14 E2E 第 10 条钉住。

---

### Task 1: 项目骨架与工具链

**Files:**
- Create: `package.json`, `nuxt.config.js`, `vitest.config.js`, `.env.example`, `app/app.vue`, `app/assets/css/main.css`
- Test: `tests/smoke.test.js`

**Interfaces:**
- Consumes: 无（首个任务）
- Produces: 可运行的 Nuxt 4 dev 服务（localhost:3000）；`npm run test`（vitest）；`nuxt.config.js` 暴露 `runtimeConfig.public.amapKey/amapSecret`（后续 Task 9 消费）

- [ ] **Step 1: 环境前置检查**

```bash
node -v   # 必须 >= 20.19，否则停止并报告（需要升级 Node）
npm -v
```

- [ ] **Step 2: 写 package.json**

```json
{
  "name": "kaiqiu-map",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "nuxt dev",
    "build": "nuxt build",
    "preview": "nuxt preview",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "@amap/amap-jsapi-loader": "^1.0.1",
    "nuxt": "^4.0.0",
    "vue": "^3.5.0"
  },
  "devDependencies": {
    "vitest": "^3.0.0"
  }
}
```

- [ ] **Step 3: 写 nuxt.config.js**

```js
export default defineNuxtConfig({
  compatibilityDate: '2025-07-01',
  devtools: { enabled: false },
  css: ['~/assets/css/main.css'],
  runtimeConfig: {
    public: {
      amapKey: process.env.AMAP_KEY || '',
      amapSecret: process.env.AMAP_SECRET || ''
    }
  }
})
```

- [ ] **Step 4: 写 vitest.config.js / app.vue / main.css / .env.example**

```js
// vitest.config.js
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js']
  }
})
```

```vue
<!-- app/app.vue -->
<template>
  <div class="app-shell">
    <NuxtPage />
  </div>
</template>
```

```css
/* app/assets/css/main.css */
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; font-family: "Microsoft YaHei", system-ui, sans-serif; font-size: 14px; color: #222; }
button { cursor: pointer; }
input, select { font: inherit; padding: 4px 8px; }
```

```bash
# .env.example（占位，不含真实值）
AMAP_KEY=your_amap_web_js_key
AMAP_SECRET=your_amap_js_secret
```

- [ ] **Step 5: 写冒烟测试**

```js
// tests/smoke.test.js
import { describe, it, expect } from 'vitest'

describe('工具链', () => {
  it('vitest 正常运行', () => {
    expect(1 + 1).toBe(2)
  })
})
```

- [ ] **Step 6: 安装依赖并验证**

```bash
npm install        # 首次较慢（下载 Nuxt），耐心等待
npm run test       # 期望：1 passed
```

以 run_in_background 方式启动 `npm run dev`，从输出确认 `Local: http://localhost:3000/`；`curl -s http://localhost:3000 -o /dev/null -w "%{http_code}"` 期望 200；验证后停止后台任务。

- [ ] **Step 7: Commit**

```bash
git add package.json nuxt.config.js vitest.config.js .env.example app/ tests/smoke.test.js package-lock.json
git commit -m "chore: Nuxt 4 骨架与 vitest 工具链

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 2: 过滤/排序/积分判定纯函数（shared/filter.js）

**Files:**
- Create: `shared/types.js`（仅 JSDoc）, `shared/filter.js`
- Test: `tests/filter.test.js`

**Interfaces:**
- Consumes: 无
- Produces（后续 Task 8/10/11/12 全部依赖，签名逐字保持）:
  - `defaultFilterState()` → `{ keyword:'', status:'报名中', time:{preset:'next30',from:null,to:null}, radiusKm:10, rating:{type:'none',myRating:null,min:null,max:null}, sortKey:'starttime', sortDir:'asc' }`
  - `parseDate(str)` → `Date|null`（容忍 `"2025-08-24 12:00"` 空格格式）
  - `parseRatingHint(title)` → `number|null`（正则 `/U(\d{3,4})/`）
  - `isCompetitionGroup(g)` → `boolean`（`g.matchType` 非空）
  - `judgeMatch(groups, myRating)` → `'playable'|'not-playable'|'no-group-data'`
  - `ratingRangeMatches(item, min, max)` → `boolean`（组别区间相交；无组别时用标题 hint；都无 → true）
  - `applyFilters(items, state, now?)` → 排序后的新数组（顺序：关键词→状态→时间→半径→积分→排序）
  - items 元素为 Task 6 归一化后的 camelCase 字段：`{eventid,title,starttime,deadline,juli,status,arenaName,groups?}`，`groups[]` 元素 `{name,matchType,point1,point2,count,currCount,...}`

- [ ] **Step 1: 写失败测试**

```js
// tests/filter.test.js
import { describe, it, expect } from 'vitest'
import {
  defaultFilterState, parseDate, parseRatingHint, isCompetitionGroup,
  judgeMatch, ratingRangeMatches, applyFilters
} from '../shared/filter.js'

const NOW = new Date('2026-11-16T12:00:00')
const item = (over = {}) => ({
  eventid: '1', title: '测试赛', starttime: '2026-11-20 19:00',
  deadline: '2026-11-19 21:00', juli: 8.3, status: '报名中',
  arenaName: '爆冲乒乓馆', groups: undefined, ...over
})
const group = (over = {}) => ({
  name: 'U1650', matchType: '单打', point1: 0, point2: 1650,
  count: 50, currCount: 10, ...over
})

describe('parseDate', () => {
  it('解析空格分隔格式（Review Focus #3）', () => {
    expect(parseDate('2025-08-24 12:00').getHours()).toBe(12)
  })
  it('解析 ISO 格式', () => {
    expect(parseDate('2025-08-24T12:00').getHours()).toBe(12)
  })
  it('空/非法返回 null', () => {
    expect(parseDate('')).toBeNull()
    expect(parseDate('not-a-date')).toBeNull()
    expect(parseDate(undefined)).toBeNull()
  })
})

describe('parseRatingHint', () => {
  it('提取标题中的 U 积分', () => {
    expect(parseRatingHint('第66届霸王杯U1650')).toBe(1650)
    expect(parseRatingHint('U1500单打积分赛')).toBe(1500)
  })
  it('无 hint 返回 null', () => {
    expect(parseRatingHint('霸王杯公开组')).toBeNull()
    expect(parseRatingHint('')).toBeNull()
  })
})

describe('isCompetitionGroup（Review Focus #1：附加项排除）', () => {
  it('match_type 非空是比赛组', () => {
    expect(isCompetitionGroup(group())).toBe(true)
  })
  it('match_type 为空（订餐/酒店等附加项）不是比赛组', () => {
    expect(isCompetitionGroup(group({ matchType: '', name: '21日中午快餐' }))).toBe(false)
    expect(isCompetitionGroup(group({ matchType: undefined }))).toBe(false)
  })
})

describe('judgeMatch', () => {
  it('我的积分 1650 命中 0~1650 且有名额 → playable', () => {
    expect(judgeMatch([group()], 1650)).toBe('playable')
  })
  it('超出上限 → not-playable', () => {
    expect(judgeMatch([group({ point2: 1600 })], 1650)).toBe('not-playable')
  })
  it('低于下限 → not-playable', () => {
    expect(judgeMatch([group({ point1: 1700, point2: 1950 })], 1650)).toBe('not-playable')
  })
  it('区间内但名额满 → not-playable', () => {
    expect(judgeMatch([group({ currCount: 50 })], 1650)).toBe('not-playable')
  })
  it('双面区间 3000~3259 命中中间 → playable', () => {
    expect(judgeMatch([group({ point1: 3000, point2: 3259 })], 3100)).toBe('playable')
    expect(judgeMatch([group({ point1: 3000, point2: 3259 })], 2900)).toBe('not-playable')
  })
  it('附加项组不算（全组 matchType 空）→ no-group-data（Review Focus #1）', () => {
    expect(judgeMatch([group({ matchType: '', name: '快餐', point1: 0, point2: 0 })], 9999)).toBe('no-group-data')
  })
  it('无组别数据 → no-group-data', () => {
    expect(judgeMatch(undefined, 1650)).toBe('no-group-data')
    expect(judgeMatch([], 1650)).toBe('no-group-data')
  })
  it('任一组可报即可 → playable', () => {
    expect(judgeMatch([group({ point2: 1500 }), group({ point2: 1700 })], 1650)).toBe('playable')
  })
})

describe('ratingRangeMatches（积分区间筛选）', () => {
  it('组别与区间相交 → true（含无限制组）', () => {
    expect(ratingRangeMatches(item({ groups: [group()] }), 1600, 1700)).toBe(true)
    expect(ratingRangeMatches(item({ groups: [group({ point2: 1700 })] }), 1650, 1660)).toBe(true)
    expect(ratingRangeMatches(item({ groups: [group({ point1: 0, point2: 0 })] }), 1000, 1100)).toBe(true)
  })
  it('组别与区间完全不相交 → false', () => {
    expect(ratingRangeMatches(item({ groups: [group({ point1: 3000, point2: 3259 })] }), 1500, 1700)).toBe(false)
  })
  it('组别未加载时用标题 hint 兜底', () => {
    expect(ratingRangeMatches(item({ title: 'U1650积分赛', groups: undefined }), 1600, 1700)).toBe(true)
    expect(ratingRangeMatches(item({ title: 'U1650积分赛', groups: undefined }), 3000, 3200)).toBe(false)
  })
  it('无组别无 hint → true（不排除）', () => {
    expect(ratingRangeMatches(item({ title: '公开组', groups: undefined }), 1600, 1700)).toBe(true)
  })
})

describe('applyFilters', () => {
  it('空 state 不过滤，按开赛时间升序', () => {
    const a = item({ eventid: 'a', starttime: '2026-11-21 10:00' })
    const b = item({ eventid: 'b', starttime: '2026-11-20 10:00' })
    const out = applyFilters([a, b], defaultFilterState(), NOW)
    expect(out.map(x => x.eventid)).toEqual(['b', 'a'])
  })
  it('关键词匹配标题与球馆（不区分大小写）', () => {
    const state = { ...defaultFilterState(), keyword: '霸王', status: 'all',
      time: { preset: 'none', from: null, to: null }, radiusKm: null,
      rating: { type: 'none' } }
    expect(applyFilters([item({ title: '第66届霸王杯' })], state, NOW)).toHaveLength(1)
    expect(applyFilters([item({ arenaName: '霸王球馆' })], state, NOW)).toHaveLength(1)
    expect(applyFilters([item({ title: 'AMap Cup' })], { ...state, keyword: 'amap' }, NOW)).toHaveLength(1)
    expect(applyFilters([item({ title: '无关比赛' })], state, NOW)).toHaveLength(0)
  })
  it('状态精确匹配', () => {
    const state = { ...defaultFilterState(), keyword: '', status: '报名中',
      time: { preset: 'none', from: null, to: null }, radiusKm: null, rating: { type: 'none' } }
    expect(applyFilters([item({ status: '报名中' })], state, NOW)).toHaveLength(1)
    expect(applyFilters([item({ status: '报名已结束' })], state, NOW)).toHaveLength(0)
  })
  it('next30 预设：未开赛且 30 天内；排除已开赛与超期（含默认值端到端）', () => {
    const state = defaultFilterState() // next30 + 报名中 + radius 10km
    expect(applyFilters([item()], state, NOW)).toHaveLength(1)                       // 11-20 报名中 8.3km ✓
    expect(applyFilters([item({ starttime: '2026-11-16 11:00' })], state, NOW)).toHaveLength(0)  // 已开赛
    expect(applyFilters([item({ starttime: '2027-01-20 10:00' })], state, NOW)).toHaveLength(0)  // 超30天
    expect(applyFilters([item({ juli: 9.9 })], state, NOW)).toHaveLength(1)
    expect(applyFilters([item({ juli: 10.6 })], state, NOW)).toHaveLength(0)         // 半径 10km 边界
  })
  it('自定义时间范围含边界（from 00:00 ~ to 23:59）', () => {
    const state = { ...defaultFilterState(), status: 'all', radiusKm: null,
      time: { preset: 'custom', from: '2026-11-20', to: '2026-11-20' }, rating: { type: 'none' } }
    expect(applyFilters([item({ starttime: '2026-11-20 00:01' })], state, NOW)).toHaveLength(1)
    expect(applyFilters([item({ starttime: '2026-11-20 23:00' })], state, NOW)).toHaveLength(1)
    expect(applyFilters([item({ starttime: '2026-11-21 10:00' })], state, NOW)).toHaveLength(0)
  })
  it('juli 数值排序而非字符串排序（Review Focus #2）', () => {
    const state = { ...defaultFilterState(), status: 'all',
      time: { preset: 'none', from: null, to: null }, radiusKm: null,
      rating: { type: 'none' }, sortKey: 'juli', sortDir: 'asc' }
    const far = item({ eventid: 'far', juli: 100 })
    const near = item({ eventid: 'near', juli: 20 })
    expect(applyFilters([far, near], state, NOW).map(x => x.eventid)).toEqual(['near', 'far'])
  })
  it('我的积分模式：只留 playable', () => {
    const state = { ...defaultFilterState(), status: 'all',
      time: { preset: 'none', from: null, to: null }, radiusKm: null,
      rating: { type: 'mine', myRating: 1650 } }
    const ok = item({ eventid: 'ok', groups: [group()] })
    const full = item({ eventid: 'full', groups: [group({ currCount: 50 })] })
    const none = item({ eventid: 'none', groups: [] })
    expect(applyFilters([ok, full, none], state, NOW).map(x => x.eventid)).toEqual(['ok'])
  })
  it('排序缺失值排最后（deadline 为空不影响其他）', () => {
    const state = { ...defaultFilterState(), status: 'all',
      time: { preset: 'none', from: null, to: null }, radiusKm: null,
      rating: { type: 'none' }, sortKey: 'deadline', sortDir: 'asc' }
    const noDeadline = item({ eventid: 'nd', deadline: '' })
    const early = item({ eventid: 'early', deadline: '2026-11-18 21:00' })
    expect(applyFilters([noDeadline, early], state, NOW).map(x => x.eventid)).toEqual(['early', 'nd'])
  })
  it('时间无法解析的比赛不被时间过滤剔除', () => {
    const state = defaultFilterState()
    expect(applyFilters([item({ starttime: '' })], state, NOW)).toHaveLength(1)
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npm run test`
Expected: FAIL（`Cannot find module '../shared/filter.js'`）

- [ ] **Step 3: 实现 shared/types.js 与 shared/filter.js**

```js
// shared/types.js
/**
 * @typedef {Object} MatchListItem 归一化后的赛事列表项
 * @property {string} eventid
 * @property {string} title
 * @property {string} province
 * @property {string} city
 * @property {string} starttime  "YYYY-MM-DD HH:mm" 原样
 * @property {string} deadline
 * @property {number} membernum
 * @property {number|null} juli  距离 km（上游随坐标计算）
 * @property {string} status     如 "报名中"/"报名已结束"
 * @property {string} arenaName
 * @property {number|null} lng
 * @property {number|null} lat
 * @property {string} poster
 */
/**
 * @typedef {Object} MatchGroup 归一化后的分组
 * @property {string} id
 * @property {string} name
 * @property {string} matchType  "单打"/"团体"/""（空=附加项如订餐酒店）
 * @property {number} point1     积分下限（0=无下限）
 * @property {number} point2     积分上限（0=无上限）
 * @property {string} condition  上游现成描述文本
 * @property {number} count      名额
 * @property {number} currCount  已报名
 * @property {number} cost
 * @property {number} age1
 * @property {number} age2
 * @property {number} sex
 */
/**
 * @typedef {Object} FilterState
 * @property {string} keyword
 * @property {string} status      'all' 或上游状态原文
 * @property {{preset:'next7'|'next30'|'custom'|'none', from:string|null, to:string|null}} time
 * @property {number|null} radiusKm  null=不限
 * @property {{type:'none'|'mine'|'range', myRating:number|null, min:number|null, max:number|null}} rating
 * @property {'starttime'|'juli'|'deadline'} sortKey
 * @property {'asc'|'desc'} sortDir
 */
```

```js
// shared/filter.js
/** @typedef {import('./types.js').MatchListItem} MatchListItem */
/** @typedef {import('./types.js').MatchGroup} MatchGroup */
/** @typedef {import('./types.js').FilterState} FilterState */

const DAY_MS = 24 * 60 * 60 * 1000

/** @returns {FilterState} */
export function defaultFilterState() {
  return {
    keyword: '',
    status: '报名中',
    time: { preset: 'next30', from: null, to: null },
    radiusKm: 10,
    rating: { type: 'none', myRating: null, min: null, max: null },
    sortKey: 'starttime',
    sortDir: 'asc'
  }
}

/** 容忍 "YYYY-MM-DD HH:mm"（空格）与 ISO 格式；非法返回 null */
export function parseDate(str) {
  if (!str) return null
  const d = new Date(String(str).trim().replace(' ', 'T'))
  return Number.isNaN(d.getTime()) ? null : d
}

function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
function endOfDay(d) { const x = new Date(d); x.setHours(23, 59, 59, 999); return x }

/** 标题里的 U 积分提示，如 "U1650" → 1650 */
export function parseRatingHint(title) {
  const m = /U(\d{3,4})/.exec(String(title || ''))
  return m ? Number(m[1]) : null
}

/** matchType 非空才是比赛组（订餐/酒店等附加项 matchType 为空） */
export function isCompetitionGroup(g) {
  return Boolean(g && g.matchType)
}

/**
 * 我的积分判定。point1=0 视为无下限；point2=0 视为无上限；
 * 名额需未满。返回 'playable' | 'not-playable' | 'no-group-data'
 */
export function judgeMatch(groups, myRating) {
  const gs = (groups || []).filter(isCompetitionGroup)
  if (!gs.length) return 'no-group-data'
  const playable = gs.some((g) => {
    const lo = g.point1 ?? 0
    const hi = g.point2 ?? 0
    const loOk = lo === 0 || myRating >= lo
    const hiOk = hi === 0 || myRating <= hi
    const slotOk = (g.currCount ?? 0) < (g.count ?? Infinity)
    return loOk && hiOk && slotOk
  })
  return playable ? 'playable' : 'not-playable'
}

/** 积分区间筛选：组别区间与 [min,max] 相交；无组别用标题 hint；都无 → true */
export function ratingRangeMatches(item, min, max) {
  const gs = (item.groups || []).filter(isCompetitionGroup)
  if (gs.length) {
    return gs.some((g) => {
      const lo = g.point1 ?? 0
      const hi = g.point2 ?? 0
      if (lo === 0 && hi === 0) return true
      const effLo = lo === 0 ? 0 : lo
      const effHi = hi === 0 ? Infinity : hi
      return effHi >= min && effLo <= max
    })
  }
  const hint = parseRatingHint(item.title)
  if (hint != null) return hint >= min && hint <= max
  return true
}

function matchesKeyword(item, keyword) {
  const kw = String(keyword || '').trim().toLowerCase()
  if (!kw) return true
  const hay = `${item.title || ''} ${item.arenaName || ''}`.toLowerCase()
  return hay.includes(kw)
}

function matchesStatus(item, status) {
  if (!status || status === 'all') return true
  return (item.status || '') === status
}

function inTimeRange(item, time, now) {
  const start = parseDate(item.starttime)
  if (!start) return true
  if (time.preset === 'next7') {
    return start.getTime() >= now.getTime() && start.getTime() <= now.getTime() + 7 * DAY_MS
  }
  if (time.preset === 'next30') {
    return start.getTime() >= now.getTime() && start.getTime() <= now.getTime() + 30 * DAY_MS
  }
  if (time.preset === 'custom' && (time.from || time.to)) {
    if (time.from) {
      const from = startOfDay(parseDate(time.from))
      if (from && start < from) return false
    }
    if (time.to) {
      const to = endOfDay(parseDate(time.to))
      if (to && start > to) return false
    }
  }
  return true
}

function withinRadius(item, radiusKm) {
  if (radiusKm == null) return true
  if (item.juli == null) return true
  return item.juli <= radiusKm
}

function matchesRating(item, rating) {
  if (!rating || rating.type === 'none') return true
  if (rating.type === 'mine') return judgeMatch(item.groups, rating.myRating) === 'playable'
  if (rating.type === 'range') return ratingRangeMatches(item, rating.min, rating.max)
  return true
}

function sortKeyMs(item, key) {
  if (key === 'starttime' || key === 'deadline') {
    const d = parseDate(item[key])
    return d ? d.getTime() : Infinity
  }
  const n = Number(item[key])
  return Number.isFinite(n) ? n : Infinity
}

/** 过滤管道：关键词→状态→时间→半径→积分→排序（返回新数组） */
export function applyFilters(items, state, now = new Date()) {
  const filtered = (items || []).filter((it) =>
    matchesKeyword(it, state.keyword) &&
    matchesStatus(it, state.status) &&
    inTimeRange(it, state.time, now) &&
    withinRadius(it, state.radiusKm) &&
    matchesRating(it, state.rating)
  )
  const dir = state.sortDir === 'desc' ? -1 : 1
  return filtered.sort((a, b) => {
    const va = sortKeyMs(a, state.sortKey)
    const vb = sortKeyMs(b, state.sortKey)
    if (va === Infinity && vb === Infinity) return 0
    if (va === Infinity) return 1   // 缺失值恒排最后
    if (vb === Infinity) return -1
    return (va - vb) * dir
  })
}
```

- [ ] **Step 4: 运行确认通过**

Run: `npm run test`
Expected: PASS（smoke + filter 全部用例）

- [ ] **Step 5: Commit**

```bash
git add shared/ tests/filter.test.js
git commit -m "feat: 过滤/排序/积分判定纯函数管道

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 3: 并发池（shared/concurrency.js）

**Files:**
- Create: `shared/concurrency.js`
- Test: `tests/concurrency.test.js`

**Interfaces:**
- Consumes: 无
- Produces: `runPool(items, limit, worker)` → `Promise<Array>`（`worker(item, index)` 返回值按原顺序聚合；任一失败即整体 reject 但所有已启动 lane 跑完）。Task 12 用它做并发≤2 的详情拉取

- [ ] **Step 1: 写失败测试**

```js
// tests/concurrency.test.js
import { describe, it, expect, vi } from 'vitest'
import { runPool } from '../shared/concurrency.js'

describe('runPool', () => {
  it('按原顺序返回结果', async () => {
    const out = await runPool(['a', 'b', 'c'], 2, async (x) => x.toUpperCase())
    expect(out).toEqual(['A', 'B', 'C'])
  })
  it('并发不超过 limit', async () => {
    let active = 0
    let peak = 0
    await runPool([1, 2, 3, 4, 5], 2, async () => {
      active++
      peak = Math.max(peak, active)
      await new Promise((r) => setTimeout(r, 10))
      active--
    })
    expect(peak).toBeLessThanOrEqual(2)
  })
  it('空数组返回空数组', async () => {
    expect(await runPool([], 2, async () => 1)).toEqual([])
  })
  it('limit 大于数组长度也正常', async () => {
    expect(await runPool([1], 10, async (n) => n * 2)).toEqual([2])
  })
  it('worker 抛错整体 reject', async () => {
    await expect(runPool([1, 2], 2, async (n) => {
      if (n === 2) throw new Error('boom')
      return n
    })).rejects.toThrow('boom')
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npm run test`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现**

```js
// shared/concurrency.js
/**
 * 固定并发池。结果按输入顺序聚合；任一 worker reject 时整体 reject
 * （已启动的 lane 会跑完，但不启动新任务）。
 * @template T, R
 * @param {T[]} items
 * @param {number} limit  并发上限（>=1）
 * @param {(item: T, index: number) => Promise<R>} worker
 * @returns {Promise<R[]>}
 */
export async function runPool(items, limit, worker) {
  const n = items.length
  const results = new Array(n)
  let next = 0
  async function lane() {
    while (next < n) {
      const i = next++
      results[i] = await worker(items[i], i)
    }
  }
  const lanes = []
  for (let i = 0; i < Math.min(Math.max(1, limit), n); i++) lanes.push(lane())
  await Promise.all(lanes)
  return results
}
```

- [ ] **Step 4: 运行确认通过**

Run: `npm run test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add shared/concurrency.js tests/concurrency.test.js
git commit -m "feat: 固定并发池 runPool

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 4: 内存 SWR 缓存（server/utils/cache.js）

**Files:**
- Create: `server/utils/cache.js`
- Test: `tests/cache.test.js`

**Interfaces:**
- Consumes: 无
- Produces: `createCache({max=500})` → `{ get(key), set(key, data, ttlMs), swr(key, ttlMs, fetcher) }`
  - `get`：未命中或已过期返回 `undefined`
  - `swr`：新鲜 → 直接返回；有旧值已过期 → **立即返回旧值**并后台单飞刷新（刷新失败保留旧值）；无任何值 → 等待 fetcher（并发调用共享同一 in-flight）
  - Task 5/7 的三个路由消费

- [ ] **Step 1: 写失败测试**

```js
// tests/cache.test.js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createCache } from '../server/utils/cache.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('get/set 基础', () => {
  it('存取与过期', () => {
    const c = createCache()
    c.set('k', 'v', 1000)
    expect(c.get('k')).toBe('v')
    vi.advanceTimersByTime(1001)
    expect(c.get('k')).toBeUndefined()
  })
  it('同 key 覆盖', () => {
    const c = createCache()
    c.set('k', 'a', 1000)
    c.set('k', 'b', 1000)
    expect(c.get('k')).toBe('b')
  })
})

describe('swr', () => {
  it('新鲜命中不调 fetcher', async () => {
    const c = createCache()
    c.set('k', 'v', 1000)
    const f = vi.fn(async () => 'x')
    expect(await c.swr('k', 1000, f)).toBe('v')
    expect(f).not.toHaveBeenCalled()
  })
  it('过期后立即返回旧值，后台刷新为新值', async () => {
    const c = createCache()
    c.set('k', 'old', 1000)
    vi.advanceTimersByTime(1001)
    const f = vi.fn(async () => 'new')
    expect(await c.swr('k', 1000, f)).toBe('old')      // 立即旧值
    await vi.advanceTimersByTimeAsync(0)                // 等后台微任务
    expect(f).toHaveBeenCalledTimes(1)
    expect(c.get('k')).toBe('new')
  })
  it('后台刷新失败保留旧值', async () => {
    const c = createCache()
    c.set('k', 'old', 1000)
    vi.advanceTimersByTime(1001)
    await c.swr('k', 1000, async () => { throw new Error('upstream down') })
    await vi.advanceTimersByTimeAsync(0)
    expect(c.get('k')).toBe('old')
  })
  it('无旧值时等待 fetcher，且并发单飞', async () => {
    const c = createCache()
    const f = vi.fn(async () => 'v')
    const [a, b] = await Promise.all([c.swr('x', 1000, f), c.swr('x', 1000, f)])
    expect(f).toHaveBeenCalledTimes(1)
    expect(a).toBe('v')
    expect(b).toBe('v')
  })
})

describe('LRU 容量上限', () => {
  it('超限淘汰最旧', () => {
    const c = createCache({ max: 2 })
    c.set('a', 1, 10000)
    c.set('b', 2, 10000)
    c.set('c', 3, 10000)
    expect(c.get('a')).toBeUndefined()
    expect(c.get('b')).toBe(2)
    expect(c.get('c')).toBe(3)
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npm run test`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现**

```js
// server/utils/cache.js
/**
 * 进程内存缓存：TTL + SWR（过期返回旧值并后台单飞刷新）+ LRU 淘汰。
 * 进程重启即失效（可接受）。
 * @param {{max?: number}} [opts]
 */
export function createCache(opts = {}) {
  const max = opts.max ?? 500
  /** @type {Map<string, {data: unknown, expiresAt: number}>} */
  const store = new Map()
  /** @type {Map<string, Promise<unknown>>} */
  const inflight = new Map()

  function get(key) {
    const hit = store.get(key)
    if (!hit) return undefined
    if (Date.now() >= hit.expiresAt) return undefined
    return hit.data
  }

  function set(key, data, ttlMs) {
    if (!store.has(key) && store.size >= max) {
      const oldest = store.keys().next().value
      if (oldest !== undefined) store.delete(oldest)
    }
    store.delete(key) // 重置插入顺序，保证 LRU 语义
    store.set(key, { data, expiresAt: Date.now() + ttlMs })
  }

  async function swr(key, ttlMs, fetcher) {
    const hit = store.get(key)
    const fresh = hit && Date.now() < hit.expiresAt
    if (fresh) return hit.data

    let p = inflight.get(key)
    if (!p) {
      p = (async () => {
        const data = await fetcher()
        set(key, data, ttlMs)
        return data
      })()
      p.catch(() => {}).finally(() => inflight.delete(key))
      inflight.set(key, p)
    }
    if (hit) return hit.data // 有旧值：立即返回，后台刷新错误已吞掉（保留旧值）
    return p                 // 无旧值：等待结果（错误向上传播）
  }

  return { get, set, swr }
}
```

- [ ] **Step 4: 运行确认通过**

Run: `npm run test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/utils/cache.js tests/cache.test.js
git commit -m "feat: 内存 SWR+LRU 缓存

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 5: 上游限速请求封装（server/utils/upstream.js）

**Files:**
- Create: `server/utils/upstream.js`
- Test: `tests/upstream.test.js`

**Interfaces:**
- Consumes: 无（Node 18+ 全局 fetch）
- Produces（Task 7 三个路由消费）:
  - `KAIQIU_BASE`（常量字符串）
  - `createRateLimiter(intervalMs)` → `schedule(taskFn)` 串行 + 相邻间隔 ≥ intervalMs；模块级单例 `upstreamLimiter`（500ms）
  - `UpstreamError`（`status`, `body` 属性）
  - `fetchKaiqiu(path, opts?, limiterFn?)` → `Promise<data>`（`opts: {method?, params?, form?}`；校验 `code===1` 后返回 `data`；GET 用 params、POST 用 form-urlencoded；15s 超时；默认经 `upstreamLimiter`）

- [ ] **Step 1: 写失败测试**

```js
// tests/upstream.test.js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRateLimiter, fetchKaiqiu, UpstreamError, KAIQIU_BASE } from '../server/utils/upstream.js'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
const identity = (fn) => fn() // 测试里跳过限速延迟

beforeEach(() => { vi.stubGlobal('fetch', vi.fn()) })
afterEach(() => { vi.unstubAllGlobals() })

function jsonResponse(payload, init = {}) {
  return new Response(JSON.stringify(payload), {
    status: 200, headers: { 'content-type': 'application/json' }, ...init
  })
}

describe('createRateLimiter', () => {
  it('串行执行且相邻间隔 >= intervalMs', async () => {
    vi.useFakeTimers()
    const limiter = createRateLimiter(500)
    const starts = []
    const p1 = limiter(async () => { starts.push(Date.now()); return 1 })
    const p2 = limiter(async () => { starts.push(Date.now()); return 2 })
    await vi.advanceTimersByTimeAsync(0)
    expect(starts.length).toBe(1)
    await vi.advanceTimersByTimeAsync(500)
    expect(starts.length).toBe(2)
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(500)
    expect(await p1).toBe(1)
    expect(await p2).toBe(2)
    vi.useRealTimers()
  })
  it('前一个失败不阻塞后一个', async () => {
    const limiter = createRateLimiter(1)
    await expect(limiter(async () => { throw new Error('x') })).rejects.toThrow('x')
    expect(await limiter(async () => 'ok')).toBe('ok')
  })
})

describe('fetchKaiqiu', () => {
  it('GET：拼 query、带浏览器 UA（WAF 要求）、返回 data', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 1, msg: '', data: { name: '杭州市' } }))
    const data = await fetchKaiqiu('/publicc/GetCurrentcity', { params: { lat: 30.2, lng: 120.2 } }, identity)
    expect(data).toEqual({ name: '杭州市' })
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe(`${KAIQIU_BASE}/publicc/GetCurrentcity?lat=30.2&lng=120.2`)
    expect(init.headers['User-Agent']).toBe(UA)
    expect(init.headers['Referer']).toBe('https://kaiqiuwang.cc/')
  })
  it('POST：form-urlencoded 编码', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 1, data: { data: [] } }))
    await fetchKaiqiu('/match/lists', { method: 'POST', form: { lat: '30.2', city: '杭州市', page: 1 } }, identity)
    const [, init] = fetch.mock.calls[0]
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded')
    expect(init.body).toBe('lat=30.2&city=' + encodeURIComponent('杭州市') + '&page=1')
  })
  it('HTTP 非 200 → UpstreamError', async () => {
    fetch.mockResolvedValue(new Response('forbidden', { status: 403 }))
    await expect(fetchKaiqiu('/match/lists', {}, identity)).rejects.toMatchObject({
      name: 'UpstreamError', status: 403
    })
  })
  it('返回非 JSON → UpstreamError', async () => {
    fetch.mockResolvedValue(new Response('<html>', { status: 200 }))
    await expect(fetchKaiqiu('/match/lists', {}, identity)).rejects.toMatchObject({ name: 'UpstreamError' })
  })
  it('code != 1 → UpstreamError', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 0, msg: '参数错误' }))
    await expect(fetchKaiqiu('/x', {}, identity)).rejects.toThrow('参数错误')
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npm run test`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现**

```js
// server/utils/upstream.js
export const KAIQIU_BASE = 'https://kaiqiuwang.cc/xcx/public/index.php/api'

/** 上游 WAF 拦截非浏览器 UA（Python-urllib 实测 403），必须伪装浏览器 */
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
const UPSTREAM_TIMEOUT_MS = 15000
export const MIN_INTERVAL_MS = 500

/** 串行限速器：同一时刻 1 个在途任务，相邻任务起始间隔 >= intervalMs */
export function createRateLimiter(intervalMs = MIN_INTERVAL_MS) {
  let chain = Promise.resolve()
  let lastAt = 0
  return function schedule(task) {
    const run = chain.then(async () => {
      const wait = Math.max(0, lastAt + intervalMs - Date.now())
      if (wait > 0) await new Promise((r) => setTimeout(r, wait))
      lastAt = Date.now()
      return task()
    })
    chain = run.then(() => {}, () => {}) // 失败不阻塞后续
    return run
  }
}

/** 模块级单例：全进程对上游串行 500ms */
export const upstreamLimiter = createRateLimiter(MIN_INTERVAL_MS)

export class UpstreamError extends Error {
  constructor(message, { status = 0, body = '' } = {}) {
    super(message)
    this.name = 'UpstreamError'
    this.status = status
    this.body = body
  }
}

/**
 * 请求开球网上游接口并解开信封（code===1 → data）。
 * @param {string} path 如 '/match/lists'（大小写敏感）
 * @param {{method?: 'GET'|'POST', params?: Record<string,unknown>, form?: Record<string,unknown>}} [opts]
 * @param {(fn: () => Promise<any>) => Promise<any>} [limiterFn] 测试可注入 identity
 */
export async function fetchKaiqiu(path, opts = {}, limiterFn = upstreamLimiter) {
  const url = new URL(KAIQIU_BASE + path)
  if (opts.params) {
    for (const [k, v] of Object.entries(opts.params)) url.searchParams.set(k, String(v))
  }
  /** @type {RequestInit} */
  const init = {
    method: opts.method ?? 'GET',
    headers: { 'User-Agent': BROWSER_UA, Referer: 'https://kaiqiuwang.cc/' },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
  }
  if (init.method === 'POST' && opts.form) {
    init.headers['Content-Type'] = 'application/x-www-form-urlencoded'
    init.body = new URLSearchParams(Object.entries(opts.form).map(([k, v]) => [k, String(v)])).toString()
  }
  return limiterFn(async () => {
    const res = await fetch(url, init)
    const text = await res.text()
    if (!res.ok) throw new UpstreamError(`上游 HTTP ${res.status}`, { status: res.status, body: text.slice(0, 200) })
    let json
    try { json = JSON.parse(text) } catch {
      throw new UpstreamError('上游返回非 JSON', { status: res.status, body: text.slice(0, 200) })
    }
    if (json.code !== 1) throw new UpstreamError(`上游业务错误：${json.msg || 'code=' + json.code}`, { status: res.status })
    return json.data
  })
}
```

- [ ] **Step 4: 运行确认通过**

Run: `npm run test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/utils/upstream.js tests/upstream.test.js
git commit -m "feat: 上游限速请求封装（UA/串行500ms/信封解包）

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 6: 响应归一化 + 真实 fixtures（server/utils/matchNormalizer.js）

**Files:**
- Create: `server/utils/matchNormalizer.js`
- Create: `tests/fixtures/upstream-list-page1.json`（录制）, `tests/fixtures/upstream-detail-116260.json`（录制）
- Test: `tests/normalizer.test.js`

**Interfaces:**
- Consumes: 无
- Produces（Task 7 路由消费）:
  - `normalizeMatchListItem(raw)` → `MatchListItem`（camelCase；`juli/membernum/lng/lat` 转数字，非法→`null`/`0`）
  - `normalizeGroup(raw)` → `MatchGroup`（`point_1→point1` 等 snake→camel，全转数字）
  - `normalizeMatchDetail(raw)` → `{detail: {eventid,title,province,city,location,starttime,deadline,starttime0,arenaName,note,mobile,weixin}, items: MatchGroup[]}`（**丢弃**上游 `detail.detail` URL 编码长文 HTML）

- [ ] **Step 1: 录制真实 fixtures**

```bash
mkdir -p tests/fixtures
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
BASE="https://kaiqiuwang.cc/xcx/public/index.php/api"
curl -s --max-time 30 -H "User-Agent: $UA" -X POST "$BASE/match/lists" \
  --data "lat=30.2084&lng=120.2120&sort=2&page=1" --data-urlencode "city=杭州市" \
  -o tests/fixtures/upstream-list-page1.json
curl -s --max-time 30 -H "User-Agent: $UA" \
  "$BASE/enter/detail?id=116260&lat=30.2084&lng=120.2120" \
  -o tests/fixtures/upstream-detail-116260.json
# 校验两份都是合法 JSON
python -I -c "import json; json.load(open('tests/fixtures/upstream-list-page1.json', encoding='utf-8')); json.load(open('tests/fixtures/upstream-detail-116260.json', encoding='utf-8')); print('fixtures OK')"
```

Expected: 输出 `fixtures OK`。若上游不可用：停止，报告用户（fixture 是解析层测试的地基）。

- [ ] **Step 2: 写失败测试**

```js
// tests/normalizer.test.js
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { normalizeMatchListItem, normalizeGroup, normalizeMatchDetail } from '../server/utils/matchNormalizer.js'

const listFixture = JSON.parse(readFileSync(new URL('./fixtures/upstream-list-page1.json', import.meta.url), 'utf-8'))
const detailFixture = JSON.parse(readFileSync(new URL('./fixtures/upstream-detail-116260.json', import.meta.url), 'utf-8'))

describe('normalizeMatchListItem', () => {
  it('snake_case → camelCase，字符串数字转 number（Review Focus #2）', () => {
    const m = normalizeMatchListItem({
      eventid: 105903, title: '测试赛', juli: '255.5748', membernum: '393',
      lng: '116.608392', lat: '40.000916', arena_name: '金盏体育小镇',
      status: '报名中', starttime: '2025-08-23 08:30', deadline: '2025-08-15 23:30'
    })
    expect(m.eventid).toBe('105903')
    expect(m.juli).toBe(255.5748)
    expect(m.membernum).toBe(393)
    expect(m.lng).toBeCloseTo(116.608392, 5)
    expect(m.arenaName).toBe('金盏体育小镇')
  })
  it('字段缺失不崩（Review Focus #4）', () => {
    const m = normalizeMatchListItem({})
    expect(m.title).toBe('无标题')
    expect(m.juli).toBeNull()
    expect(m.status).toBe('')
    expect(m.membernum).toBe(0)
  })
  it('非法数字 → null', () => {
    expect(normalizeMatchListItem({ juli: '' }).juli).toBeNull()
    expect(normalizeMatchListItem({ juli: 'abc' }).juli).toBeNull()
  })
})

describe('normalizeGroup', () => {
  it('point_1/point_2 → point1/point2，数字化', () => {
    const g = normalizeGroup({ id: '7034638', name: 'U1650 单打', match_type: '单打',
      point_1: '0', point_2: '1650', count: '50', curr_count: '10', cost: '50.00',
      age_1: '7', age_2: '70', sex: '0', condition: ' 1650分以下 ' })
    expect(g.point1).toBe(0)
    expect(g.point2).toBe(1650)
    expect(g.currCount).toBe(10)
    expect(g.cost).toBe(50)
    expect(g.matchType).toBe('单打')
    expect(g.condition).toBe('1650分以下')  // trim
  })
  it('缺失字段给安全默认值', () => {
    const g = normalizeGroup({})
    expect(g.point1).toBe(0)
    expect(g.count).toBe(0)
    expect(g.matchType).toBe('')
  })
})

describe('normalizeMatchDetail', () => {
  it('真实 fixture：结构合法（116260 有 6 个组）', () => {
    const d = normalizeMatchDetail(detailFixture.data)
    expect(d.detail.eventid).toBe('116260')
    expect(d.items).toHaveLength(6)
    for (const g of d.items) {
      expect(typeof g.point1).toBe('number')
      expect(typeof g.point2).toBe('number')
    }
    expect(d.items.some((g) => g.name.includes('首次无积分'))).toBe(true)
  })
  it('丢弃 URL 编码长文 detail.detail 字段', () => {
    const d = normalizeMatchDetail(detailFixture.data)
    expect(d.detail).not.toHaveProperty('detail')
    expect(JSON.stringify(d).length).toBeLessThan(20000) // 未携带 HTML 大字段
  })
  it('items 缺失 → 空数组', () => {
    expect(normalizeMatchDetail({ detail: { eventid: '1' } }).items).toEqual([])
  })
})

describe('真实列表 fixture 冒烟', () => {
  it('page1 每行归一化成功', () => {
    const rows = listFixture.data.data
    expect(rows.length).toBeGreaterThan(0)
    const first = normalizeMatchListItem(rows[0])
    expect(first.eventid.length).toBeGreaterThan(0)
    expect(first.title.length).toBeGreaterThan(0)
  })
})
```

- [ ] **Step 3: 运行确认失败**

Run: `npm run test`
Expected: FAIL（模块不存在）

- [ ] **Step 4: 实现**

```js
// server/utils/matchNormalizer.js
/** @returns {number|null} */
function toNum(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

const str = (v, fallback = '') => (v === null || v === undefined ? fallback : String(v))

/** 上游列表行 → MatchListItem（camelCase，数字归一化） */
export function normalizeMatchListItem(raw = {}) {
  return {
    eventid: str(raw.eventid),
    title: str(raw.title, '无标题'),
    province: str(raw.province),
    city: str(raw.city),
    starttime: str(raw.starttime),
    deadline: str(raw.deadline),
    membernum: toNum(raw.membernum) ?? 0,
    viewnum: toNum(raw.viewnum) ?? 0,
    lng: toNum(raw.lng),
    lat: toNum(raw.lat),
    juli: toNum(raw.juli),
    status: str(raw.status),
    arenaName: str(raw.arena_name),
    poster: str(raw.poster)
  }
}

/** 上游分组 → MatchGroup */
export function normalizeGroup(raw = {}) {
  return {
    id: str(raw.id),
    name: str(raw.name),
    matchType: str(raw.match_type),
    point1: toNum(raw.point_1) ?? 0,
    point2: toNum(raw.point_2) ?? 0,
    condition: str(raw.condition).trim(),
    count: toNum(raw.count) ?? 0,
    currCount: toNum(raw.curr_count) ?? 0,
    cost: toNum(raw.cost) ?? 0,
    age1: toNum(raw.age_1) ?? 0,
    age2: toNum(raw.age_2) ?? 0,
    sex: toNum(raw.sex) ?? 0
  }
}

/** 上游详情 → {detail, items}；丢弃 URL 编码长文 HTML（detail.detail） */
export function normalizeMatchDetail(raw = {}) {
  const d = raw.detail ?? {}
  return {
    detail: {
      eventid: str(d.eventid),
      title: str(d.title),
      province: str(d.province),
      city: str(d.city),
      location: str(d.location),
      starttime: str(d.starttime),
      deadline: str(d.deadline),
      starttime0: str(d.starttime0),
      arenaName: str(d.arena_name),
      note: str(d.note),
      mobile: str(d.mobile),
      weixin: str(d.weixin)
    },
    items: Array.isArray(raw.items) ? raw.items.map(normalizeGroup) : []
  }
}
```

- [ ] **Step 5: 运行确认通过**

Run: `npm run test`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add server/utils/matchNormalizer.js tests/normalizer.test.js tests/fixtures/
git commit -m "feat: 上游响应归一化 + 真实接口 fixtures

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 7: 三个代理路由（Nitro server routes）

**Files:**
- Create: `server/api/kaiqiu/city.get.js`, `server/api/kaiqiu/matches.get.js`, `server/api/kaiqiu/match/[id].get.js`
- Test: 手动 curl 验证（路由薄壳，解析层已被 Task 4-6 单测覆盖）

**Interfaces:**
- Consumes: `fetchKaiqiu`（Task 5）、`createCache`（Task 4）、`normalizeMatchListItem/normalizeMatchDetail`（Task 6）
- Produces（前端 Task 8+ 消费）:
  - `GET /api/kaiqiu/city?lat&lng` → `{ok:true, data:{city: string|null, cityId: string|null}}`（失败也 `ok:true, city:null`，spec §8 降级语义）
  - `GET /api/kaiqiu/matches?lat&lng&page&city?` → `{ok:true, data:{page,total,matches: MatchListItem[]}}`；参数非法 → HTTP 400
  - `GET /api/kaiqiu/match/:id` → `{ok:true, data:{detail, items}}`；上游失败 → `{ok:false, error}`
  - 缓存：city 24h（坐标 2 位小数）、matches 5min（坐标 4 位小数+city+page）、detail 30min（id）

- [ ] **Step 1: 写 city.get.js**

```js
// server/api/kaiqiu/city.get.js
import { fetchKaiqiu } from '../../utils/upstream.js'
import { createCache } from '../../utils/cache.js'

const cityCache = createCache({ max: 200 })

export default defineEventHandler(async (event) => {
  const q = getQuery(event)
  const lat = Number(q.lat)
  const lng = Number(q.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw createError({ statusCode: 400, statusText: 'lat/lng 必须为数字' })
  }
  try {
    const data = await cityCache.swr(
      `city:${lat.toFixed(2)},${lng.toFixed(2)}`,
      24 * 60 * 60 * 1000,
      async () => {
        const d = await fetchKaiqiu('/publicc/GetCurrentcity', { params: { lat, lng } })
        return { city: d?.name ?? null, cityId: d?.id != null ? String(d.id) : null }
      }
    )
    return { ok: true, data }
  } catch {
    // spec §8：城市反解失败 → 降级为 null，前端警告后继续用坐标查询
    return { ok: true, data: { city: null, cityId: null } }
  }
})
```

- [ ] **Step 2: 写 matches.get.js**

```js
// server/api/kaiqiu/matches.get.js
import { fetchKaiqiu } from '../../utils/upstream.js'
import { createCache } from '../../utils/cache.js'
import { normalizeMatchListItem } from '../../utils/matchNormalizer.js'

const matchesCache = createCache({ max: 300 })

export default defineEventHandler(async (event) => {
  const q = getQuery(event)
  const lat = Number(q.lat)
  const lng = Number(q.lng)
  const page = Math.max(1, Math.floor(Number(q.page) || 1))
  const city = String(q.city ?? '').trim()
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw createError({ statusCode: 400, statusText: 'lat/lng 必须为数字' })
  }
  // key 必须含坐标：juli（距离）由上游按坐标计算
  const key = `matches:${lat.toFixed(4)},${lng.toFixed(4)}:${city}:${page}`
  try {
    const data = await matchesCache.swr(key, 5 * 60 * 1000, async () => {
      const d = await fetchKaiqiu('/match/lists', {
        method: 'POST',
        form: { lat: String(lat), lng: String(lng), city, sort: '2', page: String(page) }
      })
      const rows = Array.isArray(d?.data) ? d.data : []
      return { page, total: rows.length, matches: rows.map(normalizeMatchListItem) }
    })
    return { ok: true, data }
  } catch (e) {
    return { ok: false, error: `赛事列表获取失败：${e.message}` }
  }
})
```

- [ ] **Step 3: 写 match/[id].get.js**

```js
// server/api/kaiqiu/match/[id].get.js
import { fetchKaiqiu } from '../../utils/upstream.js'
import { createCache } from '../../utils/cache.js'
import { normalizeMatchDetail } from '../../utils/matchNormalizer.js'

const detailCache = createCache({ max: 300 })

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!/^\d+$/.test(String(id))) {
    throw createError({ statusCode: 400, statusText: 'id 必须为数字' })
  }
  try {
    const data = await detailCache.swr(`detail:${id}`, 30 * 60 * 1000, async () => {
      const d = await fetchKaiqiu('/enter/detail', {
        params: { id, lat: 30.2084, lng: 120.2120 }
      })
      return normalizeMatchDetail(d)
    })
    return { ok: true, data }
  } catch (e) {
    return { ok: false, error: `赛事详情获取失败：${e.message}` }
  }
})
```

- [ ] **Step 4: 手动验证**

以 run_in_background 启动 `npm run dev`，然后：

```bash
UA_HINT=ok
# 1) 城市反解
curl -s "http://localhost:3000/api/kaiqiu/city?lat=30.2084&lng=120.2120"
# 期望：{"ok":true,"data":{"city":"杭州市","cityId":"12597"}}

# 2) 列表
curl -s "http://localhost:3000/api/kaiqiu/matches?lat=30.2084&lng=120.2120&page=1&city=%E6%9D%AD%E5%B7%9E%E5%B8%82" | head -c 300
# 期望：ok:true，matches 数组；第二次调用应显著变快（缓存命中）

# 3) 参数校验
curl -s -o /dev/null -w "%{http_code}" "http://localhost:3000/api/kaiqiu/matches?lat=abc&lng=1"
# 期望：400

# 4) 详情
curl -s "http://localhost:3000/api/kaiqiu/match/116260" | head -c 300
# 期望：ok:true，items 数组 6 项，无 detail.detail 长文
```

全部符合期望后停止 dev。

- [ ] **Step 5: Commit**

```bash
git add server/api/
git commit -m "feat: 开球网三个代理路由（city/matches/match detail）

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 8: 列表页 M1（useMatches + 手动定位表单 + 卡片列表）

**Files:**
- Create: `app/composables/useMatches.js`, `app/components/ManualLocationForm.vue`, `app/components/MatchCard.vue`, `app/components/MatchList.vue`, `app/pages/index.vue`
- Test: 手动验证（UI 任务，spec §9）

**Interfaces:**
- Consumes: 三个代理路由（Task 7）；`applyFilters/defaultFilterState/parseRatingHint`（Task 2）
- Produces:
  - `useMatches()` → `{ city, matches, loading, error, exhausted, page, search(center), loadMore(center) }`
    - `center = {lat:number, lng:number}`；`search` 清空后取城市+并行拉 1~3 页（服务端队列天然串行）；`loadMore` 拉下一页追加（按 eventid 去重）
    - `matches` 为 `useState('kq:matches')` 全局态（弹层/联动跨组件读取）
  - `ManualLocationForm`：props 无；emit `search(center)`；包含 lat/lng 数字输入 + 城市名可选输入 + 查询按钮
  - `MatchCard`：props `{ match: MatchListItem, selected: boolean, ratingState: string }`；emit `select(eventid)`；`ratingState` ∈ `'playable'|'not-playable'|'no-group-data'|'pending'|'none'`（Task 12 填充，本任务先传 'none'）
  - `MatchList`：props `{ matches, selectedId, loading, exhausted }`；emit `select(eventid)`, `load-more`
  - `index.vue`：持有 `filterState`（reactive）与 `center`，此任务先以 ManualLocationForm 作为唯一入口（Task 9 起地图为主入口，此表单保留为降级面板）

- [ ] **Step 1: 写 useMatches.js**

```js
// app/composables/useMatches.js
export function useMatches() {
  const city = useState('kq:city', () => null)
  const matches = useState('kq:matches', () => [])
  const page = useState('kq:page', () => 0)
  const loading = useState('kq:loading', () => false)
  const exhausted = useState('kq:exhausted', () => false)
  const error = useState('kq:error', () => '')

  async function fetchCity(lat, lng) {
    try {
      const res = await $fetch('/api/kaiqiu/city', { params: { lat, lng } })
      city.value = res?.data?.city ?? null
    } catch {
      city.value = null
    }
    return city.value
  }

  async function fetchPage(lat, lng, pageNum, cityName) {
    const res = await $fetch('/api/kaiqiu/matches', {
      params: { lat, lng, page: pageNum, city: cityName ?? '' }
    })
    if (!res?.ok) {
      error.value = res?.error || '赛事列表获取失败'
      return 0
    }
    const rows = res.data.matches || []
    const seen = new Set(matches.value.map((m) => m.eventid))
    matches.value = [...matches.value, ...rows.filter((r) => !seen.has(r.eventid))]
    page.value = pageNum
    if (rows.length === 0) exhausted.value = true
    return rows.length
  }

  /** 主查询：重置 → 反解城市 → 并行拉 1~3 页 */
  async function search(center) {
    loading.value = true
    error.value = ''
    matches.value = []
    page.value = 0
    exhausted.value = false
    try {
      const cityName = await fetchCity(center.lat, center.lng)
      await Promise.all([1, 2, 3].map((p) => fetchPage(center.lat, center.lng, p, cityName)))
    } catch (e) {
      error.value = `查询失败：${e?.message || e}`
    } finally {
      loading.value = false
    }
  }

  /** 滚动加载下一页 */
  async function loadMore(center) {
    if (loading.value || exhausted.value || page.value === 0) return
    loading.value = true
    try {
      await fetchPage(center.lat, center.lng, page.value + 1, city.value)
    } finally {
      loading.value = false
    }
  }

  return { city, matches, loading, error, exhausted, page, search, loadMore, fetchCity }
}
```

- [ ] **Step 2: 写 ManualLocationForm.vue**

```vue
<!-- app/components/ManualLocationForm.vue -->
<script setup>
const emit = defineEmits(['search'])
const lat = defineModel('lat', { type: String, default: '30.2084' })
const lng = defineModel('lng', { type: String, default: '120.2120' })

function submit() {
  const la = Number(lat.value)
  const ln = Number(lng.value)
  if (!Number.isFinite(la) || !Number.isFinite(ln)) {
    alert('请输入合法的经纬度数字')
    return
  }
  emit('search', { lat: la, lng: ln })
}
</script>

<template>
  <form class="manual-form" @submit.prevent="submit">
    <label>纬度 lat <input v-model="lat" type="text" inputmode="decimal" /></label>
    <label>经度 lng <input v-model="lng" type="text" inputmode="decimal" /></label>
    <button type="submit">查询周边赛事</button>
  </form>
</template>

<style scoped>
.manual-form { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.manual-form label { display: flex; gap: 4px; align-items: center; }
.manual-form input { width: 110px; }
</style>
```

- [ ] **Step 3: 写 MatchCard.vue**

```vue
<!-- app/components/MatchCard.vue -->
<script setup>
import { parseRatingHint } from '../../shared/filter.js'

const props = defineProps({
  match: { type: Object, required: true },
  selected: { type: Boolean, default: false },
  ratingState: { type: String, default: 'none' } // playable|not-playable|no-group-data|pending|none
})
const emit = defineEmits(['select'])

const RATING_LABEL = {
  playable: '可报', 'not-playable': '不可报', 'no-group-data': '积分数据未加载',
  pending: '积分加载中…', none: ''
}
</script>

<template>
  <div class="card" :class="{ selected: props.selected }" @click="emit('select', props.match.eventid)">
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
      <span v-if="parseRatingHint(props.match.title)" class="hint">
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
.card { border: 1px solid #e3e3e3; border-radius: 8px; padding: 10px 12px; margin-bottom: 8px; cursor: pointer; background: #fff; }
.card.selected { border-color: #c2410c; box-shadow: 0 0 0 2px rgba(194, 65, 12, 0.2); }
.row1 { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
.title { font-weight: 600; }
.meta, .meta2 { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 6px; color: #555; font-size: 12.5px; }
.dim { color: #999; }
.badge { font-size: 12px; padding: 1px 8px; border-radius: 10px; white-space: nowrap; }
.badge.playable { background: #dcfce7; color: #166534; }
.badge.not-playable { background: #f1f1f1; color: #888; }
.badge.no-group-data, .badge.pending { background: #fef9c3; color: #854d0e; }
.hint { color: #9a3412; }
</style>
```

- [ ] **Step 4: 写 MatchList.vue**

```vue
<!-- app/components/MatchList.vue -->
<script setup>
const props = defineProps({
  matches: { type: Array, default: () => [] },
  selectedId: { type: String, default: '' },
  loading: { type: Boolean, default: false },
  exhausted: { type: Boolean, default: false }
})
const emit = defineEmits(['select', 'load-more'])

const listEl = ref(null)

function onScroll() {
  const el = listEl.value
  if (!el) return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 60) {
    if (!props.loading && !props.exhausted && props.matches.length) emit('load-more')
  }
}
</script>

<template>
  <div ref="listEl" class="match-list" @scroll="onScroll">
    <slot />
    <MatchCard
      v-for="m in props.matches"
      :key="m.eventid"
      :match="m"
      :selected="m.eventid === props.selectedId"
      @select="(id) => emit('select', id)"
    />
    <div v-if="props.loading" class="state">加载中…</div>
    <div v-else-if="props.exhausted && props.matches.length" class="state">没有更多了</div>
  </div>
</template>

<style scoped>
.match-list { overflow-y: auto; }
.state { text-align: center; color: #999; padding: 10px 0; font-size: 12.5px; }
</style>
```

- [ ] **Step 5: 写 index.vue（M1 版：手动定位入口）**

```vue
<!-- app/pages/index.vue -->
<script setup>
import { defaultFilterState, applyFilters } from '../../shared/filter.js'
import { useMatches } from '../composables/useMatches.js'

const center = ref(null) // {lat, lng}
const filterState = reactive(defaultFilterState())
const selectedId = ref('')

const { city, matches, loading, error, exhausted, search, loadMore } = useMatches()

const filtered = computed(() =>
  center.value ? applyFilters(matches.value, filterState) : []
)

function onManualSearch(c) {
  center.value = c
  search(c)
}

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
    </header>
    <div class="body">
      <section class="left">
        <ManualLocationForm @search="onManualSearch" />
        <p v-if="error" class="error">{{ error }}</p>
      </section>
      <aside class="right">
        <MatchList
          :matches="filtered"
          :selected-id="selectedId"
          :loading="loading"
          :exhausted="exhausted"
          @select="(id) => (selectedId = id)"
          @load-more="onLoadMore"
        >
          <div v-if="!center" class="state">输入经纬度开始查询</div>
          <div v-else-if="!loading && !filtered.length" class="state">
            周边无赛事——试试放大半径、放宽筛选或移动中心点
          </div>
        </MatchList>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; height: 100vh; }
.topbar { display: flex; gap: 16px; align-items: baseline; padding: 8px 14px; border-bottom: 1px solid #eee; }
.body { flex: 1; display: flex; min-height: 0; }
.left { width: 340px; padding: 12px; border-right: 1px solid #eee; }
.right { flex: 1; padding: 12px; overflow: hidden; }
.dim { color: #999; }
.error { color: #b91c1c; }
.state { color: #999; text-align: center; padding: 30px 0; }
@media (max-width: 900px) {
  .body { flex-direction: column; }
  .left { width: auto; }
}
</style>
```

- [ ] **Step 6: 手动验证（M1 验收）**

后台启动 `npm run dev`，浏览器打开 `http://localhost:3000`：
1. 默认显示"输入经纬度开始查询"
2. 经纬度用默认值（杭州）点"查询周边赛事" → 数秒后右侧出现赛事卡片（≥3 页去重后 40+ 场），城市显示"杭州市"
3. 修改 lat 为 `31.23` lng `121.47`（上海）→ 列表刷新为上海赛事
4. 卡片显示：标题、时间、距离、状态、球馆、报名数；默认过滤（30天内+报名中+10km）生效——距离 >10km 的卡片不出现
5. 滚动到底 → 触发"加载中…" → 第 4 页追加
6. 控制台无报错

- [ ] **Step 7: Commit**

```bash
git add app/
git commit -m "feat: M1 列表页（useMatches/手动定位/卡片列表）

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 9: 高德地图 MapPanel（选点/半径圈/POI 搜索/降级）

**Files:**
- Create: `app/components/MapPanel.vue`
- Modify: `app/pages/index.vue`（地图为主入口，ManualLocationForm 转降级面板）
- Create: `.env`（**主会话执行**：写入真实 `AMAP_KEY`/`AMAP_SECRET`——值来自会话上下文，本计划与任何提交文件中不得出现）
- Test: 手动验证

**Interfaces:**
- Consumes: `runtimeConfig.public.amapKey/amapSecret`（Task 1）；`useMatches().search`（Task 8）
- Produces:
  - `MapPanel` props：`{ center: {lat,lng}|null, radiusKm: number, markers: Array<{eventid,lat,lng,title,status}>, selectedId: string, searchBox: boolean }`
  - emits：`update:center(center)`（地图点击）、`select(eventid)`（标记点击）、`unavailable()`（加载失败）
  - **坐标约定**：全链路 `{lat, lng}` 对象；高德 API 只在 MapPanel 内部转换 `[lng, lat]`
  - index.vue：新增 `mapAvailable` ref；`unavailable` 时显示警告条 + ManualLocationForm（保留 Task 8 交互）；地图点击 → 防抖 800ms → `search(center)`

- [ ] **Step 0:（主会话执行）创建 .env**

内容为会话上下文中用户提供的真实值，形如：

```
AMAP_KEY=<用户提供的高德 Key>
AMAP_SECRET=<用户提供的安全密钥 jscode>
```

写入后 `git status` 确认 `.env` 未被跟踪（.gitignore 已覆盖）。

- [ ] **Step 1: 写 MapPanel.vue**

```vue
<!-- app/components/MapPanel.vue -->
<script setup>
import AMapLoader from '@amap/amap-jsapi-loader'

const config = useRuntimeConfig()
const props = defineProps({
  center: { type: Object, default: null },          // {lat, lng}
  radiusKm: { type: Number, default: 10 },
  markers: { type: Array, default: () => [] },       // [{eventid,lat,lng,title,status}]
  selectedId: { type: String, default: '' },
  searchBox: { type: Boolean, default: true }
})
const emit = defineEmits(['update:center', 'select', 'unavailable'])

const mapEl = ref(null)
const searchKw = ref('')
let AMap = null
let map = null
let circleObj = null
/** @type {Map<string, any>} */
const markerObjs = new Map()

const FALLBACK_CENTER = [120.212, 30.2084] // 高德用 [lng, lat]

onMounted(async () => {
  if (!config.public.amapKey) {
    emit('unavailable')
    return
  }
  try {
    // 安全密钥必须在 Loader 加载前设置
    window._AMapSecurityConfig = { securityJsCode: config.public.amapSecret }
    AMap = await AMapLoader({
      key: config.public.amapKey,
      version: '2.0',
      plugins: ['AMap.PlaceSearch', 'AMap.AutoComplete']
    })
    map = new AMap.Map(mapEl.value, {
      zoom: 11,
      center: props.center ? [props.center.lng, props.center.lat] : FALLBACK_CENTER
    })
    map.on('click', (e) => {
      emit('update:center', { lat: e.lnglat.getLat(), lng: e.lnglat.getLng() })
    })
    syncCircle()
  } catch (e) {
    console.warn('高德地图加载失败：', e?.message || e)
    emit('unavailable')
  }
})

onBeforeUnmount(() => { map?.destroy() })

function syncCircle() {
  if (!map || !AMap) return
  const c = props.center ? [props.center.lng, props.center.lat] : FALLBACK_CENTER
  if (!circleObj) {
    circleObj = new AMap.Circle({
      center: c,
      radius: props.radiusKm * 1000,
      strokeColor: '#c2410c',
      strokeWeight: 1.5,
      strokeOpacity: 0.7,
      fillColor: '#c2410c',
      fillOpacity: 0.08
    })
    map.add(circleObj)
  } else {
    circleObj.setCenter(c)
    circleObj.setRadius(props.radiusKm * 1000)
  }
}

function syncMarkers() {
  if (!map || !AMap) return
  const wanted = new Set(props.markers.map((m) => m.eventid))
  for (const [id, mk] of markerObjs) {
    if (!wanted.has(id)) { map.remove(mk); markerObjs.delete(id) }
  }
  for (const m of props.markers) {
    if (m.lat == null || m.lng == null || markerObjs.has(m.eventid)) continue
    const mk = new AMap.Marker({
      position: [m.lng, m.lat],
      title: m.title,
      label: { content: shortTitle(m.title), direction: 'top', offset: new AMap.Pixel(0, -4) }
    })
    mk.on('click', () => emit('select', m.eventid))
    map.add(mk)
    markerObjs.set(m.eventid, mk)
  }
}

function shortTitle(t) {
  const s = String(t || '')
  return s.length > 12 ? s.slice(0, 12) + '…' : s
}

function panToSelected() {
  if (!map) return
  const m = props.markers.find((x) => x.eventid === props.selectedId)
  if (m && m.lat != null) {
    map.panTo([m.lng, m.lat])
    map.setZoom(14)
  }
}

watch(() => props.center, syncCircle)
watch(() => props.radiusKm, syncCircle)
watch(() => props.markers, syncMarkers, { deep: true })
watch(() => props.selectedId, panToSelected)

function onSearch() {
  const kw = searchKw.value.trim()
  if (!kw || !AMap) return
  const placeSearch = new AMap.PlaceSearch({ city: '全国', pageSize: 1 })
  placeSearch.search(kw, (status, result) => {
    if (status === 'complete' && result?.poiList?.pois?.length) {
      const p = result.poiList.pois[0]
      emit('update:center', { lat: p.location.getLat(), lng: p.location.getLng() })
    } else {
      alert('未找到该地址，换个关键词试试')
    }
  })
}
</script>

<template>
  <div class="map-wrap">
    <div v-if="props.searchBox" class="search-bar">
      <input
        v-model="searchKw"
        placeholder="搜索地址，如：西湖文化广场"
        @keydown.enter="onSearch"
      />
      <button @click="onSearch">搜索</button>
      <span class="tip">点击地图设置中心点</span>
    </div>
    <div ref="mapEl" class="map" />
  </div>
</template>

<style scoped>
.map-wrap { display: flex; flex-direction: column; height: 100%; }
.search-bar { display: flex; gap: 8px; align-items: center; padding-bottom: 8px; }
.search-bar input { flex: 1; max-width: 300px; }
.tip { color: #999; font-size: 12px; }
.map { flex: 1; min-height: 380px; border-radius: 8px; overflow: hidden; }
</style>
```

- [ ] **Step 2: index.vue 改造（地图为主入口 + 降级）**

在 Task 8 的 index.vue 基础上修改 `<script setup>` 与模板：

```js
// script setup 追加/修改
const mapAvailable = ref(true)
const center = ref(null)
const filterState = reactive(defaultFilterState())
const selectedId = ref('')
const { city, matches, loading, error, exhausted, search, loadMore } = useMatches()
const filtered = computed(() => (center.value ? applyFilters(matches.value, filterState) : []))

const markerList = computed(() =>
  filtered.value.map((m) => ({
    eventid: m.eventid, lat: m.lat, lng: m.lng, title: m.title, status: m.status
  }))
)

let debounceTimer = null
function onMapCenter(c) {
  center.value = c
  clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => search(c), 800) // spec：防抖 800ms
}
```

模板 `.left` 区改为：

```html
<section class="left">
  <template v-if="mapAvailable">
    <MapPanel
      :center="center"
      :radius-km="filterState.radiusKm ?? 10"
      :markers="markerList"
      :selected-id="selectedId"
      @update:center="onMapCenter"
      @select="(id) => (selectedId = id)"
      @unavailable="mapAvailable = false"
    />
  </template>
  <template v-else>
    <p class="warn">⚠ 地图不可用（Key 无效或加载失败），已切换手动输入模式，查询功能不受影响</p>
    <ManualLocationForm @search="onManualSearch" />
  </template>
  <p v-if="error" class="error">{{ error }}</p>
</section>
```

（`onManualSearch` 沿用 Task 8 定义。）

- [ ] **Step 3: 手动验证（M2 验收）**

后台启动 `npm run dev`，浏览器打开：
1. 地图正常渲染（瓦片出图，无 `INVALID_USER_KEY` 报错）
2. 点击地图杭州某点 → 800ms 防抖后触发查询 → 列表刷新、橙色半径圈出现在点击处
3. 半径圈大小随筛选半径变化（临时改 `filterState.radiusKm` 或后续 Task 10 的控件）
4. 搜索"西湖文化广场" → 中心点飞到该位置并触发查询
5. 半径内的赛事出现在地图标记 + 列表（同一场）
6. **降级验证**：临时把 `.env` 的 AMAP_KEY 改成 `invalid` 重启 → 页面出现警告条 + 手动输入表单，查询仍可用（Review Focus #5）；验证后恢复 `.env`
7. 控制台无报错

- [ ] **Step 4: Commit**

```bash
git add app/components/MapPanel.vue app/pages/index.vue
git commit -m "feat: 高德地图选点/半径圈/POI搜索/降级模式

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 10: 筛选栏 FilterBar（完整筛选与排序控件）

**Files:**
- Create: `app/components/FilterBar.vue`
- Modify: `app/pages/index.vue`（右侧栏顶部挂 FilterBar）
- Test: 手动验证（filter.js 逻辑已被 Task 2 单测覆盖，此处只验证接线）

**Interfaces:**
- Consumes: `defaultFilterState()`（Task 2）；`FilterState` 形状
- Produces:
  - `FilterBar` props `{ state: FilterState }`；emit `update:state(newState)`（整体替换，保持单向数据流）
  - 控件与取值：关键词 text；状态 select `报名中|报名已结束|all`；时间 select `未来7天(next7)|未来30天(next30)|自定义(custom)|不限(none)`（custom 显示两个 date input）；半径 select `5|10|30|50|null(不限)`；积分 select `不限(none)|我的积分(mine)|积分区间(range)`（mine→数字输入"我的积分"；range→min/max 两个数字输入）；排序 select `开赛时间↑|开赛时间↓|距离↑|报名截止↑`
  - index.vue：`<FilterBar :state="filterState" @update:state="(s) => Object.assign(filterState, s)" />`

- [ ] **Step 1: 写 FilterBar.vue**

```vue
<!-- app/components/FilterBar.vue -->
<script setup>
const props = defineProps({ state: { type: Object, required: true } })
const emit = defineEmits(['update:state'])

function patch(part) {
  emit('update:state', { ...props.state, ...part })
}
function patchTime(part) {
  emit('update:state', { ...props.state, time: { ...props.state.time, ...part } })
}
function patchRating(part) {
  emit('update:state', { ...props.state, rating: { ...props.state.rating, ...part } })
}
function onSortChange(e) {
  const [sortKey, sortDir] = e.target.value.split(':')
  patch({ sortKey, sortDir })
}
const sortValue = computed(() => `${props.state.sortKey}:${props.state.sortDir}`)
</script>

<template>
  <div class="filter-bar">
    <input
      class="kw"
      :value="props.state.keyword"
      placeholder="关键词（标题/球馆）"
      @input="(e) => patch({ keyword: e.target.value })"
    />
    <select :value="props.state.status" @change="(e) => patch({ status: e.target.value })">
      <option value="报名中">报名中</option>
      <option value="报名已结束">已截止</option>
      <option value="all">全部状态</option>
    </select>
    <select :value="props.state.time.preset" @change="(e) => patchTime({ preset: e.target.value })">
      <option value="next7">未来7天</option>
      <option value="next30">未来30天</option>
      <option value="custom">自定义</option>
      <option value="none">不限时间</option>
    </select>
    <template v-if="props.state.time.preset === 'custom'">
      <input type="date" :value="props.state.time.from || ''" @change="(e) => patchTime({ from: e.target.value })" />
      <input type="date" :value="props.state.time.to || ''" @change="(e) => patchTime({ to: e.target.value })" />
    </template>
    <select
      :value="String(props.state.radiusKm)"
      @change="(e) => patch({ radiusKm: e.target.value === 'null' ? null : Number(e.target.value) })"
    >
      <option value="5">半径5km</option>
      <option value="10">半径10km</option>
      <option value="30">半径30km</option>
      <option value="50">半径50km</option>
      <option value="null">不限距离</option>
    </select>
    <select :value="props.state.rating.type" @change="(e) => patchRating({ type: e.target.value })">
      <option value="none">积分不限</option>
      <option value="mine">我的积分</option>
      <option value="range">积分区间</option>
    </select>
    <input
      v-if="props.state.rating.type === 'mine'"
      type="number"
      class="num"
      placeholder="我的积分 如1650"
      :value="props.state.rating.myRating ?? ''"
      @input="(e) => patchRating({ myRating: e.target.value === '' ? null : Number(e.target.value) })"
    />
    <template v-if="props.state.rating.type === 'range'">
      <input type="number" class="num" placeholder="最低" :value="props.state.rating.min ?? ''"
        @input="(e) => patchRating({ min: e.target.value === '' ? null : Number(e.target.value) })" />
      <input type="number" class="num" placeholder="最高" :value="props.state.rating.max ?? ''"
        @input="(e) => patchRating({ max: e.target.value === '' ? null : Number(e.target.value) })" />
    </template>
    <select :value="sortValue" @change="onSortChange">
      <option value="starttime:asc">开赛时间↑</option>
      <option value="starttime:desc">开赛时间↓</option>
      <option value="juli:asc">距离↑</option>
      <option value="deadline:asc">报名截止↑</option>
    </select>
  </div>
</template>

<style scoped>
.filter-bar { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; padding-bottom: 10px; }
.kw { width: 180px; }
.num { width: 110px; }
</style>
```

- [ ] **Step 2: index.vue 挂载**

`<aside class="right">` 内 `MatchList` 之前加：

```html
<FilterBar :state="filterState" @update:state="(s) => Object.assign(filterState, s)" />
```

script setup 导入 `FilterBar`（Nuxt 组件自动导入 components/ 目录，无需 import 语句；ManualLocationForm 同理——若 dev 中发现自动导入未生效，补显式 import）。

- [ ] **Step 3: 手动验证**

1. 关键词"霸王" → 只剩标题/球馆含霸王的卡片
2. 状态切"全部" → 已截止的比赛出现
3. 时间"自定义"选某一天 → 只剩当天开赛
4. 半径切 50 → 距离 50km 内全部出现（对照卡片距离值）；"不限距离" → 跨城推荐位也出现
5. 排序切"距离↑" → 列表按距离从小到大（Review Focus #2 已由单测保证，此处目测确认）
6. 组合：关键词+半径+排序同时生效
7. 地图半径圈随半径 select 变化

- [ ] **Step 4: Commit**

```bash
git add app/components/FilterBar.vue app/pages/index.vue
git commit -m "feat: 完整筛选排序栏（时间/积分/状态/关键词/半径/排序）

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 11: 积分渐进加载 + 可报标记

**Files:**
- Modify: `app/composables/useMatches.js`（追加 groups 状态与 ensureGroups）
- Modify: `app/components/MatchCard.vue`（消费 groups 显示积分摘要）
- Modify: `app/components/MatchList.vue`（筛选结果变化时触发 ensureGroups）
- Test: 手动验证

**Interfaces:**
- Consumes: `runPool`（Task 3）、`judgeMatch/applyFilters`（Task 2）、`/api/kaiqiu/match/:id`（Task 7）
- Produces:
  - `useMatches()` 追加返回：`groupsByEvent`（`useState('kq:groups')` → `Record<eventid, MatchGroup[] | 'pending'>`）、`ensureGroups(eventids)`（缺失的 id 用 runPool 并发 2 拉取，填充 groupsByEvent；失败置 `[]` 并允许重试）
  - index.vue：`watch(filtered, (list) => ensureGroups(list.map(m => m.eventid)), { immediate: true })`
  - MatchCard 新增 prop `groups: MatchGroup[]|null`；积分摘要逻辑：
    - `groups === null` → 显示 `pending` 徽标"积分加载中…"
    - `groups` 有比赛组 → 显示最优组（judgeMatch 为 playable 的第一个组，否则积分范围最窄的组）`组名 U1650 (0~1650)` + judgeMatch 徽标（需传 `myRating` 或由父层算好 ratingState 传入）
    - `groups === []` → `no-group-data` 徽标
  - index.vue：`ratingStateOf(match)` 函数：`groupsByEvent[m.eventid] === undefined → 'none'`；`'pending' → 'pending'`；否则 `judgeMatch(groups, filterState.rating.myRating ?? null)` 映射（myRating 为 null 时无徽标）

- [ ] **Step 1: useMatches.js 追加**

```js
// 追加到 useMatches() 内（return 前）
const groupsByEvent = useState('kq:groups', () => ({}))

async function ensureGroups(eventids) {
  const missing = eventids.filter((id) => groupsByEvent.value[id] === undefined)
  if (!missing.length) return
  for (const id of missing) groupsByEvent.value[id] = 'pending'
  const { runPool } = await import('../../shared/concurrency.js')
  await runPool(missing, 2, async (id) => {
    try {
      const res = await $fetch(`/api/kaiqiu/match/${id}`)
      groupsByEvent.value[id] = res?.ok ? res.data.items : []
    } catch {
      groupsByEvent.value[id] = []
    }
  })
}

// return 追加：groupsByEvent, ensureGroups
```

- [ ] **Step 2: MatchCard 积分摘要**

props 追加 `groups: { type: Array, default: null }`；模板 row1 的徽标逻辑改为（替换 Task 8 的静态 `ratingState` 展示，保留 prop 供父层传）：

```js
// script setup 追加
import { judgeMatch, isCompetitionGroup } from '../../shared/filter.js'
const bestGroup = computed(() => {
  const gs = (props.groups || []).filter(isCompetitionGroup)
  if (!gs.length) return null
  const my = props.myRating
  if (my != null) {
    const hit = gs.find((g) => judgeMatch([g], my) === 'playable')
    if (hit) return hit
  }
  return gs.slice().sort((a, b) => (a.point2 - a.point1) - (b.point2 - b.point1))[0]
})
```

模板 meta 行追加：

```html
<span v-if="bestGroup" class="group-chip">
  {{ bestGroup.name }}（{{ bestGroup.point1 || 0 }}~{{ bestGroup.point2 || 0 }}）
</span>
```

新 prop `myRating: { type: Number, default: null }`。

- [ ] **Step 3: index.vue 接线**

```js
// filtered 计算后追加
const ratingStateOf = (m) => {
  const g = groupsByEvent.value[m.eventid]
  if (g === undefined) return 'none'
  if (g === 'pending') return 'pending'
  if (!filterState.rating.myRating) return 'none'
  return judgeMatch(g, filterState.rating.myRating)
}
watch(filtered, (list) => ensureGroups(list.map((m) => m.eventid)), { immediate: true })
```

MatchCard 调用传参：`:groups="groupsByEvent[m.eventid] === 'pending' ? null : (groupsByEvent[m.eventid] ?? null)" :my-rating="filterState.rating.myRating" :rating-state="ratingStateOf(m)"`。

（`groupsByEvent, ensureGroups` 从 `useMatches()` 解构追加。）

- [ ] **Step 4: 手动验证**

1. 查询杭州 → 列表先出卡片（徽标"积分加载中…"闪现或直接出现积分摘要，取决于网络）
2. 数秒后卡片出现组别 chip（如 `U1650 单打（0~1650）`）——服务端缓存命中时秒出
3. 输入我的积分 `1650` → 部分卡片变绿色"可报"；抽查 2 场：点开列表确认其组别区间确实覆盖 1650 且名额未满
4. 输入 `2500` → "可报"卡片集合变化（多为 0~0 无限制组或 U2500+ 组）
5. Network 面板确认 `/api/kaiqiu/match/*` 请求**串行间隔 ≥0.5s**（服务端限速生效）
6. 刷新页面后重复查询 → 积分摘要即时出现（30min detail 缓存）

- [ ] **Step 5: Commit**

```bash
git add app/
git commit -m "feat: 积分渐进加载与可报标记

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 12: 赛事详情弹层 MatchDetailModal

**Files:**
- Create: `app/components/MatchDetailModal.vue`
- Modify: `app/pages/index.vue`（selectedId 非空时渲染弹层；卡片点击 = 选中 + 开弹层）
- Test: 手动验证

**Interfaces:**
- Consumes: `/api/kaiqiu/match/:id`（Task 7）；`MatchGroup` 字段
- Produces:
  - `MatchDetailModal` props `{ eventid: string|null, myRating: number|null }`；emit `close`
  - 内容：标题/时间/地点/球馆/联系人(note/mobile) + 分组表格：`组名 | 类型 | 积分范围 | 名额(已报/总) | 费用 | 限制说明(condition)`；若 `myRating` 非空，可报组高亮（judgeMatch([g], myRating)==='playable' 行加 ✅）
  - 行为：open 时请求；loading 骨架；错误显示重试按钮；ESC/点击遮罩关闭； Teleport 到 body

- [ ] **Step 1: 写 MatchDetailModal.vue**

```vue
<!-- app/components/MatchDetailModal.vue -->
<script setup>
import { judgeMatch, isCompetitionGroup } from '../../shared/filter.js'

const props = defineProps({
  eventid: { type: String, required: true },
  myRating: { type: Number, default: null }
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
  } catch (e) {
    error.value = e?.message || '获取失败'
  } finally {
    loading.value = false
  }
}

function onKeydown(e) {
  if (e.key === 'Escape') emit('close')
}

onMounted(() => {
  load()
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

const competitionGroups = computed(() =>
  (data.value?.items || []).filter(isCompetitionGroup)
)
const extraGroups = computed(() =>
  (data.value?.items || []).filter((g) => !isCompetitionGroup)
)
const isPlayable = (g) =>
  props.myRating != null && judgeMatch([g], props.myRating) === 'playable'
</script>

<template>
  <Teleport to="body">
    <div class="mask" @click.self="emit('close')">
      <div class="modal">
        <template v-if="loading">
          <div class="state">加载中…</div>
        </template>
        <template v-else-if="error">
          <div class="state error">{{ error }}</div>
          <button @click="load">重试</button>
        </template>
        <template v-else-if="data">
          <header>
            <h3>{{ data.detail.title }}</h3>
            <button class="x" @click="emit('close')">✕</button>
          </header>
          <p class="meta">
            🗓 {{ data.detail.starttime || '-' }}（截止 {{ data.detail.deadline || '-' }}）
            🏟 {{ data.detail.arenaName || data.detail.location || '-' }}
          </p>
          <table v-if="competitionGroups.length">
            <thead>
              <tr>
                <th>组名</th><th>类型</th><th>积分范围</th>
                <th>名额</th><th>费用</th><th>限制说明</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="g in competitionGroups"
                :key="g.id || g.name"
                :class="{ playable: isPlayable(g) }"
              >
                <td>{{ isPlayable(g) ? '✅ ' : '' }}{{ g.name }}</td>
                <td>{{ g.matchType || '-' }}</td>
                <td>{{ g.point1 === 0 && g.point2 === 0 ? '不限' : `${g.point1}~${g.point2}` }}</td>
                <td>{{ g.currCount }}/{{ g.count }}</td>
                <td>¥{{ g.cost }}</td>
                <td class="cond">{{ g.condition || '-' }}</td>
              </tr>
            </tbody>
          </table>
          <p v-else class="state">无分组数据</p>
          <div v-if="extraGroups.length" class="extra">
            <strong>附加项：</strong>
            <span v-for="g in extraGroups" :key="g.id || g.name" class="chip">
              {{ g.name }} ¥{{ g.cost }}（{{ g.currCount }}/{{ g.count }}）
            </span>
          </div>
          <p v-if="data.detail.note" class="note">{{ data.detail.note }}</p>
        </template>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.mask { position: fixed; inset: 0; background: rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; z-index: 50; }
.modal { background: #fff; border-radius: 10px; padding: 16px 20px; width: min(760px, 92vw); max-height: 84vh; overflow-y: auto; }
header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
h3 { margin: 0; font-size: 16px; }
.x { border: none; background: none; font-size: 16px; }
.meta { color: #666; font-size: 13px; }
table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
th, td { border: 1px solid #eee; padding: 6px 8px; text-align: left; }
th { background: #fafafa; }
tr.playable td { background: #f0fdf4; }
.cond { color: #777; }
.extra { margin-top: 10px; font-size: 12.5px; }
.chip { background: #f5f5f5; border-radius: 10px; padding: 2px 8px; margin-right: 6px; }
.note { margin-top: 10px; white-space: pre-wrap; color: #555; font-size: 13px; background: #fafafa; padding: 8px; border-radius: 6px; }
.state { color: #999; padding: 20px 0; text-align: center; }
.error { color: #b91c1c; }
</style>
```

- [ ] **Step 2: index.vue 接线**

MatchList 的 `@select` 改为同时选中并开弹层（selectedId 本身驱动弹层）：

```html
<MatchDetailModal
  v-if="selectedId && !selectIsFromMap"
  :eventid="selectedId"
  :my-rating="filterState.rating.myRating"
  @close="selectedId = ''"
/>
```

简单起见不做 `selectIsFromMap` 区分：**卡片点击与地图标记点击都打开弹层**（地图标记点击已同时选中+联动，开弹层体验一致）。模板加：

```html
<MatchDetailModal
  v-if="selectedId"
  :eventid="selectedId"
  :my-rating="filterState.rating.myRating"
  @close="selectedId = ''"
/>
```

（Task 9 里标记点击只选中不开弹层的话保持现状也可——统一为都开，行为一致性最好。）

- [ ] **Step 3: 手动验证**

1. 点卡片 → 弹层出现，分组表格与小程序数据一致（对照 116260 fixture：6 组）
2. 输入我的积分 1650 后打开 → 可报组行有 ✅ 且浅绿底
3. 附加项（快餐/酒店）单独显示在"附加项"区，不在比赛组表格
4. ESC / 点遮罩 / 点 ✕ 均可关闭
5. 断网后打开新弹层 → 错误 + 重试按钮；恢复网络点重试成功
6. 同一场二次打开 → 秒开（detail 缓存）

- [ ] **Step 4: Commit**

```bash
git add app/
git commit -m "feat: 赛事详情弹层（分组积分表格/可报高亮）

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 13: 联动完善 + 打磨（标记↔卡片/空态/toast/响应式）

**Files:**
- Modify: `app/pages/index.vue`, `app/components/MatchList.vue`, `app/components/MatchCard.vue`, `app/assets/css/main.css`
- Test: 手动验证

**Interfaces:**
- Consumes: 既有全部组件
- Produces: 无新接口；行为完善——
  1. **卡片→地图**：`selectedId` 变化时 MapPanel `panToSelected`（Task 9 已实现，本任务验证）
  2. **地图→卡片**：`selectedId` 变化时列表 scrollIntoView 对应卡片（MatchCard 根元素加 `:id="'card-' + match.eventid"`，index watch selectedId → `document.getElementById(...)?.scrollIntoView({block:'nearest', behavior:'smooth'})`）
  3. **顶部错误条**：`error` 非空时显示在 topbar（替代/保留 left 区错误提示），加"重试"按钮（重新 `search(center)`）
  4. **空态/加载骨架**：loading 时列表显示 5 条灰色占位卡（纯 CSS）
  5. **响应式**：≤900px 时上下布局（Task 8 已有媒体查询，验证地图高度不塌）

- [ ] **Step 1: 实现上述 5 点**（代码量小，直接改）

MatchCard 根元素：`<div :id="'card-' + props.match.eventid" class="card" ...>`

index.vue script 追加：

```js
watch(selectedId, (id) => {
  if (!id) return
  nextTick(() => {
    document.getElementById(`card-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
})
```

topbar 错误条：

```html
<span v-if="error" class="error topbar-error">
  {{ error }} <button @click="center && search(center)">重试</button>
</span>
```

MatchList loading 骨架（`props.loading && !props.matches.length` 时渲染 5 个 `.skeleton` div）：

```css
.skeleton { height: 74px; border-radius: 8px; margin-bottom: 8px;
  background: linear-gradient(90deg,#f1f1f1 25%,#e9e9e9 37%,#f1f1f1 63%);
  background-size: 400% 100%; animation: shimmer 1.2s infinite; }
@keyframes shimmer { 0% { background-position: 100% 0; } 100% { background-position: 0 0; } }
```

- [ ] **Step 2: 手动验证**

1. 点地图标记 → 对应卡片滚动进入视野并高亮
2. 点卡片 → 地图 panTo 标记并放大（zoom 14）
3. 拔网/改 hosts 模拟上游故障 → topbar 错误条 + 重试按钮；恢复后点重试列表恢复
4. 首次查询期间显示骨架屏，无布局跳动
5. 窗口缩到 800px 宽 → 上下布局，地图仍可用

- [ ] **Step 3: Commit**

```bash
git add app/
git commit -m "feat: 双向联动/错误重试条/骨架屏/响应式打磨

Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 14: 终验（手动 E2E 清单 + 生产构建）

**Files:**
- Modify: 无新文件（发现问题则修复对应文件）
- Test: 全量手动 E2E + build

**Interfaces:**
- Consumes: 全部
- Produces: 通过以下全部验收；`npm run build` 成功

- [ ] **Step 1: 全量单测 + 构建**

```bash
npm run test    # 期望全绿
npm run build   # 期望无错误完成
```

- [ ] **Step 2: 手动 E2E 清单（逐条执行并记录结果）**

后台 `npm run dev`：

1. 打开 localhost:3000，控制台无错误
2. 点地图杭州位置 → ≤10s 出列表，城市"杭州市"，半径圈正确
3. 附近再点一次 → 列表快速刷新（缓存命中）
4. 滚动列表到底 → 第 4 页追加；继续滚到无更多 → "没有更多了"
5. 半径 5/10/30/50/不限 逐一切换 → 列表与地图标记同步增减
6. 搜索"西湖文化广场" → 定位并查询
7. 我的积分 1650 → "可报"标记出现；抽 2 场对照弹层组别验证判定正确（区间覆盖 + 名额未满）
8. 积分区间 1500~1700 → 过滤合理（标题 U1500~U1700 与已加载组别）
9. 时间范围/状态/关键词/四种排序逐一操作生效
10. 改 `.env` Key 为无效值重启 → 降级手动模式可用（验证后恢复）
11. 上游故障模拟（改 `server/utils/upstream.js` 的 KAIQIU_BASE 为不存在域名再改回，或断网）→ 错误条 + 旧列表保留 + 重试恢复
12. 标记↔卡片双向联动顺畅
13. 详情弹层：分组表格/可报高亮/附加项/ESC 关闭/缓存秒开
14. `npm run build` 产物 `npm run preview` 打开可用（生产模式冒烟）

- [ ] **Step 3: 修复发现的问题**（如有，逐项修复并补回归验证）

- [ ] **Step 4: 最终提交**

```bash
git add -A
git commit -m "chore: 终验通过（E2E 清单+生产构建）

Co-Authored-By: Claude Code <noreply@anthropic.com>"
git log --oneline
```

---

## 与 spec 的偏差记录

1. matches 缓存 key 含坐标 4 位小数（spec §5.1 已同步修正）——`juli` 距离随坐标变化，按 city+page 缓存会返回错误距离。
2. 积分判定排除 `match_type` 为空的附加项组（订餐/酒店）——spec §6.2 未显式说明，但这是"每场都被判可报"错误结论的根因（Review Focus #1）。
3. 积分区间筛选用"区间相交"语义（任一比赛组与 [min,max] 相交即命中），组别未加载时以标题 hint 兜底——spec §2 只说"指定积分区间"，此处补足实现定义。
