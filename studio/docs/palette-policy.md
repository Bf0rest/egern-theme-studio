# 配色策略表（palette policy）

单一事实源：`studio/src/theme/policy.ts` 的 `PALETTE_POLICY`。`generator.ts` 只读不写。
每条数值都在 `studio/scripts/color-audit` 里有对应探针，改完必须跑审计 + 快照对比。

## 一、对比度门槛（WCAG 比值）

| 项 | 浅色 | 深色 | 依据 |
|---|---|---|---|
| `card` | 3.8 | 4.5 | 分类色 vs 卡片底，图表条是最大面积用法 |
| `tag` | 3.5 | 3.0 | 连接页 tag 是 13pt semibold 小字，实色落在同色 12%/20% 底上 |
| `iconDark` | — | 2.2 | Tools 页白图标是 56pt 方块里 ~30pt 实心字形（APCA Lc45 ≈ 2.2:1，已清掉 `generator.ts` 旧版 3.02 兜底锁死） |
| `barOnTertiary` | 3.05 | 3.05 | 分类色在轨道（tertiary）上的可见度 |
| `secondaryLabelMin` | 3.0 | 4.4 | iOS 固定二级灰字相对页底/卡片底的最低可读性 |
| `indigoPillTextMin` | 4.5 | 4.5 | Policies 选中节点药丸（`indigo` 35% 深 / 26% 浅叠卡片）上一级黑白字对比度 |

> 来源：2026-12 材质实测 + `color-logic.md` 的渲染口径（图表 90–92% 叠底、tag 12%/20%）。
> 与 App 自带默认对比：`Untitled` 白图标 Lc 1.90–3.64、tag Lc 41–62；我们取的是"能保住可读性"的中间档。

## 二、明度（tone）窗口

| 项 | 值 | 说明 |
|---|---|---|
| `legacySpan` | 深 55–61.5 / 浅 30–49.5 | mood 给的 targetTone 落在这里，映射进实际窗口时按比例 |
| `windowMaxSpan` | 深 17 / 浅 30 | 单张盘内阶梯的最大高度，再宽就不像"同层级类别色" |
| `subWindowWidth` | 深 6 / 浅 9 | 每轮在窗口里挑的子窗口；越窄，盘内阶梯越平但盘间差异越大 |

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
| `lightPage` | tone 89–95 / C 0–16 | 浅色主力灰/淡彩雾底 + 纯白/暖白卡片 |
| `vividGlassLight` | tone 88–93 / C 14–24 | 浅色玻璃底收敛区，告别旧版高彩荧光壁纸（保证二级字 ≥ 3.0:1） |
| `pageCardToneGapMin` | 深 3.5 / 浅 4.0 | 页底（`groupedBackground`）与卡片底（`secondaryGroupedBackground`）最小 HCT 明度差，防卡片融入背景 |

**为什么重要**：`background`（连接页全屏底）默认同步 `secondaryGroupedBackground`，卡片一偏色就是**全屏**泛色。实测 300 次 roll 中 `background === card` 占 100%，所以卡片围栏就是全屏围栏。

## 四、一键配色的变异幅度与防撞脸结构

| 项 | 值 | 说明 |
|---|---|---|
| `semanticChromaEnvelope` | 0.78–1.12 | roll 彩度包络系数 |
| `semanticZoneShift` | ±10° | 面板语义自然档非锚走廊平移上限 |
| `semanticAnchorKeys` | red / green | **已停用**：roll 阶段不再有语义锚，红绿不绑死槽位 |
| `fixedGroupRotation` | ±28° | curated 4 簇主题色组整体旋转，组内关系不变 |
| `panelChromaEnvelope` | 0.62–1.28 | 面板「换一批」用的更宽彩度包络（roll 侧仍用 0.78–1.12） |
| `dualMode.lightChromaFromDark` | 0.38 | **双模联动**：浅色结构面彩度 = 深色同键彩度 × 系数 |
| `dualMode.lightChromaCap` | 14 | 浅色淡彩雾底彩度天花板（卡片仍保持纯白/纸白） |
| `dualMode.softMistFactor` / `Cap` | 0.45 / 12 | 柔和雾纸档浅色页面彩度联动系数与封顶 |

- **非彩虹结构替代全圆 9 色均分**：roll 引擎以 `duoAccent`（双极撞色）、`focalPop`（6+3 焦点跳色）、`analogousArc`（95–135° 有限弧）、`multiCluster`（240° 非均匀多簇 + 留白区）、`triadic` / `splitComplementary` / `tetradic` / `warmCool`、`chromaticMono`（全色相自由单色阶）和 `curated`（4 簇世界观）替代旧版 14 个全圆彩虹池。
- **多轴冷却队列**：记录近 3 次 `visualFamily`、近 2 次 `surfaceMode` 与近 6 次 `seedHue`，对应离线审计探针 `P21_surfaceReadability` 与 `P22_humanEyeRollVariety`。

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
   pnpm audit:color                                  # 57 项指标 + 验收表
   node scripts/color-audit/scenarios.mjs           # 15 条场景回归
   node scripts/color-audit/snapshot.mjs --out after.json
   diff before.json after.json                       # 纯重构必须完全一致
   ```
5. 纯重构（只搬数值、不改行为）必须 `cmp` 逐字节一致才算通过。
