# 当前位置查询赛事 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用户主动定位后，以当前位置查询周边赛事。

**Architecture:** 高德地图加载定位插件并返回高德坐标；页面沿用现有中心点查询流程，定位成功时移动地图。保留原有选点方式并防止过期定位结果覆盖更新的选择。

**Tech Stack:** Nuxt 4、Vue 3、AMap JSAPI 2.0、Vitest。

**Spec:** `docs/superpowers/specs/2026-12-11-current-location-design.md`

## Global Constraints

- 仅点击按钮时请求位置；定位失败保留当前查询。
- 定位结果必须为高德坐标；不持续跟踪。
- 不提交或推送，除非用户明确要求。

## Review Focus

- 拒绝授权：显示提示，不改变已有查询中心。
- 超时或定位接口不可用：显示提示且可以重试。
- 定位返回无效坐标：不得发起查询。
- 定位期间用户选择其他中心：过期定位结果不能覆盖用户选择。
- 地图加载失败或组件卸载：既有手动查询保持可用，迟到结果不更新界面。

---

### Task 1: 定位并查询

**Files:**
- Modify: `app/components/MapPanel.vue`
- Modify: `app/pages/index.vue`
- Modify: `app/composables/useMatches.js`（如需在新中心选定时使旧请求失效）
- Modify: `README.md`
- Create: `tests/currentLocation.test.js`（必要时新增可测试的定位控制模块）

**Interfaces:**
- Consumes: 高德 `Geolocation.getCurrentPosition(callback)` 和现有 `update:center`、赛事 `search(center)`。
- Produces: 点击定位按钮后，在有效结果到达时以 `{ lat, lng }` 更新查询中心并移动地图。

- [x] **Step 1: 编写失败测试**：模拟定位插件，覆盖成功、拒绝、超时、无效坐标、地图不可用、请求期间用户手动选点以及卸载后回调；验证只有有效且最新的定位会触发中心更新，失败可重试。
- [x] **Step 2: 运行测试并确认失败**：`npm test -- tests/currentLocation.test.js`；预期因功能缺失失败。
- [x] **Step 3: 实现功能**：加载 `AMap.Geolocation`，显式启用坐标转换、有限超时并关闭插件自动平移；按钮显示进行中状态。以用户最新意图协调定位、地址搜索及地图选点，取消过期定位和旧防抖；新中心确定时使旧赛事请求失效，避免旧结果覆盖新中心。定位成功立即查询并移动地图；提供明确错误提示，保留手动回退。高德定位可能使用 IP 等来源，不能保证 GPS 精度；上游坐标体系沿用现有高德选点约定，真实结果需核实。
- [x] **Step 4: 验证**：运行 `npm test -- tests/currentLocation.test.js`、`npm test` 和 `npm run build`；全部成功后进行代码审查。
- [x] **Step 5: 更新 README**：说明主动定位、权限及失败后的手动操作，并说明定位坐标用于赛事查询。
