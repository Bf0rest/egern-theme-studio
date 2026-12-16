# color-audit — 配色器「可 Roll 空间」审计

用于回答一个问题：**为什么「一键配色」roll 出来的方案，进「配色器」后能继续调整的空间很小？**
把答案量化成可复现、可回归的指标，而不是靠观感争论。

## 运行

```bash
# 在 studio 目录
pnpm audit:color                       # 等价 node scripts/color-audit/run.mjs
node scripts/color-audit/run.mjs --seed 42 --moods 30 --variations 200
node scripts/color-audit/run.mjs --report out/color-report.json

# 分层针对性体检（改哪块检哪块）
pnpm check:moods                       # 配色原型元数据 + 双模红线 + Roll→Panel 首帧闭环（S17–S18）
node scripts/color-audit/scenarios.mjs --scope moods --mood oledDuo  # 单个配色原型体检
pnpm check:pool                        # 随机池全员可达性与子集隔离（S13 / S16 / S19）
pnpm check:panel                       # 配色面板注册表双向覆盖 + 面板场景回归（S1–S12 / S14–S15 / S20）
node scripts/color-audit/scenarios.mjs # 全量场景回归（20 条）
```

- 依赖项目 devDependencies 里的 esbuild（vite 带入），运行时把 `audit.ts` 现场打包成 ESM 再执行，不新增依赖、不影响 `pnpm build`。
- `scripts/` 不在 `tsconfig.json` 的 `include`（只有 `src`），所以不会污染 `tsc --noEmit`。
- 随机源在 `audit.ts` 顶部被替换成 LCG，**同一 `--seed` 结果完全一致**。
- 输出：stdout 打完整 JSON；同时写本目录 `report.json`，末尾在 stderr 打验收表。

## 探针口径

| 探针 | 含义 |
|---|---|
| P1 | 全部原型回写成生成器配方后的元组数（策略/结构层/浓淡/语义锁）与抽中的去重原型数；默认覆盖 30 套 |
| P2 | roll 结果 vs 配色器首帧（variation=0）的逐键平均 ΔE76 —— 首帧保真度 |
| P3 | 不同原型进配色器后收敛成同一张脸的簇数（阈值 ΔE<6） |
| P4 | 语义法则下主色相转满 360° 的平均 ΔE —— 种子敏感度 |
| P5 | 每个法则「换一批」N 次的去重产出数（阈值 ΔE<7）与步长分布 |
| P6 | 9 个法则两两之间的平均 ΔE |
| P7 | 明度窗口（浅/深 tone 分布）、4.5:1 等 tone 线、白图标 3:1 越界率 |
| P8 | 语义法则下浓淡/彩度/明度三个旋钮的实际效力 |
| P9 | 「换一批」顺带造成的结构层漂移 |
| P10 | 单色系（mono）盘内 9 色两两可辨度（中位 / 最差对） |
| P14 | 一键配色多轮抽取的全局多样性、浅色页底彩度与全屏底围栏 |
| P16–P19 | 面板作用域守卫（换一批不动表面、手改表面作废锚点、自由导入随 `accent`、`stripStructure` 裁剪） |
| P20 | 配色器语义档红绿相衬（红彩度比例与朱红色相区） |
| P21–P22 | roll 表面可读性（二级灰字、选中药丸、页卡明度差）与人眼短窗防撞脸口径 |
| P23–P24 | 面板 5 档结构层重推可读性、页卡明度差，以及非语义算法 ±15 明度偏移护栏 |
| P25–P26 | `roll-v2` 配方与质感对齐度（0 回退 `semantic`），以及面板「换一批」最远点采样连点差异 |
| P27 | 黑字界面（浅色）表面建筑覆盖度、明度均值/跨度统一性与去暗泥率（`T < 32`） |
| P28 | 一键配色成品闭环：重置随机池后连续抽 10×原型数轮，用与 FPS 相同的“无序 9 色 + 表面 + accent”距离校验成品；非兜底轮次零违例 |

## 历史基线（2026-12-13，旧版记录；当前结果以运行输出为准）

| 指标 | 实测 | 目标 | 状态 |
|---|---|---|---|
| 配方元组 / 策略塌缩 | 22 / 30；语义吸收 14、单色 6、分裂互补 4 | 1:1 保留 | ✗ |
| P2 首帧保真 ΔE | **18.1**（分裂互补 44.8、极坐标 33.8、三色 37.3） | ≤ 8 | ✗ |
| P3 进配色器后剩几张脸 | **21 / 30**；`filmKodachrome/dunhuangMineral/rosePine/vaporwaveDream/catppuccinPastel` 五套同脸 | ≥ 28 | ✗ |
| P4 主色相敏感度 | **7.9**（0.3–14.1） | ≥ 15 | ✗ |
| P5 语义「换一批」 | **1 张脸 / 200**，199 次步长 <ΔE6 | ≥ 8 | ✗ |
| P5 色盲「换一批」 | **1 张脸 / 200**，中位步长 1.7 | ≥ 8 | ✗ |
| P5 工业 / 单色 | 5 / 19 | — | — |
| P5 邻近/三色/分裂/极坐标/冷暖 | 117–150（主因 9 槽轮转 + 抖动） | — | — |
| P7 浅色 tone | p10 39.1 / p50 46.5 / p90 48.4（上限 49.5） | 用满可行窗口 | ✗ |
| P7 深色 tone | p10 55.8 / p50 59.6 / p90 64.3 / max 72.5 | ≤ 61.2（白图标） | ✗ |
| P7 白图标越界率 | **234/1440 = 16.3%**，最差 tone 72.5（≈2.1:1） | 0 | ✗ |
| P8 旋钮效力 | 浓淡 soft 20.8 / vivid 11.0；彩度 +20 = 7.0、+40 = 10.4；明度 ±15 ≤ 6.1 | 各轴 ≥ 8 | ✗ |
| P9 结构层漂移 | p50 ΔE 3.0 / p90 4.1 | 换一批不动结构层 | ✗ |

## 已知结论（根因定位）

1. `App.tsx` roll 后把 `variation` 写死为 0 → `generator.ts` 里 `familyTilt = 0`、全部噪声归零 → 语义分支的 9 色落在走廊正中，**任何原型都是同一组色相**（P3/P5 的直接成因）。
2. `moodToRecipeSnapshot` 把 13 种 roll 策略压成 7 种，丢掉 curatedHues / heroHues / 结构层 tone 阶梯 → 非语义原型回不来（P2）。
3. 语义分支的色相被 `band.min/max` 夹在 ±13°，tone 噪声又被 4.5 地板吃掉 → 只剩浓淡一个有效旋钮（P4/P8）。
4. WCAG 对比度只看亮度，所以围栏是**等 tone 线**：浅色 ≤49.5、深色 55–61.5，深色带宽仅 6.5 个 L\*（P7）。
5. ΔE 去重护栏把 `targetContrast + dt*0.14` 推过 `isMonoStep` 阈值（5.65），白图标上限从 61.5 放宽到 68，实测越界到 72.5 → 白图标对比掉到 ~2.1:1（P7 越界率）。

## 回归用法

改 `policy.ts` 或生成器任意一条后重跑同一 seed，看 stderr 的验收表与 `report.json` 的 diff。
当前 `acceptance` 共 **80 项**内置门槛（同时配合 `scenarios.mjs` 的 **20 条**场景与契约回归：`S1–S17` 行为回归 + `S18` 配色原型注册表与首帧闭环 + `S19` 随机池可达性与子集隔离 + `S20` 配色面板注册表双向覆盖与求解），涵盖对比度底线、表面页卡明度差（深 ≥ 3.5 / 浅总计 ≥ 4.2、非原白 ≥ 5.5）、深色统一暗轨阶梯与防黑洞保底（`darkTertiaryLadderViolations = 0`、`darkTertiaryToneMin ≥ 5.0`）、浅色卡片亮度底线（`lightCardHslLMin ≥ 98`）、`页 < 轨 < 卡`（`lightLadderViolations = 0`）、防整体发灰（`lightGreyOvercastCount = 0`）、浅色黑字界面构图与 6 类表面多样性（`P27`）、面板作用域、锚点失效与 `roll-v2` 人眼防撞脸口径，以及 `P28` 成品闭环与 `P1.distinctMoods` 全原型覆盖。

`--moods` 的默认值已改为 `ROLL_MOODS.length`（当前为全量原型数），P14/P21–P28 的长序列按 `10 × 原型数` 取样；`P22` 与 FPS 共用 `rollFingerprintModeDistance`，不再保留旧的 `0.65/0.35` 口径。

## 口径陷阱：簇数 ≠ 离散度

P5 / P10 / P14 最初都用"按 ΔE<阈值做并查集"数簇，结果是**传递闭包**：一串每步只差 6–8 的方案会被并成一个大簇，报出"复读 38%""9 色只辨出 4 个"这类与实测矛盾的数字。

实测对照（同一批数据）：

| 指标 | 簇数口径 | 两两口径 |
|---|---|---|
| 300 次 roll 的跨批相似度 | repeatRate 0.38 | 中位 ΔE 57.7 / <8 占 0.6% |
| 单色系盘内 9 色 | looksAt10 = 4 | 中位 ΔE 19.5 / <6 占 1.6% |
| 语义"换一批" | distinctLooks = 1 | 中位 ΔE 12.0 |

规则：**验收一律用不传递的两两口径**（median / worst / 低于阈值的占比），簇数只作参考输出。例外是 P3（数"进面板后还剩几张脸"），那里"链式相邻算一张脸"正是要表达的意思。

## 注意

- 白图标键列表（8 个，`yellow` 不在 ToolsPage）在本文件里是**手抄副本**，源码改动需同步。
- 审计只调用导出的 `generatePalette` / `pickDistinctPanelVariation` / `rollFullThemeWithRecipe` / `rollThemeForMood`（指定原型入口，供全原型回归）及共用距离函数，不改源码；UI「换一批」现固定使用 `preserveSurfaces: true`、`syncAccent: false`（由外层 `stripStructure` 兜底），审计脚本中各探针按测试契约显式传入对应开关。
