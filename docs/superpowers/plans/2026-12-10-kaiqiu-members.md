# 参赛名单与积分（enter/get_member_detail）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在赛事详情弹层中按比赛组展开参赛选手名单，直接看到每位选手的报名积分，无需再去开球网逐人查询。

**Architecture:** Nitro 代理层新增 `GET /api/kaiqiu/members`，服务端静默登录开球网并携带 `token`/`user_id` 请求头调用上游 `enter/get_member_detail`；token 进程内缓存、并发单飞、遇"未登录"失效重登一次。前端在 `MatchDetailModal.vue` 的分组表中为每个比赛组加"查看名单"按钮，行下方插入跨列展开表。

**Tech Stack:** Nuxt 4（Nitro server routes）+ Vue 3 `<script setup>` + vitest 3

**Spec:** `docs/superpowers/specs/2026-12-10-kaiqiu-members-design.md`

## Global Constraints

- 所有上游请求必须经 `server/utils/upstream.js` 的 `fetchKaiqiu`（统一浏览器 UA、500ms 串行限速、15s 超时）。
- 面向用户与日志的错误文案用中文；不写 `console.log`。
- 不可变更新：不原地修改对象/数组，一律展开新建。
- 不新增运行时依赖；测试只用已有 `vitest`。
- 单文件 < 800 行；函数聚焦、早返回。
- 提交信息遵循 `<type>: <描述>`（feat/fix/docs/test/chore）。
- 上游路径大小写敏感：`/enter/get_member_detail`、`/user/login`。
- 字段归一化用 camelCase；上游数字可能是字符串，`toNum` 容错。

## File Structure

| 文件 | 职责 |
|---|---|
| `server/utils/upstream.js`（改） | `fetchKaiqiu` 增加 `headers` 选项 |
| `server/utils/kaiqiuAuth.js`（新） | 静默登录、token 缓存/单飞/失效、认证头构造 |
| `server/utils/matchNormalizer.js`（改） | 新增 `normalizeMemberList` |
| `server/utils/kaiqiuMembers.js`（新） | `fetchMemberList`：带认证请求 + 未登录重试一次 |
| `server/api/kaiqiu/members.get.js`（新） | 路由：参数校验、SWR 缓存、响应封装 |
| `app/components/MatchDetailModal.vue`（改） | 分组行"查看名单"按钮 + 展开名单表 |
| `nuxt.config.js`（改） | runtimeConfig 根级（服务端）登录配置 |
| `.env.example`（改） | `KAIQIU_ACCOUNT` / `KAIQIU_PASSWORD` / `KAIQIU_OPEN_ID` |
| `tests/upstream.test.js`（改） | headers 合并测试 |
| `tests/kaiqiuAuth.test.js`（新） | provider 缓存/单飞/失效；loginKaiqiu 解析与错误 |
| `tests/normalizer.test.js`（改） | `normalizeMemberList` 测试 |
| `tests/members.test.js`（新） | `fetchMemberList` 认证头与重试 |
| `tests/fixtures/upstream-members-synthetic.json`（新） | 合成名单数据（**非真实抓包**） |

## Review Focus

1. **未配置账号**：`.env` 缺 `KAIQIU_ACCOUNT/KAIQIU_PASSWORD` 时，接口返回明确中文错误"未配置开球网账号…"，不是空名单、不是静默失败。
2. **密码错误**：上游 `code=0, msg="账户不正确"` 时，用户看到含"账户不正确"的可读错误，不是 `code=0`。
3. **名单字段缺失**：上游返回缺 `data.list`、字段为 `null`/`''`、`score` 为 `'0'` 时，页面显示空名单或 `-`，不崩溃。
4. **并发展开多个组**：同时点开多个组只触发一次登录（单飞）。
5. **上游超时/非 JSON**：路由 `{ ok:false, error }`，UI 显示错误与"重试"按钮。

---

### Task 1: `fetchKaiqiu` 支持自定义请求头

**Files:**
- Modify: `server/utils/upstream.js:43-57`
- Test: `tests/upstream.test.js`

**Interfaces:**
- Consumes: 现有 `fetchKaiqiu(path, opts, limiterFn)`
- Produces: `fetchKaiqiu(path, { method?, params?, form?, headers? }, limiterFn?)` —— `headers` 浅合并到默认头（默认头可被覆盖）

- [ ] **Step 1: 写失败测试**

在 `tests/upstream.test.js` 的 `describe('fetchKaiqiu')` 内追加：

```js
it('GET：合并自定义 headers，且默认头保留', async () => {
  fetch.mockResolvedValue(jsonResponse({ code: 1, data: {} }))
  await fetchKaiqiu('/enter/get_member_detail', {
    params: { id: 7034638, match_id: 116260 },
    headers: { token: 'tk', user_id: '42' }
  }, identity)
  const [, init] = fetch.mock.calls[0]
  expect(init.headers.token).toBe('tk')
  expect(init.headers.user_id).toBe('42')
  expect(init.headers['User-Agent']).toBe(UA)
  expect(init.headers.Referer).toBe('https://kaiqiuwang.cc/')
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run tests/upstream.test.js -t "合并自定义 headers"`
Expected: FAIL —— `init.headers.token` 为 `undefined`

- [ ] **Step 3: 实现**

在 `server/utils/upstream.js` 的 `init` 构造中把 headers 改为：

```js
headers: {
  'User-Agent': BROWSER_UA,
  Referer: 'https://kaiqiuwang.cc/',
  ...(opts.headers ?? {})
}
```

同步更新 JSDoc：`@param {{method?, params?, form?, headers?: Record<string,string>}} [opts]`

- [ ] **Step 4: 运行全部上游测试**

Run: `npx vitest run tests/upstream.test.js`
Expected: PASS（含原有 8 个）

- [ ] **Step 5: 提交**

```bash
git add server/utils/upstream.js tests/upstream.test.js
git commit -m "feat: fetchKaiqiu 支持自定义请求头"
```

---

### Task 2: 静默登录与 token 缓存

**Files:**
- Create: `server/utils/kaiqiuAuth.js`
- Modify: `nuxt.config.js`
- Modify: `.env.example`
- Test: `tests/kaiqiuAuth.test.js`

**Interfaces:**
- Consumes: `fetchKaiqiu`（Task 1），`UpstreamError` from `./upstream.js`
- Produces:
  - `createAuthProvider({ login, ttlMs = AUTH_TTL_MS, now = Date.now }) -> { getAuth: () => Promise<{token:string,userId:string}>, invalidate: () => void }`
  - `loginKaiqiu({ account, password, openId }, limiterFn?) -> Promise<{token:string,userId:string}>`
  - `buildAuthHeaders(auth) -> { token: string, user_id?: string }`（无 token 时 `{}`）
  - `MissingAuthConfigError`（`err.name === 'MissingAuthConfigError'`）

- [ ] **Step 1: 写失败测试** `tests/kaiqiuAuth.test.js`

```js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  createAuthProvider, loginKaiqiu, buildAuthHeaders, AUTH_TTL_MS
} from '../server/utils/kaiqiuAuth.js'
import { KAIQIU_BASE } from '../server/utils/upstream.js'

const identity = (fn) => fn()
const jsonResponse = (payload) => new Response(JSON.stringify(payload), {
  status: 200, headers: { 'content-type': 'application/json' }
})

beforeEach(() => { vi.stubGlobal('fetch', vi.fn()) })
afterEach(() => { vi.unstubAllGlobals() })

describe('createAuthProvider', () => {
  it('缓存有效期内复用 token，不重复登录', async () => {
    const login = vi.fn(async () => ({ token: 't1', userId: '1' }))
    const p = createAuthProvider({ login })
    expect((await p.getAuth()).token).toBe('t1')
    expect((await p.getAuth()).token).toBe('t1')
    expect(login).toHaveBeenCalledTimes(1)
  })

  it('并发调用只登录一次（单飞）', async () => {
    const login = vi.fn(async () => ({ token: 't1', userId: '1' }))
    const p = createAuthProvider({ login })
    const results = await Promise.all([p.getAuth(), p.getAuth(), p.getAuth()])
    expect(login).toHaveBeenCalledTimes(1)
    expect(results.map((r) => r.token)).toEqual(['t1', 't1', 't1'])
  })

  it('TTL 过期后重新登录', async () => {
    let t = 0
    const login = vi.fn(async () => ({ token: `t${login.mock.calls.length}`, userId: '1' }))
    const p = createAuthProvider({ login, ttlMs: 1000, now: () => t })
    await p.getAuth()
    t = 999
    await p.getAuth()
    expect(login).toHaveBeenCalledTimes(1)
    t = 1000
    expect((await p.getAuth()).token).toBe('t2')
    expect(login).toHaveBeenCalledTimes(2)
  })

  it('invalidate 后重新登录', async () => {
    const login = vi.fn(async () => ({ token: `t${login.mock.calls.length}`, userId: '1' }))
    const p = createAuthProvider({ login })
    await p.getAuth()
    p.invalidate()
    expect((await p.getAuth()).token).toBe('t2')
  })

  it('登录失败向上抛且不缓存，下次可重试成功', async () => {
    const login = vi.fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ token: 'ok', userId: '' })
    const p = createAuthProvider({ login })
    await expect(p.getAuth()).rejects.toThrow('boom')
    expect((await p.getAuth()).token).toBe('ok')
    expect(login).toHaveBeenCalledTimes(2)
  })
})

describe('loginKaiqiu', () => {
  it('POST /user/login（form-urlencoded）并解析 token/user_id', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 1, data: { userinfo: { token: 'tk', user_id: '42' } } }))
    const auth = await loginKaiqiu({ account: 'a', password: 'p', openId: 'o' }, identity)
    expect(auth).toEqual({ token: 'tk', userId: '42' })
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe(`${KAIQIU_BASE}/user/login`)
    expect(init.method).toBe('POST')
    expect(init.body).toBe('account=a&password=p&open_id=o')
  })

  it('openId 为空时省略该字段', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 1, data: { userinfo: { token: 'tk' } } }))
    await loginKaiqiu({ account: 'a', password: 'p', openId: '' }, identity)
    expect(fetch.mock.calls[0][1].body).toBe('account=a&password=p')
  })

  it('缺少账号或密码时抛出可读的配置错误', async () => {
    await expect(loginKaiqiu({ account: '', password: 'p' }, identity))
      .rejects.toThrow('未配置开球网账号')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('上游返回 code=0 时抛出含上游 msg 的错误', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 0, msg: '账户不正确', data: null }))
    await expect(loginKaiqiu({ account: 'a', password: 'bad', openId: '' }, identity))
      .rejects.toThrow('账户不正确')
  })

  it('登录成功但响应缺少 token 时抛错', async () => {
    fetch.mockResolvedValue(jsonResponse({ code: 1, data: { userinfo: {} } }))
    await expect(loginKaiqiu({ account: 'a', password: 'p' }, identity))
      .rejects.toThrow('token')
  })
})

describe('buildAuthHeaders', () => {
  it('有 userId 时带两枚头，无 userId 时只带 token', () => {
    expect(buildAuthHeaders({ token: 'tk', userId: '42' })).toEqual({ token: 'tk', user_id: '42' })
    expect(buildAuthHeaders({ token: 'tk', userId: '' })).toEqual({ token: 'tk' })
    expect(buildAuthHeaders(null)).toEqual({})
  })
  it('AUTH_TTL_MS 为 25 分钟', () => {
    expect(AUTH_TTL_MS).toBe(25 * 60 * 1000)
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run tests/kaiqiuAuth.test.js`
Expected: FAIL —— `Failed to resolve import "../server/utils/kaiqiuAuth.js"`

- [ ] **Step 3: 实现** `server/utils/kaiqiuAuth.js`

```js
// server/utils/kaiqiuAuth.js
import { fetchKaiqiu, UpstreamError } from './upstream.js'

export const AUTH_TTL_MS = 25 * 60 * 1000

export class MissingAuthConfigError extends UpstreamError {
  constructor(message = '未配置开球网账号：请在 .env 中填写 KAIQIU_ACCOUNT 与 KAIQIU_PASSWORD') {
    super(message)
    this.name = 'MissingAuthConfigError'
  }
}

/** 认证头：kaiqiu-pc 实测用 token + user_id 两枚请求头 */
export function buildAuthHeaders(auth) {
  if (!auth?.token) return {}
  return auth.userId ? { token: auth.token, user_id: auth.userId } : { token: auth.token }
}

/**
 * token 缓存：TTL + 并发单飞 + 失效重登。
 * @param {{login: () => Promise<{token:string,userId:string}>, ttlMs?: number, now?: () => number}} opts
 */
export function createAuthProvider({ login, ttlMs = AUTH_TTL_MS, now = Date.now }) {
  let cached = null
  let inflight = null
  let generation = 0

  function invalidate() {
    cached = null
    inflight = null
    generation += 1
  }

  async function getAuth() {
    if (cached && now() < cached.expiresAt) return cached
    if (inflight) return inflight
    const gen = generation
    const pending = (async () => {
      const auth = await login()
      if (gen === generation) cached = { token: auth.token, userId: auth.userId || '', expiresAt: now() + ttlMs }
      return auth
    })()
    inflight = pending
    try {
      return await pending
    } finally {
      if (gen === generation) inflight = null
    }
  }

  return { getAuth, invalidate }
}

/**
 * 静默登录：POST /user/login（form-urlencoded），读 data.userinfo.token。
 * @param {{account:string, password:string, openId?:string}} config
 * @param {(fn: () => Promise<any>) => Promise<any>} [limiterFn] 测试注入 identity
 */
export async function loginKaiqiu(config, limiterFn) {
  if (!config?.account || !config?.password) throw new MissingAuthConfigError()
  const form = { account: config.account, password: config.password }
  if (config.openId) form.open_id = config.openId
  const data = await fetchKaiqiu('/user/login', { method: 'POST', form }, limiterFn)
  const userinfo = data?.userinfo
  if (!userinfo?.token) throw new UpstreamError('开球网登录失败：响应中缺少 token')
  return {
    token: String(userinfo.token),
    userId: String(userinfo.user_id ?? userinfo.id ?? '')
  }
}
```

- [ ] **Step 4: 配置 runtimeConfig 与 .env 示例**

`nuxt.config.js` 的 `runtimeConfig` 根级（服务端专用，勿放 `public`）增加：

```js
runtimeConfig: {
  kqAccount: process.env.KAIQIU_ACCOUNT || '',
  kqPassword: process.env.KAIQIU_PASSWORD || '',
  kqOpenId: process.env.KAIQIU_OPEN_ID || '',
  public: {
    amapKey: process.env.AMAP_KEY || '',
    amapSecret: process.env.AMAP_SECRET || ''
  }
}
```

`.env.example` 追加：

```
KAIQIU_ACCOUNT=your_kaiqiu_account
KAIQIU_PASSWORD=your_kaiqiu_password
KAIQIU_OPEN_ID=
```

- [ ] **Step 5: 运行测试**

Run: `npx vitest run tests/kaiqiuAuth.test.js`
Expected: PASS（13 个）

- [ ] **Step 6: 提交**

```bash
git add server/utils/kaiqiuAuth.js nuxt.config.js .env.example tests/kaiqiuAuth.test.js
git commit -m "feat: 开球网静默登录与 token 缓存"
```

---

### Task 3: 名单字段归一化

**Files:**
- Modify: `server/utils/matchNormalizer.js`（追加导出函数）
- Create: `tests/fixtures/upstream-members-synthetic.json`
- Test: `tests/normalizer.test.js`

**Interfaces:**
- Consumes: 上游 `data` 对象（`{ list: [] }`）
- Produces: `normalizeMemberList(raw) -> Array<{enterId:string, number:string, uid:string, name:string, score:number|null, initialScore:number|null, sex:number, paid:boolean}>`

- [ ] **Step 1: 建合成 fixture** `tests/fixtures/upstream-members-synthetic.json`

> 注意：字段名取自 kaiqiu-pc 前端消费代码，**未经真实登录态抓包验证**；仅用于单测。

```json
{
  "_comment": "SYNTHETIC - 非真实抓包，字段取自已逆向的 kaiqiu-pc 消费代码",
  "code": 1,
  "msg": "",
  "data": {
    "list": [
      { "enter_id": "9001", "number": "1", "uid": "1001", "realname": "张三", "score": "1834", "setscore": "1", "sex": "1", "paid": "1" },
      { "enter_id": "9002", "number": "2", "uid": "1002", "username": "李四", "score": "0", "setscore": "0", "sex": "2", "paid": "0" },
      { "enter_id": "9003", "number": "3", "uid": "1003", "name": "王五", "score": "1750", "setscore": "1700", "sex": "0" }
    ]
  }
}
```

- [ ] **Step 2: 写失败测试**

`tests/normalizer.test.js` 追加（沿用现有 fixture 风格：顶部 import 增加 `normalizeMemberList`，并）：

```js
const membersFixture = JSON.parse(readFileSync(new URL('./fixtures/upstream-members-synthetic.json', import.meta.url), 'utf-8'))
```

测试体：

```js
describe('normalizeMemberList', () => {
  it('姓名三级兜底、积分语义化、paid 布尔化', () => {
    expect(normalizeMemberList(membersFixture.data)).toEqual([
      { enterId: '9001', number: '1', uid: '1001', name: '张三', score: 1834, initialScore: 1834, sex: 1, paid: true },
      { enterId: '9002', number: '2', uid: '1002', name: '李四', score: null, initialScore: null, sex: 2, paid: false },
      { enterId: '9003', number: '3', uid: '1003', name: '王五', score: 1750, initialScore: 1700, sex: 0, paid: false }
    ])
  })

  it('缺 list / 非数组时返回空数组', () => {
    expect(normalizeMemberList(null)).toEqual([])
    expect(normalizeMemberList({})).toEqual([])
    expect(normalizeMemberList({ list: 'oops' })).toEqual([])
  })

  it('字段全缺失时给出安全默认值', () => {
    expect(normalizeMemberList({ list: [{}] })).toEqual([
      { enterId: '', number: '', uid: '', name: '-', score: null, initialScore: null, sex: 0, paid: false }
    ])
  })

  it('realname 为空白时回退到 username', () => {
    const [m] = normalizeMemberList({ list: [{ realname: '   ', username: '赵六' }] })
    expect(m.name).toBe('赵六')
  })
})
```

- [ ] **Step 3: 运行确认失败**

Run: `npx vitest run tests/normalizer.test.js`
Expected: FAIL —— `normalizeMemberList is not a function`

- [ ] **Step 4: 实现**

`server/utils/matchNormalizer.js` 末尾追加：

```js
/** 仅保留 >0 的有限数字，0/空/非法 → null */
function toPositiveNum(v) {
  const n = toNum(v)
  return n !== null && n > 0 ? n : null
}

/** 姓名三级兜底：realname → name → username → '-' */
function pickMemberName(raw) {
  return str(raw.realname).trim() || str(raw.name).trim() || str(raw.username).trim() || '-'
}

/**
 * 上游参赛名单 → Member[]
 * @returns {Array<{enterId:string, number:string, uid:string, name:string, score:number|null, initialScore:number|null, sex:number, paid:boolean}>}
 */
export function normalizeMemberList(raw) {
  const list = Array.isArray(raw?.list) ? raw.list : []
  return list.map((m = {}) => {
    const score = toPositiveNum(m.score)
    const setscore = toNum(m.setscore)
    let initialScore = null
    if (setscore === 1) initialScore = score          // 1 = 沿用当前积分
    else if (setscore !== null && setscore > 0) initialScore = setscore
    return {
      enterId: str(m.enter_id),
      number: str(m.number).trim(),
      uid: str(m.uid).trim(),
      name: pickMemberName(m),
      score,
      initialScore,
      sex: toNum(m.sex) ?? 0,
      paid: String(m.paid ?? '').trim() === '1'
    }
  })
}
```

- [ ] **Step 5: 运行测试**

Run: `npx vitest run tests/normalizer.test.js`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add server/utils/matchNormalizer.js tests/normalizer.test.js tests/fixtures/upstream-members-synthetic.json
git commit -m "feat: 参赛名单字段归一化"
```

---

### Task 4: 名单请求（含未登录重试）与路由

**Files:**
- Create: `server/utils/kaiqiuMembers.js`
- Create: `server/api/kaiqiu/members.get.js`
- Test: `tests/members.test.js`

**Interfaces:**
- Consumes: `buildAuthHeaders`、`createAuthProvider`、`loginKaiqiu`（Task 2）、`normalizeMemberList`（Task 3）、`createCache`、`fetchKaiqiu`
- Produces:
  - `fetchMemberList({ id, matchId, provider, fetchFn? }) -> Promise<unknown>`（上游原始 data）
  - `isAuthError(error) -> boolean`
  - 路由 `GET /api/kaiqiu/members?id=<组ID>&eventid=<赛事ID>` → `{ ok:true, data:{ members: Member[] } }` 或 `{ ok:false, error:string }`
  - 路由错误响应格式与现有一致，前缀 `参赛名单获取失败：`

- [ ] **Step 1: 写失败测试** `tests/members.test.js`

```js
import { describe, it, expect, vi } from 'vitest'
import { fetchMemberList, isAuthError } from '../server/utils/kaiqiuMembers.js'
import { UpstreamError } from '../server/utils/upstream.js'

const makeProvider = (auth = { token: 'tk', userId: '42' }) => ({
  getAuth: vi.fn(async () => auth),
  invalidate: vi.fn()
})

describe('isAuthError', () => {
  it('识别未登录/无权限文案', () => {
    expect(isAuthError(new UpstreamError('上游业务错误：您还未登录，无此操作权限'))).toBe(true)
    expect(isAuthError(new UpstreamError('上游业务错误：账户不正确'))).toBe(false)
    expect(isAuthError(null)).toBe(false)
  })
})

describe('fetchMemberList', () => {
  it('携带 token/user_id 头请求上游名单接口', async () => {
    const provider = makeProvider()
    const fetchFn = vi.fn(async () => ({ list: [] }))
    await fetchMemberList({ id: '7034638', matchId: '116260', provider, fetchFn })
    expect(fetchFn).toHaveBeenCalledWith('/enter/get_member_detail', {
      params: { id: '7034638', match_id: '116260' },
      headers: { token: 'tk', user_id: '42' }
    })
  })

  it('userId 为空时只带 token 头', async () => {
    const provider = makeProvider({ token: 'tk', userId: '' })
    const fetchFn = vi.fn(async () => ({ list: [] }))
    await fetchMemberList({ id: '1', matchId: '2', provider, fetchFn })
    expect(fetchFn.mock.calls[0][1].headers).toEqual({ token: 'tk' })
  })

  it('未登录错误 → invalidate 并重试一次后成功', async () => {
    const provider = makeProvider()
    const fetchFn = vi.fn()
      .mockRejectedValueOnce(new UpstreamError('上游业务错误：您还未登录，无此操作权限'))
      .mockResolvedValueOnce({ list: [{ uid: '1' }] })
    const data = await fetchMemberList({ id: '1', matchId: '2', provider, fetchFn })
    expect(data).toEqual({ list: [{ uid: '1' }] })
    expect(provider.invalidate).toHaveBeenCalledTimes(1)
    expect(provider.getAuth).toHaveBeenCalledTimes(2)
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('非认证错误不重试，直接上抛', async () => {
    const provider = makeProvider()
    const fetchFn = vi.fn().mockRejectedValue(new UpstreamError('上游 HTTP 500'))
    await expect(fetchMemberList({ id: '1', matchId: '2', provider, fetchFn })).rejects.toThrow('上游 HTTP 500')
    expect(provider.invalidate).not.toHaveBeenCalled()
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('重试后仍失败则上抛第二次错误（不再循环）', async () => {
    const provider = makeProvider()
    const fetchFn = vi.fn()
      .mockRejectedValueOnce(new UpstreamError('您还未登录'))
      .mockRejectedValueOnce(new UpstreamError('您还未登录'))
    await expect(fetchMemberList({ id: '1', matchId: '2', provider, fetchFn })).rejects.toThrow('您还未登录')
    expect(fetchFn).toHaveBeenCalledTimes(2)
    expect(provider.invalidate).toHaveBeenCalledTimes(1)
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run tests/members.test.js`
Expected: FAIL —— 模块不存在

- [ ] **Step 3: 实现** `server/utils/kaiqiuMembers.js`

```js
// server/utils/kaiqiuMembers.js
import { fetchKaiqiu } from './upstream.js'
import { buildAuthHeaders } from './kaiqiuAuth.js'

const MEMBER_PATH = '/enter/get_member_detail'

export function isAuthError(error) {
  const msg = String(error?.message ?? '')
  return msg.includes('未登录') || msg.includes('无此操作权限')
}

/**
 * 拉取某比赛组参赛名单；遇"未登录"失效 token 并重试一次（不循环）。
 * @param {{id: string, matchId: string, provider: {getAuth: Function, invalidate: Function}, fetchFn?: Function}} opts
 */
export async function fetchMemberList({ id, matchId, provider, fetchFn = fetchKaiqiu }) {
  async function attempt() {
    const auth = await provider.getAuth()
    return fetchFn(MEMBER_PATH, {
      params: { id, match_id: matchId },
      headers: buildAuthHeaders(auth)
    })
  }
  try {
    return await attempt()
  } catch (error) {
    if (!isAuthError(error)) throw error
    provider.invalidate()
    return await attempt()
  }
}
```

> 注：测试注入的 `fetchFn` 是两参函数，生产默认 `fetchKaiqiu` 第三参用默认限速器。

- [ ] **Step 4: 实现路由** `server/api/kaiqiu/members.get.js`

```js
// server/api/kaiqiu/members.get.js
import { createCache } from '../../utils/cache.js'
import { createAuthProvider, loginKaiqiu } from '../../utils/kaiqiuAuth.js'
import { fetchMemberList } from '../../utils/kaiqiuMembers.js'
import { normalizeMemberList } from '../../utils/matchNormalizer.js'

const membersCache = createCache({ max: 300 })
let provider = null

function getProvider() {
  if (!provider) {
    const config = useRuntimeConfig()
    provider = createAuthProvider({
      login: () => loginKaiqiu({
        account: config.kqAccount,
        password: config.kqPassword,
        openId: config.kqOpenId
      })
    })
  }
  return provider
}

export default defineEventHandler(async (event) => {
  const q = getQuery(event)
  const id = String(q.id ?? '')
  const eventid = String(q.eventid ?? '')
  if (!/^\d+$/.test(id) || !/^\d+$/.test(eventid)) {
    throw createError({ status: 400, message: 'id/eventid 必须为数字' })
  }
  try {
    const data = await membersCache.swr(`members:${eventid}:${id}`, 5 * 60 * 1000, async () => {
      const raw = await fetchMemberList({ id, matchId: eventid, provider: getProvider() })
      return { members: normalizeMemberList(raw) }
    })
    return { ok: true, data }
  } catch (e) {
    return { ok: false, error: `参赛名单获取失败：${e.message}` }
  }
})
```

- [ ] **Step 5: 运行测试**

Run: `npx vitest run tests/members.test.js`
Expected: PASS（6 个）

- [ ] **Step 6: 提交**

```bash
git add server/utils/kaiqiuMembers.js "server/api/kaiqiu/members.get.js" tests/members.test.js
git commit -m "feat: 参赛名单接口 /api/kaiqiu/members"
```

---

### Task 5: 详情弹层展开名单表

**Files:**
- Modify: `app/components/MatchDetailModal.vue`

**Interfaces:**
- Consumes: `GET /api/kaiqiu/members`（Task 4），`props.eventid`，`competitionGroups`
- Produces: 无导出；纯 UI

- [ ] **Step 1: 增加脚本状态与动作**

在 `app/components/MatchDetailModal.vue` 的 `<script setup>` 中，`const detail = computed(...)` 之后插入：

```js
const openMemberIds = ref([])
const memberMap = ref({})

const memberState = (groupId) =>
  memberMap.value[String(groupId)] || { loading: false, error: '', rows: [] }
const isMembersOpen = (groupId) => openMemberIds.value.includes(String(groupId))
const sexLabel = (sex) => (sex === 1 ? '男' : sex === 2 ? '女' : '-')

async function ensureMembers(group) {
  const id = String(group.id)
  const current = memberMap.value[id]
  if (current?.loading || current?.rows?.length) return
  memberMap.value = { ...memberMap.value, [id]: { loading: true, error: '', rows: [] } }
  try {
    const res = await $fetch('/api/kaiqiu/members', { params: { id, eventid: props.eventid } })
    if (!res?.ok) throw new Error(res?.error || '获取失败')
    memberMap.value = {
      ...memberMap.value,
      [id]: { loading: false, error: '', rows: res.data?.members || [] }
    }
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
  await ensureMembers(group)
}
```

- [ ] **Step 2: 改分组表模板**

把现有 `<table v-if="competitionGroups.length">` 的 `<tbody>` 改为（表头增加 `<th>操作</th>`，共 7 列）：

```vue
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
        <button v-if="group.id" class="mini" @click="toggleMembers(group)">
          {{ isMembersOpen(group.id) ? '收起' : '查看名单' }}
        </button>
      </td>
    </tr>
    <tr v-if="group.id && isMembersOpen(group.id)" class="members-row">
      <td colspan="7">
        <div v-if="memberState(group.id).loading" class="state">名单加载中…</div>
        <div v-else-if="memberState(group.id).error" class="state error">
          {{ memberState(group.id).error }}
          <button class="mini" @click="ensureMembers(group)">重试</button>
        </div>
        <div v-else-if="!memberState(group.id).rows.length" class="state">暂无参赛名单</div>
        <template v-else>
          <table class="members">
            <thead>
              <tr><th>序号</th><th>姓名</th><th>积分</th><th>性别</th><th>缴费</th></tr>
            </thead>
            <tbody>
              <tr v-for="member in memberState(group.id).rows" :key="member.enterId || `${member.uid}-${member.number}`">
                <td>{{ member.number || '-' }}</td>
                <td>{{ member.name }}</td>
                <td>
                  <span v-if="member.score != null" class="score-now">{{ member.score }}</span>
                  <span v-if="member.initialScore != null && member.initialScore !== member.score" class="score-init">{{ member.initialScore }}</span>
                  <span v-if="member.score == null && member.initialScore == null">-</span>
                </td>
                <td>{{ sexLabel(member.sex) }}</td>
                <td>{{ member.paid ? '已交费' : '未交费' }}</td>
              </tr>
            </tbody>
          </table>
          <p class="member-legend">
            <span class="score-now">绿色</span>：报名时当前积分 ·
            <span class="score-init">橙色</span>：组织者预设初始积分
          </p>
        </template>
      </td>
    </tr>
  </template>
</tbody>
```

- [ ] **Step 3: 增加样式**

`<style scoped>` 中追加：

```css
tr.members-row > td { background: #fbfdff; }
table.members { margin: 4px 0 2px; }
.score-now { color: #15803d; font-weight: 600; margin-right: 6px; }
.score-init { color: #ea580c; font-weight: 600; }
.member-legend { margin: 2px 0 0; font-size: 12px; color: #777; }
```

- [ ] **Step 4: 构建与静态检查**

Run: `npm run build`
Expected: 构建成功，无 Vue 模板编译错误

- [ ] **Step 5: 提交**

```bash
git add app/components/MatchDetailModal.vue
git commit -m "feat: 详情弹层展开查看参赛名单与积分"
```

---

### Task 6: 全量验证与文档

**Files:**
- Modify: `docs/superpowers/specs/2026-12-10-kaiqiu-members-design.md`（状态改"已实现"）
- Test: 全量

- [ ] **Step 1: 跑全量测试**

Run: `npm test`
Expected: 全部 PASS（原 65 个 + 新增约 23 个），无失败

- [ ] **Step 2: 生产构建**

Run: `npm run build`
Expected: 成功

- [ ] **Step 3: 手工冒烟（用户执行或指导用户）**

1. 在本地 `.env` 填入真实 `KAIQIU_ACCOUNT` / `KAIQIU_PASSWORD`
2. `npm run dev`，地图选点 → 点开一场有报名的赛事 → 点某个比赛组"查看名单"
3. 期望：展开表显示 序号/姓名/积分/性别/缴费；绿色数字为报名时积分
4. 若报错，把错误原文反馈——重点核对字段名是否为 `data.list` 及各字段名（真实登录态未经实测）

- [ ] **Step 4: 更新设计文档状态并提交**

```bash
git add docs/superpowers/specs/2026-12-10-kaiqiu-members-design.md docs/superpowers/plans/2026-12-10-kaiqiu-members.md
git commit -m "docs: 参赛名单功能设计与实现计划"
```
