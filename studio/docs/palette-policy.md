# 配色策略表（palette policy）

单一事实源：`studio/src/theme/policy.ts` 的 `PALETTE_POLICY`。`generator.ts` 只读不写。
每条数值都在 `studio/scripts/color-audit` 里有对应探针，改完必须跑审计 + 快照对比。

## 一、对比度门槛（WCAG 比值）

| 项 | 浅色 | 深色 | 依据 |
|---|---|---|---|
| `card` | 3.0 | 4.5 | 浅色对齐原版 `Untitled`（3.0）释放 T48–60 清透区；深色守住 4.5 |
| `tag` | 2.65 | 3.0 | 连接页 tag 是 13pt semibold 小字，浅色对齐原版（2.32–2.75） |
| `iconDark` | — | 2.2 | Tools 页白图标是 56pt 方块里 ~30pt 实心字形（APCA Lc45 ≈ 2.2:1）；浅色靠 T62 封顶自然 ≥ 2.9:1 |
| `barOnTertiary` | 2.45 | 3.05 | 分类色在轨道（tertiary）上的可见度（浅色对齐原版 `Untitled` 2.17–2.59） |
| `secondaryLabelMin` | 页 2.6 / 卡 2.9 | 4.4 | iOS 固定二级灰字：浅色页底仅承载大/分组标题允许下探 T76，卡片守住 T85 |
| `indigoPillTextMin` | 4.5 | 4.5 | Policies 选中节点药丸（`indigo` 35% 深 / 26% 浅叠卡片）上一级黑白字对比度 |

> 来源：2026-12 材质实测 + `color-logic.md` 的渲染口径（图表 90–92% 叠底、tag 12%/20%）。
> 与 App 自带默认对比：`Untitled` 白图标 Lc 1.90–3.64、tag Lc 41–62；我们取的是"能保住可读性"的中间档。

## 二、明度（tone）窗口

| 项 | 值 | 说明 |
|---|---|---|
| `legacySpan` | 深 55–61.5 / 浅 36–58 | mood 给的 targetTone 落在这里，映射进实际窗口时按比例 |
| `windowMaxSpan` | 深 17 / 浅 14 | 单张盘内阶梯的最大高度，浅色收窄至 14 杜绝同盘明度碎裂 |
| `subWindowWidth` | 深 6 / 浅 7 | 每轮在窗口里挑的子窗口；越窄，盘内阶梯越平但盘间差异越大 |
| `lightMaxTone` | 62 | 浅色分类色明度上限，防止过浅丢失色相或白图标失比 |

**耦合关系**：`subWindowWidth` 与 `windowMaxSpan` 争同一段空间——盘内阶梯 + 盘间位移 ≤ 窗口高度。
深色窗口实测只有约 8.5 点（由 `tag.dark = 3.0` 卡住上界、`card.dark = 4.5` 卡住下界），所以这两项不能同时放大。

## 三、结构层边界（浅色纸面 + 深色中暗有色底）

| 项 | 值 | 说明 |
|---|---|---|
| `warmHueRange` | 20–148° | 最容易读成"屏幕老化"的暖黄/橄榄段 |
| `maxChromaWarm` / `maxChromaCool` | 0.15 / 0.25 | 浅色卡片 HCT 彩度上限 |
| `maxRgbSpread` | 4/255 | 生成后兜底：超过就直接中和（HCT chroma 在 tone≥96 时不可靠） |
| `warmHex` | `#FFFDFB` | 雾纸档的暖白，唯一允许卡片带温度的档 |
| `glassMaxRgbSpread` | 6/255 | 玻璃档保留一点染色 |
| `darkTintedPage` | tone 10–18 / C 15–32 | 深色中暗有色底安全区；卡片 `≤ 18`，避开 `#38383A`（tone ~23）分割线 |
| `darkTertiary` | 相对卡片 `-3.2~-4.5` T（保底 `T ≥ 5.2`） | 全深色轨道/策略组内格统一以卡片叠纯黑遮罩压暗，兼顾内凹质感与防黑洞 |
| `lightPage` | tone 83.2–94.4 / C 1.8–11.5 | 浅色莫兰迪石页/雾底（统一 `页 < 轨 < 卡` 且与卡片拉开 ≥ 5.5 明度差） |
| `lightTintedCanvas` | tone 76–86 / C 14–30 | 黑字界面中浅莫兰迪彩底（`T 75.6–84.2` 页底 + 夹层轨道 + `T 96.8–99.0`、HSL `L ≥ 98%` 柔纸卡） |
| `lightEditorialCard` | tone 96.0–99.2 / C 4–16 / HSL L ≥ 98% | 黑字界面明亮纸感浅卡：`editorialPaper`（`T 80.5–85.8` 纸底避让 `62°–128°` 黄褐段 + `T 96.7–99.1` 纸卡）与 `recessedTinted`（`T 83.2–87.8` 雾底 + `T 96.8–99.0` 柔白纸卡）；硬守 HSL `L ≥ 98%` 且 `T ≥ 95` 时严防暖黄老化 |
| `vividGlassLight` | tone 88–93 / C 14–24 | 浅色玻璃底收敛区，告别旧版高彩荧光壁纸 |
| `pageCardToneGapMin` | 深 3.5 / 浅 **5.5** | 页底（`groupedBackground`）与卡片底（`secondaryGroupedBackground`）最小 HCT 明度差，防卡片融入背景 |

**浅色结构层统一阶梯方向（`页底 < 轨道 < 卡片`）**：
- 全 6 类浅色 Roll 表面建筑与面板 5 档统一遵循 **`页底 < 轨道 < 卡片`**、**卡片明度硬守 HSL `L ≥ 98%`（HCT `T ≈ 96.0–99.2`，防发灰/发旧）** 且非原白档 **页卡明度差 `≥ 5.5`**：
  - `nativeWhite`（5/30，Roll 专属沿用 iOS 原生洁白骨架）：`#F2F2F7` 页底 → `#F6F6FA` 轨道 → `#FFFFFF` 卡片（差 `4.38`），将表现力完全交给 `accent` 与 9 分类色；
  - `crispPrint` / `highContrast`（3/30）：莫兰迪石页 `T 91.5–94.4 (C 1.8–6.2)` → 夹层轨道 → `#FFFFFF` 卡片（差 ≥ 5.6）；
  - `recessedTinted` / `standard`（6/30，莫兰迪雾纸阶）：莫兰迪雾底 `T 83.2–87.8 (C 4–11.5)` → 夹层轨道 → `T 96.8–99.0` 柔白纸卡（差 ≥ 6.0）；
  - `editorialPaper` / `softMist`（7/30）：水粉纸底 `T 80.5–85.8 (C 6.5–17，避让 62°–128° 黄褐段)` → 夹层轨道 → `T 96.7–99.1` 同色或邻近纸卡（差 ≥ 6.2）；
  - `tintedCanvas` / `deepTinted`（5/30）：中浅莫兰迪彩底 `T 75.6–84.2 (C 14–28)` → 夹层轨道 → `T 96.8–99.0` 浅染柔纸卡（差 ≥ 9.4）；
  - `frostedGlass` / `vividGlass`（4/30）：`T 88–92.2 (C 14–24)` 雾彩玻璃页 → 夹层玻璃轨 → `T 98.1–100` 透白卡（差 ≥ 6.0）。
- **莫兰迪 + 原彩混合 `accent` 与防三重叠灰**：浅色 `accent` 扩大避让浑浊黄褐区间（`55°–118°`），`gouacheEditorial` / 非彩底 `inkPaper` / `industrial` 使用 `C 28–46`（彩色纸面 `editorialPaper` 提至 `C 38–58 / T 39–46`），面板「柔和」档联动 `accent` 收敛至 `C 28–46`，`gouacheEditorial` 分类色彩度 `C 36–60`，9 分类色按原型并存（对应探针 `P21/P23.lightLadderViolations = 0`、`P21/P23.lightCardHslLMin ≥ 98`、`P27.lightCardToneMin ≥ 96.0`、`P27.lightCardToneSpread ≥ 3.0`、`P27.lightGreyOvercastCount = 0`）。

**深色结构层双阶梯方向与统一暗轨（`页底 vs 卡片` + `轨道 < 卡片`）**：
- **经典抬升式（`页底 < 卡片`，`轨道 < 卡片`）**：页底 `T 0–13.5` → 卡片 `页底 + 4~10`（封顶 `≤ 18` 避开系统分割线 `#38383A ≈ T23`），同色相彩度微降（`100% → 88%`）；适用于 `highContrast` / `standard` / `softMist` / `deepTinted` 及对应 Roll 原型。
- **黑玻璃 / 下沉式（`页底 > 卡片 > 轨道`）**：先定略亮且带彩度的深色页底（`vividGlass` `T 16–25`，`deepRecessed` `T 14–19`），再经 `solveGlassHex(pageHex, '#000000', targetTone)` 叠纯黑遮罩压暗卡片至 `T 9–13`（封顶 `≤ 18`）；适用于 `vividGlass` 与 `deepRecessed`。
- **全深色统一暗轨 / 策略组内格（`solveDarkTertiaryHex`）**：无论抬升式还是下沉式，`tertiaryGroupedBackground` 统一以卡片底色叠纯黑遮罩压暗 **`3.2–4.5` HCT Tone**（约合取色器 HSL `L` 降 3%–4%，卡片较亮时取偏高档、较暗时取偏低档）并硬保底 **`T ≥ 5.2`**（防策略组未选中内格塌成黑洞）。
- 两者共守：页卡明度差 `≥ 3.5`、卡片 `≤ T 18`、卡片与轨道差 `2.2–5.5`、轨道 `≥ T 5.2`、二级灰字 `≥ 4.4:1`。

**为什么重要**：`background`（连接页全屏底）默认同步 `secondaryGroupedBackground`，因此 `T ≥ 95` 时的暖黄老化围栏仍严格生效（`yellowAgingCardCount = 0`），同时在守住 HSL `L ≥ 98%` 亮度的前提下保留冷石、微蓝、淡薰衣草等清透纸感浅卡。卡片不再靠降低亮度或明显染色制造层次，表面差异主要由页底与轨道承担。

## 四、一键配色的变异幅度与防撞脸结构

| 项 | 值 | 说明 |
|---|---|---|
| `semanticChromaEnvelope` | 0.78–1.12 | roll 彩度包络系数 |
| `semanticZoneShift` | ±10° | 面板语义自然档非锚走廊平移上限 |
| `semanticAnchorKeys` | red / green | **已停用**：roll 阶段不再有语义锚，红绿不绑死槽位 |
| `fixedGroupRotation` | ±28° | curated 4 簇主题色组整体旋转，组内关系不变 |
| `fpsCandidateCount` / `fpsRecentWindow` / `fpsSatisficingDist` / `fpsLastRollMin` / `fpsHistorySize` | 8 / 6 / 17 / 16 / 32 | 短窗感知饱和最远点采样：8 个候选**先跑完最终可读性求解与去重**，再用成品指纹判“近 6 轮最小距离 ≥ 17 且与上轮 ≥ 16”；达标池均等随机抽选，未达标时按 32 轮全量最远点兜底 |
| `visualDistance` | `categories 0.55 / surfaces 0.30 / accent 0.15`；双模 `min(dark, light×1.15)×0.7 + 均值×0.3` | 一键配色筛选与 `P22` 审计共用的“像不像”函数；`P28` 用同一函数检查最终成品：非兜底轮次零违例（有候选达标却选了不达标成品 = 0） |
| `panelChromaEnvelope` | 0.62–1.28 | 面板「换一批」用的更宽彩度包络（roll 侧仍用 0.78–1.12） |

- **非彩虹结构替代全圆 9 色均分**：roll 引擎当前有 30 套原型，以 `duoAccent`（双极撞色）、`focalPop`（6+3 焦点跳色）、`analogousArc`（95–135° 有限弧）、`multiCluster`（240° 非均匀多簇 + 留白区）、`triadic` / `splitComplementary` / `tetradic` / `warmCool`、`chromaticMono`（全色相自由单色阶）及 `curated`（4 簇世界观）替代旧版 14 个全圆彩虹池。
- **P22 与 FPS 同一把尺**：`P22` 不再单独用一套 `0.65/0.35` 的分类色/表面权重，而是和一键配色资格判定共用 `themeToRollFingerprint` / `rollFingerprintModeDistance`（无序 9 色 Chamfer + 页/卡 + `accent`）。`P28_finalRollGate` 在重置随机池后连续抽 10×原型数轮，要求非兜底轮次的成品全部达标；兜底只计数、不伪装成通过。
- **黑字界面浅色独立架构（与深色彻底解耦）**：浅色 Roll 使用 6 类黑字表面建筑（`nativeWhite` / `crispPrint` / `tintedCanvas` / `editorialPaper` / `recessedTinted` / `frostedGlass`）、面板使用 5 类，配合 4 套浅色专属编排（`inkPaper` 纸墨留白、`daylightJewel` 清透原彩、`gouacheEditorial` 水粉莫兰迪、`risoDuoInk` 版画双墨），不再机械乘以深色彩度 `0.38` 或强压暗深色盘（对应探针 `P27_lightComposition` 与 `S16`）。

## 五、ΔE 去重护栏

| 项 | 面板 | roll（深 / 浅） |
|---|---|---|
| 相邻最小 ΔE | 13（单色 9） | 12 / 13（单色 7 / 8） |
| 全盘最小 ΔE | 9（单色 **6.5**） | 9 / 9（单色 **6.5** / 5） |

护栏只做**最小必要修正**：候选按扰动幅度升序试（明度 → 彩度 → 色相），拿第一个达标的组合就停，避免把阶梯和彩度包络抹平。

**单色系为什么是 6.5**：同色系盘 9 色同族，深色下明度窗口只有约 5 点（白图标 2.2 上限 + 卡片 4.5 下限），能分开它们的只有彩度。实测护栏门槛 5 时最紧的一对只差 5.0（肉眼不分），提到 6.5 后实测最小 6.3、盘内两两中位 20.0。

## 六、配色器的作用范围（默认值就是契约）

一套配色让人满意的地方是**结构层 + accent**，所以配色器默认只改 9 个分类色：

| 动作 | 结构层 | accent | 分类色 |
|---|---|---|---|
| 换一批 | 不动 | 不动（除非开「联动主色」） | 换 |
| 改配色算法 / 浓淡 | 不动 | 不动（除非开「联动主色」） | 换 |
| 改结构层 | 换（这是它的职责） | 不动（除非开「联动主色」） | 不动 |
| 改主色相 | 不动 | 不动（除非开联动） | 换色相族 |
| 微调明度 / 饱和度 | 不动 | 不动 | 仅基于当前 9 色基准做 HCT 相对微调（跳过已锁色，不触发上游重算） |

- `syncAccent` / `lockRedSemantic` / `lockGreenSemantic` 默认均为 **false**：归属用户显式手动开关，面板不会擅自改写用户手调的 `accent` 或在非语义算法里强塞红绿。
- 面板结构层（6 档：`keep` / `highContrast` / `standard` / `softMist` / `deepTinted` / `vividGlass`）与配色算法（12 档：补入 `duoAccent` / `focalPop` / `multiCluster`）已与 `roll-v2` 配方对齐，「换一批」通过 `pickDistinctPanelVariation`（8 候选 Chamfer Lab 最远点采样 + 近 10 轮历史记忆）配合子窗口明度偏移与 `panelChromaEnvelope` 避免连续撞脸。
- 换一批固定 `preserveSurfaces: true`，背景不会再"顺手被换"。
- 实现上由 `stripStructure()` 兜底：凡是不带「重推表面」意图的动作，产出都裁回 9 个分类色 + accent，只有「结构层」控件能写 `groupedBackground / background / secondaryGroupedBackground / tertiaryGroupedBackground / tabBarBackground`。
- 对应探针：`P16_panelScope.maxDeltaE = 0`、`P19`（分类色动作 0 非法键 / 结构层动作仍可写表面）。

**语义锚的相衬修正**（**只在面板语义档生效**；roll 已不产语义红绿，对应探针改为 `P20_panelSemantic`）：

| 规则 | 值 | 为什么 |
|---|---|---|
| 红彩度 | 收进「全盘彩度中位 ×[0.85, 1.05]」 | 红色曾比其它分类色高 30%，在延迟判级里抢注意力 |
| 红色相 | 收进 −10° ~ 12° | 与 accent 同相时会被和谐化拉到 17° 以上，读成橙色 |

只动 hue / chroma，**不动 tone**，所以对比度结论不受影响；色盲档不参与红修正（Okabe-Ito 的角是固定的），锚点复现时跳过。

> **accent 与分类色撞色是可接受的**（用户口径）：不做 accent 避让。曾经加过一版「accent 朝远离红/绿方向转」，代价是把 accent 从原本的主色相拧偏最多 28°，已撤除。

## 七、变更协议

1. 一次只动 policy 里的一项，改对应探针，独立 commit。
2. 动之前先查上表的**耦合关系**，有没有方向相反的项；有就先把取舍写清楚。
3. 反馈进来先归类：是"新规则"，还是"旧规则的值不对"？这几轮多数是后者。
4. 验证三件套：
   ```bash
   pnpm audit:color                                  # 80 项指标 + 验收表（默认覆盖全部 30 套原型）
   node scripts/color-audit/scenarios.mjs           # 17 条场景回归
   node scripts/color-audit/snapshot.mjs --out after.json
   diff before.json after.json                       # 纯重构必须完全一致
   ```
5. 纯重构（只搬数值、不改行为）必须 `cmp` 逐字节一致才算通过。
