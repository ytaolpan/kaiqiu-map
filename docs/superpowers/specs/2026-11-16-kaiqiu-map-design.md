# 开球网周边赛事地图查询工具（kaiqiu-map）设计文档

- 日期：2026-11-16
- 状态：待用户审阅
- 运行环境：本地（localhost），单人使用

## 1. 背景与目标

开球网（kaiqiu.cc / kaiqiuwang.cc）是全国乒乓球积分赛平台，官方未提供公开 API。
本项目是一个**网页版周边赛事查询工具**：在高德地图上选一个点，查看周围正在报名/即将开赛的
积分赛，按时间、距离等排序，并按时间范围、积分范围、关键词筛选。

成功标准：

- 地图选点后 10 秒内看到周边赛事列表（首次含网络请求）
- 输入"我的积分"能一键筛出有可报组别的比赛
- 重复查询/刷新不重复请求上游接口（缓存命中）

## 2. 需求范围

### 功能列表

1. **地图选点**：高德地图点击/拖动设中心点；半径圈可视化，半径可选
   （5/10/30/50km 快捷 + 自定义）；地址 POI 搜索定位；手动输入经纬度（降级入口）
2. **赛事列表**：卡片列表展示中心点所在城市的赛事（默认拉 3 页 ≈72 场，滚动加载更多），
   每卡片含：开赛时间、距离、报名状态、标题、球馆、报名人数/名额、费用、积分摘要
3. **地图标记**：半径内每场赛事一个标记；标记 ↔ 卡片双向联动（点标记高亮/展开卡片，
   点卡片地图飞行定位）
4. **排序**：开赛时间 ↑↓、距离、报名截止时间
5. **筛选**：
   - 时间范围：未来 7 天 / 未来 30 天 / 自定义起止日期
   - 积分：双模式——(a) 输入"我的积分"，筛存在可报组别的比赛；(b) 指定积分区间（如 1500~1700）
   - 状态：报名中 / 已截止 / 全部（默认报名中+未开赛）
   - 关键词：标题/球馆名包含匹配（不区分大小写）
6. **赛事详情弹层**：全部分组表格——组名、积分范围（下限~上限）、名额余量、费用、年龄限制、状态描述

### 非目标（本期不做）

- 报名、登录等写操作（只读查询）
- 用户账号体系、收藏、历史记录
- 移动端专门适配（桌面优先，布局自适应但不精调）
- 部署上线（本地 `npm run dev` 自用；未来如需上线再评估）

## 3. 总体架构

```
浏览器（Nuxt 页面，Vue3）
   │  fetch /api/kaiqiu/*
   ▼
Nitro server routes（本地服务端）
   │  UA 注入 / form-urlencoded / 串行限速 / 内存 SWR 缓存
   ▼
开球网接口（kaiqiuwang.cc，非官方内部接口）
```

- 项目路径：`D:\z-mi\代码\kaiqiu-map\`
- 技术栈：Nuxt 4（Vue 3 + Nitro）+ `@amap/amap-jsapi-loader` + vitest
- **浏览器永不直连开球网**：CORS 与 WAF 均由服务端代理层处理
- 参考实现：`zeropo/kaiqiu-pc`（开源的开球网页版查询站，接口文档在其仓库 `api/` 目录）

```
kaiqiu-map/
├─ app/
│  ├─ pages/index.vue          # 单页入口
│  ├─ components/
│  │  ├─ MapPanel.vue          # 地图 + 标记 + 半径圈 + POI 搜索
│  │  ├─ FilterBar.vue         # 时间/积分/状态/关键词/排序控件
│  │  ├─ MatchCard.vue         # 赛事卡片
│  │  ├─ MatchList.vue         # 列表 + 滚动加载
│  │  └─ MatchDetailModal.vue  # 详情弹层（分组表格）
│  └─ composables/
│     ├─ useMapCenter.js       # 中心点/半径状态
│     └─ useMatches.js         # 列表获取 + 过滤管道 + 积分渐进加载
├─ server/
│  ├─ api/kaiqiu/city.get.js       # 代理 GetCurrentcity
│  ├─ api/kaiqiu/matches.get.js    # 代理 match/lists
│  ├─ api/kaiqiu/match/[id].get.js # 代理 enter/detail
│  └─ utils/
│     ├─ upstream.js           # 上游请求封装（UA/编码/队列/限速）
│     └─ cache.js              # 内存 SWR 缓存（key→{data,expires}）
├─ shared/
│  ├─ filter.js                # 过滤/排序/积分判定纯函数
│  └─ types.js                 # JSDoc 类型定义
├─ tests/                      # vitest 单测（filter/判定/聚合/fixture）
├─ .env                        # AMAP_KEY / AMAP_SECRET（gitignore）
└─ nuxt.config.js
```

## 4. 上游接口参考（已验证，2026-11-16 实测）

Base：`https://kaiqiuwang.cc/xcx/public/index.php/api`

| 接口 | 方法 | 参数 | 说明 |
|------|------|------|------|
| `/publicc/GetCurrentcity` | GET | `lat`,`lng` | 经纬度→城市名，返回 `{id,name}` |
| `/match/lists` | POST | `lat`,`lng`,`city`,`sort`,`page` | 赛事列表，每页约 24 场；`sort` 实测行为不明（排序放客户端做）；**`lat/lng` 必传**，缺省返回 0 条；`keyword` 参数服务端不认 |
| `/enter/detail` | GET | `id`(eventid),`lat`,`lng` | 详情；`data.items[]` 为分组数组 |

关键约定：

- POST 必须用 `application/x-www-form-urlencoded`，不是 JSON
- 上游路径**大小写敏感**（如 `publicc`、`GetCurrentcity`）
- **WAF 拦截非浏览器 UA**：`Python-urllib` 实测 403；服务端代理必须带浏览器 UA（请求头 `User-Agent: Mozilla/5.0 ...`）
- 响应为 UTF-8 JSON：`{code, msg, time, data}`，`code=1` 成功
- 列表字段（本项目使用的）：`eventid`,`title`,`province`,`city`,`starttime`,`deadline`,`membernum`,`viewnum`,`lng`,`lat`,`juli`(距离，单位 km),`status`,`arena_name`,`poster`
- 详情分组字段（`data.items[]`）：`name`,`point_1`(积分下限),`point_2`(积分上限),`condition`(现成限制描述),`count`(名额),`curr_count`(已报名),`cost`(费用),`age_1`,`age_2`,`sex`,`match_type`
- 积分语义：`point_1=0` 表示无下限；团体组 `point_2` 为**全队年度积分总和上限**（组名 U4600 → 实际上限常见 4620，即 +20 余量）；`0~0` 表示该组无积分限制（公开组/非比赛项如订餐）
- 城市列表含**推荐位跨城赛事**（如杭州列表混入南京赛事，`juli`≈255km），必须按距离过滤才能实现"周边"语义
- 坐标系：GCJ-02（微信小程序系），与高德一致，**直接透传不做转换**

## 5. 服务端设计

### 5.1 代理路由

| 路由 | 上游 | 缓存 TTL | 备注 |
|------|------|---------|------|
| `GET /api/kaiqiu/city?lat&lng` | GetCurrentcity | 24h（按 lat/lng 保留 2 位小数为 key） | 失败返回 `{city:null}`，前端降级 |
| `GET /api/kaiqiu/matches?lat&lng&city&page` | match/lists | 5min（key=坐标4位小数+city+page，因 `juli` 随坐标变化） | 参数校验：lat/lng 必填数字，page≥1 |
| `GET /api/kaiqiu/match/:id` | enter/detail | 30min（key=id） | 返回 `{detail, items}`，过滤掉与展示无关的大字段（如 `detail` 字段内 URL 编码长文） |

响应统一信封：`{ ok: true, data }` / `{ ok: false, error: "...", upstreamStatus }`。

### 5.2 上游请求封装（`server/utils/upstream.js`）

- 固定注入浏览器 UA 与 `Referer`
- **全局串行队列**：同一时间仅 1 个在途上游请求，间隔 ≥500ms
- 超时 15s；非 200 / 非 JSON / `code≠1` 统一抛可识别错误（路由层转信封）
- 响应体按 UTF-8 解码（`errors='replace'` 容错）

### 5.3 缓存（`server/utils/cache.js`）

- 进程内存 Map：`key → { data, expiresAt }`
- SWR 语义：过期后先返回旧值并后台刷新（单飞，避免击穿）
- 上限 500 条，LRU 淘汰；进程重启即失效（可接受）

## 6. 前端设计

### 6.1 布局

```
┌──────────────────────────────────────────────────┐
│ 顶栏：地址搜索 | 我的积分[____] | 半径[10km ▾]       │
├───────────────────────────────┬──────────────────┤
│                               │ 筛选栏            │
│   MapPanel（高德地图）          │ 时间/积分/状态/    │
│   中心点 + Circle + Markers    │ 关键词/排序        │
│                               ├──────────────────┤
│                               │ MatchList 卡片     │
└───────────────────────────────┴──────────────────┘
```

### 6.2 筛选默认值

时间范围=未来 30 天（含今天且未开赛）、状态=报名中、半径=10km、排序=开赛时间升序、
积分=不筛、关键词=空。

### 6.3 数据流

1. 地图点击 → 更新中心点 → `GET /api/kaiqiu/city`（防抖 800ms）→ `GET /api/kaiqiu/matches`
   默认并行拉 3 页（服务端队列天然串行），列表底部滚动到底加载下一页
2. 过滤管道（`shared/filter.js` 纯函数，依序执行）：
   关键词 → 状态 → 时间范围 → 半径（`juli` km）→ 积分模式 → 排序
3. **积分渐进加载**：列表渲染不等待积分数据；标题正则推断（`U(\d{4})`）先显示"标题含 U1650"，
   随后前端对可见卡片并发 ≤2 请求 `/api/kaiqiu/match/:id`，取回后填充真实积分范围与"可报"标记；
   服务端缓存命中时秒回
4. **可报判定**（`shared/filter.js`）：存在组别满足 `point_1 ≤ 我的积分 ≤ point_2`
   （`point_1=0` 视为无下限）且 `curr_count < count` → 可报；全组 `0~0` → 无积分限制组；
   无 `items` 数据 → "积分数据未加载"
5. 详情弹层：点卡片/标记 → 请求 `/api/kaiqiu/match/:id` → 分组表格

### 6.4 排序实现

默认开赛时间升序；用户可切 距离（`juli` 升序）、报名截止（`deadline` 升序）、开赛时间降序。
纯客户端排序，不请求上游。

## 7. 高德地图集成

- `@amap/amap-jsapi-loader` 加载 JS API 2.0
- **Key 管理**：`.env` 中 `AMAP_KEY`、`AMAP_SECRET`（安全密钥 jscode），经 `runtimeConfig.public` 注入客户端；`.env` 入 `.gitignore`，任何文档/代码不得出现明文
- 使用能力：`Map`（点击事件取经纬度）、`Circle`（半径圈）、`Marker`（赛事标记）、
  `AutoComplete`/`PlaceSearch`（地址搜索）
- 坐标系：GCJ-02 直传，无转换
- **降级**：JS API 加载失败或 Key 校验失败 → 地图区显示"手动输入经纬度 + 城市名"表单，查询链路不受影响

## 8. 错误处理

| 场景 | 处理 |
|------|------|
| 上游 403/超时/非 JSON | 代理层返回 `ok:false`；前端顶栏 toast"开球网接口异常，稍后重试"，保留上一次列表 |
| 城市反解失败 | 警告条提示，仍用 lat/lng 查询列表 |
| 列表为空 | 空态提示"周边无赛事，试试放大半径或移动中心点" |
| 详情请求失败 | 弹层显示错误与重试按钮 |
| 高德不可用 | §7 降级模式 |
| 上游接口改版（字段缺失） | 解析容错：字段缺失显示 "-"，不抛异常中断整页 |

## 9. 测试策略

- **单元（vitest）**：`shared/filter.js` 全分支（关键词/时间/半径/积分双模式/排序）、
  积分判定边界（point_1=0、0~0、名额满、团体总和上限）、代理层参数校验与信封
- **Fixture**：用真实接口录制的样例响应（杭州 1 页 + 1 个详情）做代理层解析测试，不打真实上游
- **手动 E2E 清单**：选点→列表→滚动加载→各筛选→排序→联动→详情弹层→Key 失效降级→断网重试
- 覆盖率目标：纯逻辑模块 ≥80%（代理层网络代码以 fixture+手动验证为主）

## 10. 里程碑

| 阶段 | 内容 | 验收 |
|------|------|------|
| M1 | Nuxt 骨架 + 三代理接口 + 纯列表页（无地图） | curl 三个接口通；列表页可按城市出数据 |
| M2 | 高德地图：选点/半径圈/POI 搜索/标记联动 | 点地图出周边列表 |
| M3 | 完整筛选排序 + 积分渐进加载 + 详情弹层 | "我的积分"筛选可用 |
| M4 | 降级/缓存调优/样式打磨 | 手动 E2E 清单全过 |

## 11. 风险与限制

- **非官方接口**：开球网内部接口无稳定性承诺，随时可能改版；本工具仅本地自用、低频查询
  （串行 + 500ms 间隔 + SWR 缓存），不给对方服务造成压力
- **积分"慢数据"**：详情需逐场请求，72 场全量补全约 1.5 分钟；采用按需（可见卡片优先）渐进加载缓解
- **列表接口按城市返回**：跨城周边（如紧邻城市边界）可能依赖推荐位才有数据，"周边"严格度受限于上游按城市聚合的策略
- **密钥安全**：`AMAP_KEY/SECRET` 仅存 `.env`（gitignore）；若泄露在高德控制台重置即可
