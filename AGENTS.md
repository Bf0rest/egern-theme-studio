---
description: Egern Theme（studio 配色器 / 一键配色）配色三条底线、人眼防撞脸验收口径与实验回退纪律
---

# Egern Theme 开发与配色纪律

本仓为 Egern 15 键主题规范（`skills/egern-theme-design/`）与离线工作台（`studio/`）。
配色阈值唯一事实源在 `studio/src/theme/policy.ts`（`PALETTE_POLICY`），策略说明见 `studio/docs/palette-policy.md`。

## 一、配色三条底线（动生成器/策略前必守）

1. **结构层表面边界**
   - **深色**：允许极暗 OLED、中暗有色底（页 `tone 10–18 / C 15–32`，卡 `≤ 18` 避开系统分割线 `#38383A ≈ tone 23`）与黑玻璃彩底；页底与卡片对 iOS 二级灰字（`rgba(235,235,245,0.60)`）对比度必须 **≥ 4.4:1**，页底与卡片底 HCT 明度差必须 **≥ 3.5**。
   - **浅色**：主力守住「浅灰/淡彩雾底（`tone 89–95 / C 0–16`）+ 纯白/暖白纸卡（`#FFFFFF` / `#FFFDFB`）」与「纯白页底 + 极浅冷灰卡」；禁止高彩荧光浅色背景（`vividGlass` 浅底收敛在 `tone 88–93 / C 14–24`），且卡片不着色（`background` 默认同步卡片，防切页闪白与暖黄老化感）；页底与卡片对 iOS 二级灰字（`rgba(60,60,67,0.60)`）对比度必须 **≥ 3.0:1**，页底与卡片底 HCT 明度差必须 **≥ 4.0**（防卡片融入页底）。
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
   - 分类色 vs 卡片（深 ≥ 4.5 / 浅 ≥ 3.8）、91% 叠 `tertiary` 轨（≥ 3.05）、Connections Tag（浅 ≥ 3.5 / 深 ≥ 3.0）。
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
   - 场景回归：`node scripts/color-audit/scenarios.mjs`（必须 `15/15`，含 `S11`–`S15`）
   - 离线审计：`node scripts/color-audit/run.mjs`（必须 `57/57` 全部达标，含 `P21`–`P26`；对比度与表面探针需覆盖多种子与非零 `variation`）
