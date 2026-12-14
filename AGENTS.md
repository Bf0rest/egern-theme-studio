---
description: Egern Theme（studio 配色器 / 一键配色）配色三条底线、人眼防撞脸验收口径与实验回退纪律
---

# Egern Theme 开发与配色纪律

本仓为 Egern 15 键主题规范（`skills/egern-theme-design/`）与离线工作台（`studio/`）。
配色阈值唯一事实源在 `studio/src/theme/policy.ts`（`PALETTE_POLICY`），策略说明见 `studio/docs/palette-policy.md`。

## 一、配色三条底线（动生成器/策略前必守）

1. **结构层表面边界**
   - **深色**：支持两套同色相阶梯方向——抬升式（`页底 < 卡片 < 轨道`，页 `T 0–13.5` → 卡 `≤ 18` 避开系统分割线 `#38383A ≈ tone 23` → 轨 `T 14–23`）与黑玻璃/下沉式（`页底 > 卡片 > 轨道`，页 `T 14–25` 叠纯黑遮罩至卡 `T 9–13`、轨 `T 4–6`）；页底与卡片对 iOS 二级灰字（`rgba(235,235,245,0.60)`）对比度必须 **≥ 4.4:1**，页底与卡片底 HCT 明度差必须 **≥ 3.5**。
   - **浅色（黑字界面）**：打破“只能纯白卡+极淡灰底”限制，按 `#000000` 主字与 iOS 灰阶次字物理约束提供 **6 类黑字 Roll 表面建筑（与面板 5 档）** 并统一遵循 **`页底 < 轨道 < 卡片`**（`P21/P23.lightLadderViolations = 0`，消除纯白页配深卡造成的连接页切页反差），确保**卡片明亮不发灰（`T 92.4–100`）**、纸面与 `accent` 避让浑浊黄褐段（`62°–128°` / `55°–118°`）及避免三重叠灰（`P27.lightGreyOvercastCount = 0`）：沿用 iOS 原生洁白骨架的 `nativeWhite`（`#F2F2F7 → #F6F6FA → #FFFFFF`，由 `accent` 与分类色出彩），以及 5 类莫兰迪/彩底建筑（极净莫兰迪石页 `T 91.5–94.4`+纯白卡、莫兰迪雾底 `T 83.2–87.8`+柔白纸卡 `T 93.8–94.9`、水粉纸面 `T 80.5–85.8`+明亮纸卡 `T 92.4–94.6`、中浅莫兰迪彩底 `T 75.6–84.2 / C 14–28`+浅染柔纸卡 `T 93.6–94.9`、清霜玻璃 `vividGlass` `T 88–92.2 / C 14–24`+`T 98.2–99.3`）；`T ≥ 95` 时严禁暖黄/橄榄段（`20°–148°`）泛色（`background` 默认同步卡片防切页闪白与屏幕老化）；页底对 iOS 二级灰字对比度 **≥ 2.6:1**（卡片 **≥ 2.9:1**），页底与卡片底 HCT 明度差总计 **≥ 4.2**、非 `nativeWhite` 有色结构 **≥ 5.5**（明确拉开卡片与背景距离）。
2. **层级与作用域边界**
   - **一键配色（Roll）**：整套重推，不绑红绿语义与键名；`accent` 允许与分类色撞色，不强拧色相。
   - **配色器（Panel）**：
     - 默认结构层只读：换主色相/配色算法/浓淡/换一批只动 9 分类色，不动表面；切「结构层」只写结构键（`preserveCategories: true`），不动 9 分类色。
     - `syncAccent` / `lockRedSemantic` / `lockGreenSemantic` 归属用户手动开关，默认全 `false`；「换一批」与「结构层」仅在 `syncAccent` 开启时更新 `accent`。
     - 锚点失效全集：`surfacesHash`、`paletteStrategy`、`intensity`、`seedSource`、`seedHex`、`variation`、`lightnessShift`、`chromaShift` 任一变化即作废 `slotAnchors`；红绿语义锁优先于 `replayAnchors`。
     - UI 约定：文案用「配色算法」；保留 PC 舞台与面板底部两套撤销/重做按钮；算法按钮纯文字；滑块拖动实时预览（不进撤销栈）、松手提交一次（不设归零按钮）。
3. **可视性红线（不得暗中加严或放松）**
   - Tools 8 格白图标：深色 **≥ 2.2:1**（切勿在求解器里残存高于 `2.2` 的旧兜底钳制明度窗口）。
   - `indigo` 选中药丸（35% 深 / 26% 浅叠卡片）：一级黑白字 **≥ 4.5:1**。
   - 分类色 vs 卡片（深 ≥ 4.5 / 浅 ≥ 3.0，对齐原版 `Untitled` 释放 `T 48–60` 清透区）、91% 叠 `tertiary` 轨（深 ≥ 3.05 / 浅 ≥ 2.45）、Connections Tag（浅 ≥ 2.65 / 深 ≥ 3.0）；浅色分类色明度封顶 `T 62`、单盘明度跨度收窄至 `14`（防黑泥与明度碎裂）。
   - 盘内区分度：相邻 ΔE ≥ 12–13（单色 7–8），两两 ≥ 9（单色 6.5），不得因 `lightnessShift !== 0` 旁路去重或对比度兜底；调用 `formatCategoryHexForHierarchy` 传入窗口空间 `tone` 时务必显式传 `toneIsWindowSpace = true`。

## 二、防撞脸与生成器实现陷阱

- **禁止拿「逐键固定位 ΔE」当人眼多样性结论**：9 槽等距彩虹整体旋转后逐键 ΔE 很高，但人眼看到的是同一张脸。评估一键配色多样性必须看**无序 9 色 Chamfer + 表面 + `accent` 的人眼口径（`P22`）**及 30×60 连抽盲测“首次撞脸步数”。
- **避让浑浊黄绿段禁用单点硬折**：避开 `89°–112°` / `86°–122°` 时必须用区间平滑映射（`deflectHueBand`），禁止把整段色相拍到单个角度（会导致大量重复橄榄绿 `accent`）。
- **`DislikeAnalyzer` 暗推黄绿弹跳与 sRGB 量化复核**：暗推 `60°–165°` 需在主循环及修复循环检测 `actualTone > targetTone + 6` 并收敛彩度至 `≤ 15.5`（到达 `minTone` 若仍弹跳不得直接 `break`），且联合校验 `card`/`tertiary`/浅色 `tag`；表面生成边界（如深卡 `18`、`vividGlass` 浅底 `88–93 / C 14–24`）必须用 `Hct.fromInt` 复核 sRGB 量化后真实值并与 `secondaryLabelRatio` 协同收敛。
- **高频调用先做预计算/缓存**：`resolveToneWindow` 等热点函数不得在候选循环内重复跑整表 HCT 采样。

## 三、实验与验证纪律

1. **先立分支与硬门槛，不达标直接回退**：涉及配色引擎大改时从稳态提交切独立分支对照；实验前约定明确量化门槛，验证未达预期直接回退并复盘对策，**不靠放松审计阈值过关**。
2. **改完必跑三件套**（本机若 `pnpm` 不在默认 PATH，在 `studio/` 下直接用 `node` 执行）：
   - 类型与构建：`node ./node_modules/typescript/bin/tsc --noEmit && node ./node_modules/vite/bin/vite.js build`
   - 场景回归：`node scripts/color-audit/scenarios.mjs`（必须 `16/16`，含 `S11`–`S16`）
   - 离线审计：`node scripts/color-audit/run.mjs`（必须 `72/72` 全部达标，含 `P21`–`P27`、`lightLadderViolations = 0`、`lightTintedPageCardToneGapMin ≥ 5.5` 与 `lightGreyOvercastCount = 0`；对比度与表面探针需覆盖多种子与非零 `variation`）
