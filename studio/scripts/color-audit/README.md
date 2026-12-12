# color-audit — 配色器「可 Roll 空间」审计

用于回答一个问题：**为什么「一键配色」roll 出来的方案，进「配色器」后能继续调整的空间很小？**
把答案量化成可复现、可回归的指标，而不是靠观感争论。

## 运行

```bash
# 在 studio 目录
pnpm audit:color                       # 等价 node scripts/color-audit/run.mjs
node scripts/color-audit/run.mjs --seed 42 --moods 30 --variations 200
node scripts/color-audit/run.mjs --report out/color-report.json
```

- 依赖项目 devDependencies 里的 esbuild（vite 带入），运行时把 `audit.ts` 现场打包成 ESM 再执行，不新增依赖、不影响 `pnpm build`。
- `scripts/` 不在 `tsconfig.json` 的 `include`（只有 `src`），所以不会污染 `tsc --noEmit`。
- 随机源在 `audit.ts` 顶部被替换成 LCG，**同一 `--seed` 结果完全一致**。
- 输出：stdout 打完整 JSON；同时写本目录 `report.json`，末尾在 stderr 打验收表。

## 探针口径

| 探针 | 含义 |
|---|---|
| P1 | 30 套原型回写成生成器配方后的元组数（策略/结构层/浓淡/语义锁） |
| P2 | roll 结果 vs 配色器首帧（variation=0）的逐键平均 ΔE76 —— 首帧保真度 |
| P3 | 不同原型进配色器后收敛成同一张脸的簇数（阈值 ΔE<6） |
| P4 | 语义法则下主色相转满 360° 的平均 ΔE —— 种子敏感度 |
| P5 | 每个法则「换一批」N 次的去重产出数（阈值 ΔE<7）与步长分布 |
| P6 | 9 个法则两两之间的平均 ΔE |
| P7 | 明度窗口（浅/深 tone 分布）、4.5:1 等 tone 线、白图标 3:1 越界率 |
| P8 | 语义法则下浓淡/彩度/明度三个旋钮的实际效力 |
| P9 | 「换一批」顺带造成的结构层漂移 |

## 基线（2026-12-13，seed 20261213，30 原型 × 200 次）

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

改 P0 的任意一条后重跑同一 seed，看 stderr 的验收表与 `report.json` 的 diff。
`acceptance` 字段已内置以下门槛：首帧 ΔE ≤ 8、面板簇数 ≥ 28、主色相敏感度 ≥ 15、
语义/色盲各 ≥ 8 张脸、+20 彩度 ≥ 8、白图标越界 0。

## 注意

- 白图标键列表（8 个，`yellow` 不在 ToolsPage）在本文件里是**手抄副本**，源码改动需同步。
- 审计只调用导出的 `generatePalette` / `rollFullThemeWithRecipe`，不改源码；`preserveSurfaces:false`、`syncAccent:true` 与 UI「换一批」一致。
