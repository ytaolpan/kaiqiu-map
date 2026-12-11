# 参赛名单与积分（enter/get_member_detail）设计文档

- 日期：2026-12-10
- 状态：已实现（2026-12-10，待真实账号冒烟）
- 规模：小改动（1 个上游接口 + 1 个 server 路由 + 详情弹层一块 UI + 认证工具）

## 1. 意图与为什么

在 kaiqiu-map 的赛事详情弹层里，直接看到每个比赛组的**参赛选手名单及其积分**，
不必再去开球网逐个点进选手页查询当前积分。

## 2. 目标 / 非目标

**目标**

- 详情弹层中每个比赛组可展开选手名单：序号、姓名、积分、性别、缴费状态
- 每组一次加载后组件内缓存，重复展开不重复请求上游
- 服务端静默登录，自动携带 token；token 失效自动重登一次

**非目标（本期不做）**

- 名单按积分排序 / 筛选（后续可加）
- 附加项（订餐/酒店）的名单展示
- 赛后积分变化（另有接口 `match/getScoreChange2`，独立功能）
- 列表页卡片上的名单入口

## 3. 约束与上游事实（实测 + kaiqiu-pc 源码）

- 接口：`GET /enter/get_member_detail?id=<组ID>&match_id=<赛事ID>`
  （base `https://kaiqiuwang.cc/xcx/public/index.php/api`）
- **需登录**：未登录返回 `{"code":0,"msg":"您还未登录，无此操作权限"}`
- 登录：`POST /user/login`，form-urlencoded：`account`、`password`、`open_id`（可选）；
  成功返回 `data.userinfo.token` 与 `user_id`；错误账号返回 `{"code":0,"msg":"账户不正确"}`（无验证码门槛）
- 认证方式：后续请求携带请求头 `token` 与 `user_id`
- 名单字段（取自 kaiqiu-pc 前端消费代码，`data.list[]`）：
  `number`（序号）、`realname|name|username`（姓名）、`uid`、`score`（报名时刻当前积分）、
  `setscore`（组织者预设初始分，`1` 表示沿用当前分）、`sex`、`paid`（1=已交费）、`enter_id`
- **真实登录态下的响应结构未经本次验证**：normalizer 必须防御性容错，错误信息保留上游原文
- 上游 WAF：浏览器 UA；全局 500ms 串行限速（现有 `upstreamLimiter`）；路径大小写敏感

## 4. 方案（已选定：静默登录）

考虑过三种认证方式：

- **A. 静默登录（选定）**：`.env` 存账号密码，服务端自动登录并缓存 token，失效自动重登。
  一次配置永久生效，与现有 AMAP 密钥管理方式一致；代价是密码明文存本地 `.env`（本地自用可接受）。
- B. 手动粘贴 token：不存密码，但 token 过期后需从 DevTools 重新抓取，过期时长未知。
- C. 页面内输入 token：比手动改 `.env` 方便，但每次重启服务都要重输。

选 A：kaiqiu-pc 已验证该路径可用，且使用者无需任何日常操作。

## 5. 设计

### 5.1 认证工具 `server/utils/kaiqiuAuth.js`

- `createAuthProvider({ login, ttlMs = 25 * 60 * 1000 })`：模块级缓存 `{ token, userId }`；
  缓存有效期内直接复用；并发请求单飞（只登录一次）；`invalidate()` 清空缓存。
- `login()` 经 `fetchKaiqiu('/user/login', { method: 'POST', form: {...} })`，
  读取 `data.userinfo.token` / `userinfo.user_id`。
- 配置来自 runtimeConfig（server-only，不暴露客户端）：`kqAccount` / `kqPassword` / `kqOpenId`
  ← 环境变量 `KAIQIU_ACCOUNT` / `KAIQIU_PASSWORD` / `KAIQIU_OPEN_ID`。
- 未配置账号时，名单路由返回明确错误："未配置开球网账号，请在 .env 填写 KAIQIU_ACCOUNT/KAIQIU_PASSWORD"。

### 5.2 upstream 扩展 `server/utils/upstream.js`

- `fetchKaiqiu` 增加可选 `headers` 选项（浅合并进请求头），用于携带 `token` / `user_id`。

### 5.3 名单路由 `server/api/kaiqiu/members.get.js`

- `GET /api/kaiqiu/members?id=<组ID>&eventid=<赛事ID>`；两个参数均须匹配 `^\d+$`，否则 400。
- SWR 缓存 key `members:<eventid>:<itemid>`，TTL 5 分钟（沿用 `createCache`）。
- 请求失败且上游错误信息含"未登录" → `invalidate()` 后**重试一次**；仍失败返回 `{ ok: false, error }`。
- `normalizeMemberList(data)` 归一化：姓名取 `realname || name || username`，
  数字字段统一处理，`setscore` 语义化为 `initialScore`（`1` 时取 `score`，`0`/空 时为 `null`）。

### 5.4 UI `app/components/MatchDetailModal.vue`

```
组别与积分限制
┌────────┬──────┬──────────┬──────┬──────┬──────────┐
│ 组名    │ 类型 │ 积分范围  │ 名额  │ 费用  │ 操作      │
│ U1950  │ 单打 │ 1700~1950│16/18 │ ¥150 │ [查看名单] │
│ └── 名单（展开行，跨 6 列）────────────────────┐ │
│ │ 序号 姓名    积分      性别 缴费   │ │
│ │ 1    张三   1834      男   已交费  │ │
│ │ 2    李四   1750      女   未交费  │ │
│ │ 说明：绿色=报名时当前积分，橙色=组织者预设 │ │
└────────┴──────┴──────────┴──────┴──────┴──────────┘
```

- 每个比赛组行尾加"查看名单"按钮；点击后在该行下方插入跨列展开行。
- 每组独立 loading / error 状态；已加载数据存组件内 Map（`itemId → rows`），重复展开不重复请求。
- 积分展示：绿色 = `score`（报名时当前积分）；橙色 = `initialScore`（组织者预设，仅在存在且与前者不同时显示）。
- 附加项组（`matchType` 为空）不显示按钮。
- 图例说明一行，放在名单表格下方。

### 5.5 测试

- 新增 `tests/kaiqiuAuth.test.js`：token 复用、单飞（并发仅登录一次）、`invalidate` 后重登、
  登录失败向调用方上抛、未配置账号时报错。
- `tests/normalizer.test.js` 增补 `normalizeMemberList`：字段缺失、类型混杂（数字/字符串）、
  `setscore='1'`、`setscore='0'`、姓名三级兜底。
- 新增 fixture `tests/fixtures/upstream-members-synthetic.json`（合成数据，文件头注释标注未经真实登录态验证）。
- 现有 65 个测试保持全绿；`npm run build` 通过。

### 5.6 配置

- `.env.example` 增补 `KAIQIU_ACCOUNT` / `KAIQIU_PASSWORD` / `KAIQIU_OPEN_ID`（open_id 可留空）。
- 用户在本地 `.env` 填入真实账号密码（`.env` 已在 .gitignore 中）。

## 6. 风险与缓解

| 风险 | 缓解 |
|---|---|
| 真实登录后名单字段名与推断不同 | normalizer 防御性容错；错误信息保留上游原文，便于一次修正 |
| 账号异常登录触发风控 | 仅自动重试一次，不循环；失败给出可读错误 |
| token 有效期未知 | 固定 25 分钟主动刷新 + 遇"未登录"强制重登一次 |
| 上游名单较长（50+ 人） | 展开区内滚动，不撑破弹层 |
