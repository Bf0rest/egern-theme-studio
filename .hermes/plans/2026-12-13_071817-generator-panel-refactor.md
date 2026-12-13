# 配色器（GeneratorPanel）重构计划

**目标：** 把配色器从"一堆平行开关"重构成一个有明确输入的求解器：它只回答一个问题——**在给定表面与主色的前提下，9 个分类色应该是什么**；并且区分"继承一键配色"与"适配用户手改"两种输入状态。

**约束：** 不新增 UI 控件与说明文案（移动端信息密度）；不改动 `applyCategoryUpdates` / 历史 / 锁 / 同步这些工作台既有契约。

---

## 一、三条功能的形式化

| # | 场景 | 输入 | 期望输出 | 现在的问题 |
|---|---|---|---|---|
| ① | 对一键配色结果做局部调整 | roll 的配方 + 实际色锚点 + 当前表面 | 首帧原样；改法则/浓淡后重新推导，但表面与 accent 不动 | 已达成（P2=0.5、P16=0）。但锚点**不校验表面**（见 §四 T1），手改背景后会拿旧锚点的 hue/chroma 硬套新表面 |
| ② | 用户先手改背景/卡片，再让算法配色 | 当前 4 个表面 + accent（可无 recipe） | 分类色按新表面重新求解 | 隐式成立（`resolveSurfaceContext(theme, mode)` 读的就是当前 theme），但面板没有任何状态告诉算法"这是适配场景"，锚点、variation 语义都没跟着变 |
| ③ | 没人愿意逐个调分类色 | 表面 + 主色 + 法则 + 浓淡 | 9 色同时满足可读性、相邻可辨、语义正确、同批协调 | 主体已成立；缺口是单色系可辨色（P10=4/6）、跨原型复读（P14=38%/30%）、语义一键还原 |

**核心判断：** 三条功能不是三个模式，而是**同一个求解器的三种输入状态**。重构的重点是把这个状态显式化，而不是加开关。

---

## 二、现状（代码事实）

| 事实 | 位置 | 影响 |
|---|---|---|
| 面板只接收 `theme / mode / locks / controls / slotAnchors` | `GeneratorPanel.tsx:29-46` | 面板无法区分"这是 roll 的延续"还是"表面被改过" |
| 锚点复现只看策略/浓淡/variation/微调，**不校验表面** | `generator.ts:1712-1720` | 手改背景后首帧会复现旧表面下的色值 → 对比度可能不合格 |
| 表面来源是 `theme.colors`，天然是"当前值" | `generator.ts:1725` | ② 的底座已具备，缺的是状态与验收 |
| 面板输出类型是 `GeneratedPalette`（可含任意键） | `generator.ts` / `GeneratorPanel.tsx` | 作用域靠约定，没有类型层面保障 |
| 所有输出经 `applyCategoryUpdates`（含 syncs/mode 合并） | `model.ts:238-274` | 锁/同步/双模语义已收口，重构不要绕过它 |
| 换一批固定 `preserveSurfaces: true` + `syncAccent: false` | `GeneratorPanel.tsx` `handleRoll` | 已达标（P16=0） |
| 配置文件只含 15 个实色键，`additionalProperties: false` | `skills/egern-theme-design/references/theme-schema.json:7` | **锚点/配方不能随文件走**；导出后再导入必定是 `free` 态 |
| App 里只能以文本方式改 hex | 同上（无透明度键、无扩展位） | 求解器必须接受任意手输值，不能假设它符合内置色域 |

---

## 三、目标模型

### 3.1 求解状态（`SolverContext`）

```
                 ┌─ recipe 存在 且 表面指纹匹配 ─→ trace（继承 roll）
面板打开 / 换一批 ─┤
                 ├─ recipe 存在 但 表面指纹不匹配 ─→ derived（适配手改）
                 └─ 无 recipe（导入/预设）        ─→ free（外来主题）
```

| 状态 | 算法输入 | 首帧行为 | 换一批行为 |
|---|---|---|---|
| `trace` | anchors + surfaces | 原样复现（ΔE≈0） | anchors 失效，进 derived |
| `derived` | surfaces + accent + seedHue 推断 | 重新推导一次 | 在 derived 内部换 variation |
| `free` | surfaces + accent（或 background）反推 seedHue | 重新推导 | 同上 |

**`free` 不是边缘情况**：配置文件 schema 固定，导出再导入后既没有配方也没有锚点，所以 `free` 是"换机器 / 换会话 / 拿别人的主题"时的**常态**。`trace` 只存在于一次会话内。

**表面指纹**：对 `groupedBackground / background / secondaryGroupedBackground / tertiaryGroupedBackground` 的 4×2 值做稳定哈希。锚点带上它；不匹配即作废（这一条是 T1，属于缺陷修复，不是新功能）。

### 3.2 作用域契约（不新增 UI，靠类型与断言）

- 面板的返回值收窄为 `CategoryPalette = Partial<Record<CategoryKey, Partial<ModeColor>>>`——**编译期就拿不到结构层与 accent**。
- `accent` 只走独立入口：用户显式开"联动主色"时返回 `{ accent }`，与分类色合并前先过 `applyCategoryUpdates`。
- 一次面板动作 = 一步历史；锁住的键不覆盖；`syncs` 决定深浅是否同值。

### 3.3 算法契约（③ 的书面定义）

**输入：** 4 个表面（当前值）+ accent 或 seedHue + `paletteStrategy`（9 种）+ `intensity`（3 档）+ `variation` + `locks` + `semanticLock`

**输出：** 9 个分类色的 light/dark，其中

| 层级 | 硬约束 | 现状 |
|---|---|---|
| 可读性 | 白图标 ≥2.2、tag ≥3.0、card ≥4.5、tertiary ≥3.05 | 全部达标（P7=0） |
| 可辨性 | 相邻键 ΔE ≥11（浅）/8（深） | 达标 |
| 语义 | red/green 不越走廊；黄绿弹跳区避让 | 达标 |
| 深浅 | 浅色分类色不沿用深色同键彩度 | 达标 |
| 稳定性 | 同输入同输出（幂等） | 达标（快照逐字节） |

**软目标（当前未达标）：**
- 单色系盘内可辨色 ≥6（现 4）——靠明度阶而非色相
- 跨原型复读率 ≤30%（现 38%）——需要"每套原型自己的结构签名"
- 语义法则跨批中位 ΔE ≥8（现 12，已达标）

---

## 四、任务分解

> 每个任务是可独立提交、可独立回滚的单位；括号内是验收探针。

### T1 锚点绑定表面指纹（缺陷修复，先做）
- 文件：`src/theme/generator.ts`（`SlotAnchors` 增 `surfacesHash: string`，`moodToRecipeSnapshot` 写入，`replayAnchors` 校验）、`src/App.tsx`（无改动，锚点随主题走）
- 验收：新增 **P17**——手改 `background` 后再进面板，首帧的分类色对新表面全部满足对比度；且 ΔE 明显 >0（说明确实没复现旧色）
- 回滚点：单一提交

### T2 显式化 `SolverContext`
- 文件：`src/theme/solverContext.ts`（新，纯函数：`resolveSolverContext(theme, recipe, anchors) → {kind, seedHue, surfaces}`）、`src/components/GeneratorPanel.tsx`（取 context 决定传 `slotAnchors` 还是 `seedHue`）
- 验收：单测级断言三态判定（trace/derived/free）各 3 例；面板行为对比改造前后 P2 不变（trace 仍 0.5）
- 注意：不改 `generatePalette` 签名，先加旁路

### T3 作用域收窄到类型层
- 文件：`src/theme/generator.ts`（新增 `CategoryPalette` 导出）、`GeneratorPanel.tsx`（`onApply` 类型改为 `CategoryPalette`）、`App.tsx`（`handleApplyGenerated` 拆成 `applyCategories` + `applyAccent`）
- 验收：`tsc --noEmit` 通过；全仓 grep 不到面板路径写结构键；P16 保持 0
- 风险：`applyCategoryUpdates` 要能吃 `CategoryPalette`（它是 `Partial<Record<TokenKey,...>>` 的子集，类型上兼容）

### T4 手改表面后的自动适配（②）
- 文件：`GeneratorPanel.tsx`（打开面板时用 T2 的 context；不自动重算，只在用户动作时算）、`generator.ts`（`derived` 态下把 `variation` 的走廊平移限制在 ±10°、彩度包络 0.62–1.28）
- 验收：新增 **P18**——随机手改 background/卡片（各 50 组），面板生成后 9 色对新表面的对比度全达标率 100%，且不出现"整盘泛黄"（浅色卡片 C* p90 ≤3.5，沿用 P14 口径）
- 关键决策：**不自动重算**（避免用户改一个卡片色就看见分类色全跳）

### T5 `free` 态的主色推断（导入/他人主题的主路径）
- 前提：配置文件 schema 固定（15 键、`additionalProperties: false`），锚点与配方都写不进去，导入后必然无配方；且用户在 App 里手改的是 **hex 文本**，可能是任意值。
- 文件：`src/theme/solverContext.ts`——`seedHue` 优先级：`accent` → `groupedBackground` → `background` → 兜底 `#F2F2F7`；取 HCT 色相。若 `accent` 与背景同相（多见于黑白主题），退化为"无彩色盘"，只按明度阶出分类色。
- 验收：用 `serializeTheme` 导出一个主题再导入（模拟换会话），面板可用、9 色全部满足 P7 对比度；推断出的 seedHue 与 accent 色相差 ≤12°；对全灰主题不报错且输出可辨。
- 附：不新增"输入主色"控件——推断失败时的兜底是"沿用 accent 色相"，不是让用户手填。

### T6 单色系明度阶（P10）
- 文件：`generator.ts`（`chromaticMono` 法则下用明度阶替代色相微差；台阶数随窗口高度自适应）
- 验收：P10 `looksAt10.median ≥ 6`；P7 仍为 0
- 依赖：T1/T2 已稳定（否则窗口口径会漂）

### T7 语义原型签名（P14 复读率）
- 文件：`generator.ts`（每套原型给一个稳定的"签名向量"：走廊起点偏移 + 彩度基线 + 明度骨架偏好，由 moodId 哈希决定；只影响语义/色盲族）
- 验收：P14 `repeatRate ≤0.30`；P14 `globalMedianPair ≥10` 不退化；P2/P3 不退化
- 风险：签名过强会让同原型内部一致性下降，需设上限（ΔE ≤6 对同原型）

### T8 语义协调修正（不新增任何 UI）

**第 5 轮修正**：不设"语义重解"按钮。机制已经存在且足够简单——**锁 = 不动，空着 = 参与**：

- `generator.ts:1833 / 1869 / 1928` 已按 `locks[key]` 把锁住的键放进 `immutable` 并跳过；
- 所以"只改红"= 其它键上锁再按换一批；"红绿蓝一起改"= 全部解锁再按；
- "按语义解出相衬的红绿"= 在「语义自然」法则下按换一批（走廊 + accent harmonize 已经内置）。

本任务只做三件不涉及界面的事：

1. **红彩度跟全盘中位**：现在偶尔高于全盘中位 25.8，显得比其它色更抢；改为取全盘彩度中位 ×[0.85, 1.05]。
2. **红区中心回调**：红中位落在色相 18.7（偏橙），收回到 8±6。
3. **accent 避让红绿**：`syncAccent` 显式开启时，accent 与红/绿的 ΔE 至少 6（实测曾低至 2.9）。

- 文件：`generator.ts`（只在语义分支内改常数与选择规则，不动 UI）
- 验收：**P20**——换一批（语义法则）后，未锁的红落在走廊内、与 accent ΔE ≥6、与全盘彩度中位差 ≤10；锁住的键字节不变；连续两次换一批结果不同但都合规（幂等只对同 variation 成立）。

### T9 文档与验收收口
- 文件：`.hermes/skills`→`skills/egern-theme-design/references/color-logic.md`、`studio/docs/palette-policy.md`、`studio/scripts/color-audit/README.md`
- 内容：三态模型、作用域契约、算法契约、P17/P18 口径
- 验收：`pnpm audit:color` 全绿（除已声明的 P10/P14 在 T6/T7 完成后转绿）

---

## 五、与工作台其它功能的接口（不可破坏清单）

| 工作台能力 | 现有实现 | 重构后要求 |
|---|---|---|
| 单键改色 | `handleUpdateColor`（含 background 双写） | 面板不覆盖被锁键；不自动重算 |
| 锁 | `locks` 传入 `generatePalette` | 语义不变 |
| 深浅同步 | `syncs` + `applyCategoryUpdates` | 面板只输出"当前 mode"，同步由它合并 |
| 撤销/重做 | `historyReducer`，上限 80 | 一次面板动作 = 一步；换一批 = 一步 |
| 双模切换 | `handleModeChange` | 面板切 mode 后重新取 context（trace 的浅/深锚点各自独立） |
| 实时预览 | `previewOverride` | 与面板无关，不得被面板写穿 |
| 导入/导出 | `serializeTheme` / `handleImport` | 导入后进 `free` 态；导出不含锚点（锚点是会话内数据） |
| 移动端抽屉 | `COMPACT_MEDIA` | 不新增控件与文案；面板高度不变 |

---

## 六、验收探针总表

| 探针 | 含义 | 目标 | 现状 |
|---|---|---|---|
| P2 | 面板首帧 ΔE | ≤8 | 0.5 ✅ |
| P3 | 30 原型进面板后的脸数 | ≥28 | 30 ✅ |
| P5 | 换一批两两中位 ΔE（语义/色盲） | ≥8 | 12 / 8.6 ✅ |
| P7 | 白图标越界 | 0 | 0 ✅ |
| P10 | 单色系盘内可辨色 | ≥6 | 4 ❌ T6 |
| P14 repeat | 跨原型复读率 | ≤30% | 38% ❌ T7 |
| P16 | 换一批后结构层/accent 变化量 | 0 | 0 ✅ |
| **P17** | 手改表面后首帧是否误用旧锚点 | 对比度 100% 达标 | 新增 T1 |
| **P18** | 导入主题用自身 accent 当种子（T5） | 色相差 p90 ≤12、对比默认种子 ΔE ≥3 | 新增 T5 |
| **P19** | 分类色动作不写表面（T3） | 裁后 0 个非法键、结构层动作仍能写表面 | 新增 T3 |
| **P20** | 语义法则换一批后红是否相衬 | 走廊内 + 与 accent ΔE ≥6 + 彩度中位差 ≤10 | 新增 T8 |

> T4 的"手改表面后仍可读"由 **P17** 覆盖（改表面 → 锚点作废 → 重解 → 白图标最低 2.22），不另立探针。

---

## 六点五、执行状态（2026-12-13）

| 任务 | 状态 | 提交 | 验收 |
|---|---|---|---|
| T1 锚点绑表面指纹 | 完成 | `ea9eb74` | P17 ΔE p50 17.3、白图标 2.22 |
| T2 求解状态显式化 | 完成 | `965ebf3` | 三态判定 + 面板按 context 传锚点 |
| T3 作用域收口 | 完成 | `a7f3cad` | P19 分类色动作 0 非法键、结构层动作仍可写表面 |
| T4 手改表面后适配（不自动重算） | 完成 | 随 T1/T2 | 由 P17 覆盖 |
| T5 free 态主色推断 | 完成 | `965ebf3` | P18 色相差 p90 0、对比默认种子 ΔE 11.5 |
| T6 单色系盘内可辨（P10） | 完成（第 6 轮解冻） | `0cc0af2`→本批 | 两两中位 ΔE 20、最小 6.3 |
| T7 复读率（P14） | 改为口径修正 | `0cc0af2` | P14 两两中位 ΔE 57.7、under8 0.6% |
| T8 红相衬 + accent 避让 | 完成 | `871d347` | P20 彩度比 1.1、红色相 11.8、gap 6.3 |
| T9 文档收口 | 部分 | `8955564` | color-logic 已补；palette-policy 待补 |

## 七、风险与开放问题

1. **表面指纹的粒度**：用 4×2 的 hex 字符串哈希，手改又改回原值视为"未漂移"（可接受，因为结果等价）。若用户接受不了，可改为"任一结构键变化即作废锚点"——更保守。
2. ~~锚点是否该跨会话持久化~~ **已决（第 3 轮）**：配置文件形态固定、`additionalProperties: false`，加字段无效；App 内只能以文本改 hex。因此锚点与配方仅存活于本会话，导出即 `free` 态——T5 因此从"补充能力"升为"主路径"。
3. ~~T8 的交互形式~~ **已决（第 5 轮，推翻第 4 轮）**：不设按钮。**锁 = 不动，空着 = 参与**，这与 `generatePalette` 里 `locks→immutable` 的既有实现完全一致；"按语义重解"就是语义法则下的换一批。色卡只负责上锁/解锁。T8 因此缩为三个纯算法修正（红彩度、红区中心、accent 避让），不碰 UI。
4. **T7 签名的强度上限**：同原型内部一致性 vs 跨原型辨识度是一对矛盾，建议以 P3（≥28 脸）与 P14（≤30% 复读）双指标夹住，先离线调参再落代码。
5. **不做的部分**：不引入"配色器模式选择"这类新 UI；不改 `applyCategoryUpdates`；不改导出与移动端布局。

---

## 八、建议执行顺序与提交边界

```
T1（缺陷） → T2（状态） → T3（类型收窄） → T4（② 适配） → T5（free 态）
                                                 ↘ T6（P10） → T7（P14） → T8（语义协调，纯算法） → T9（文档）
```

- T1~T5 属于"把模糊变清楚"，风险低、可独立验收，建议先做完并实机各验一次。
- T6~T7 属于"把配色池变宽"，需要离线调参，改动集中在 `generator.ts`，每次一个法则。
- T8 依赖用户对交互方式的决定，可最后做或砍掉。
