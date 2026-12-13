# Egern 主题配色逻辑

沉淀日期：2026-12-02（12-01 初版完成深浅双模与 iOS 27 系统默认核对；12-02 增补设置页 Appearance 分割线与系统固定文字实测、统一 `5 + 1 + 9` 分组口径及工作台/外部色板原则）
对照基准：
1. Egern 导出模板主题文件（name `"Untitled"`）
2. Egern 原生系统默认（未启用自定义主题）iOS 27 深/浅双模实机像素取样，截图本地留存不随仓库分发（含 Analytics 右下角固定悬浮 `+` 按钮与 Settings → Appearance 深/浅双模补充核对）
3. 高对比探针配置实机核对（已完成 14/15 键实机核对，其中 `tabBarBackground` 已确认在 iOS 27 液态玻璃标签栏下无可见变化；仅 `yellow` 第 9 位为逻辑推断）

## 一、结论先行：三层模型

15 个键按 `5 + 1 + 9` 无重叠分为三层复用，不是 15 个独立颜色：

1. **结构层（5 个键）**：`groupedBackground`、`background`、`secondaryGroupedBackground`、`tertiaryGroupedBackground`、`tabBarBackground`。决定界面的明暗骨架。
2. **控件层（1 个键）**：`accent`。主强调/交互控件色，控制操作按钮、标签栏选中态、延迟测速图标与开关/列表选中项等交互元素。
3. **分类层（9 个键）**：`blue`、`green`、`orange`、`purple`、`red`、`cyan`、`indigo`、`teal`、`yellow`。其中 **`indigo` 是分类层中唯一固定绑定规则环与策略选中胶囊的特殊键**；其余 8 个键在图表（Policy 条、Hostname 条、DNS 大饼）里主要按顺位出现（非固定业务语义），仅在 Tools 页 1:1 绑定各工具图标（Network 上传固定 `green`、下载固定 `blue`）。

设计一套主题时，先定结构层（深浅底，必须兼容系统固定文字与分割线），再定控件层 `accent` 与重点分类色 `indigo`（二者建议拉开色相或明度距离），最后补齐其余 8 个分类色（彼此区分、饱和度克制，避免多处复用时画面杂乱）。

## 二、两套“原版”基准的区别（重要勘误）

经 Display P3 → sRGB 精确像素核对，此前混淆的两套基准现已彻底厘清：

- **原生系统默认（不启用自定义主题）**：直接使用 iOS 系统色（SwiftUI / UIKit `system*` 色板）。
- **新建/导出的 `"Untitled"` 模板 JSON**：是 Egern 内置的一套偏低饱和 Starter 预设值，**并非** iOS 系统原色。

### 2.1 导出模板 `"Untitled"` 配色文件

```json
{
  "name": "Untitled",
  "colors": {
    "accent":                    {"light": "#5956EB", "dark": "#7279F5"},
    "background":                {"light": "#FFFFFF", "dark": "#000000"},
    "blue":                      {"light": "#3073F1", "dark": "#4D94F8"},
    "cyan":                      {"light": "#07A4C3", "dark": "#14C5E1"},
    "green":                     {"light": "#0BA875", "dark": "#22C68D"},
    "groupedBackground":         {"light": "#F2F2F7", "dark": "#000000"},
    "indigo":                    {"light": "#5956EB", "dark": "#7279F5"},
    "orange":                    {"light": "#F26611", "dark": "#FA8329"},
    "purple":                    {"light": "#844BF2", "dark": "#9974F8"},
    "red":                       {"light": "#EB2E53", "dark": "#F85872"},
    "secondaryGroupedBackground":{"light": "#FFFFFF", "dark": "#1C1C1E"},
    "tabBarBackground":          {"light": null,     "dark": null},
    "teal":                      {"light": "#11A697", "dark": "#21C6B3"},
    "tertiaryGroupedBackground": {"light": "#F2F2F7", "dark": "#2C2C2E"},
    "yellow":                    {"light": "#E78B09", "dark": "#F8AE18"}
  }
}
```

### 2.2 iOS 27 原生系统默认实测（Display P3 换算 sRGB）

| 键 | 浅色（sRGB / 实测 P3） | 深色（sRGB / 实测 P3） |
|---|---|---|
| `groupedBackground` | `#F2F2F6` / `#F2F2F6` | `#000000` / `#000000` |
| `secondaryGroupedBackground` | `#FFFFFF` / `#FFFFFF` | `#1C1C1D` / `#1C1C1D` |
| `tertiaryGroupedBackground` | `#F2F2F6` / `#F2F2F6` | `#2C2C2D` / `#2C2C2D` |
| `accent` / `indigo` | `#6155F5` / `#5F55EC` | `#6D7BFF` / `#707BF7` |
| `blue` | `#0088FF` / `#3B86F7` | `#0090FF` / `#3F8EF7` |
| `green` | `#35C759` / `#65C466` | `#2ED158` / `#67CE67` |
| `orange` | `#FF8C27` / `#F09242` | `#FF9230` / `#F09748` |
| `purple` | `#CB30E0` / `#BB3ED9` | `#DA34F2` / `#C943EA` |
| `red` | `#FE2C54` / `#EA4459` | `#FF375E` / `#EB4B62` |
| `cyan` | `#00C0E8` / `#56BDE4` | `#3CD3FE` / `#6DD0F9` |
| `teal` | `#00C3CF` / `#57C0CD` | `#00D2E0` / `#5FCFDD` |

> 注：以上两套默认中 `accent` 与 `indigo` 均同色，只有通过探针拆分两键后才能区分归属。

## 三、结构层：底、卡片、内层、标签栏

| 键 | `Untitled` light / dark | 用在哪 | 实测依据（深 + 浅） |
|---|---|---|---|
| `groupedBackground` | `#F2F2F7` / `#000000` | **所有主标签页的整页底色**（Analytics、Policies、Tools、Settings） | 探针确认主标签页整页吃本键；iOS 27 浅色实测 `#F2F2F6`、深色 `#000000` |
| `background` | `#FFFFFF` / `#000000` | **Connections/连接页背景**；入口为 All / Active / Rule 卡片；以及大饼/饼图分割线颜色 | 实测确认连接页；配色建议首选与卡片底色同步，次选与页面底色同步，或保留默认黑/白 |
| `secondaryGroupedBackground` | `#FFFFFF` / `#1C1C1E` | 所有主卡片 | 深色 `#1C1C1D`/`#1C1C1E`、浅色 `#FFFFFF` 精确命中 |
| `tertiaryGroupedBackground` | `#F2F2F7` / `#2C2C2E` | 卡片内层、Hostname 进度条底轨、Policies 未选中节点格子 | 深色 `#2C2C2D`/`#2C2C2E`、浅色 `#F2F2F6`（与浅色页底同色，靠白色卡片区分） |
| `tabBarBackground` | `null` / `null` | 标签栏。`null` 时在 iOS 27 呈现为悬浮 Liquid Glass 液态玻璃胶囊，折射下方内容 | 实机双模验证：iOS 27 液态玻璃标签栏下填入自定义色值无可见变化（该键主要兼容旧版 iOS 标签栏，iOS 27 建议保持 `null`） |

### 3.1 Connections 二级页（`background`）

Connections 是 Analytics 的二级页，入口为 All / Active / Rule 卡片，也可在调整连接页底色（切换模式或取色）时自动打开；Active 卡会预选对应筛选。整页底色吃 `background`，DNS 饼图扇区分隔线同样取 `background`。

| 区域 | 归属 | 说明 |
|---|---|---|
| 整页底色 | `background` | 连接页唯一的结构色落点 |
| Search 搜索框、未选中筛选胶囊 | 系统灰填充 | 固定系统灰，不随 15 键变化 |
| 选中筛选胶囊 | `accent` | `accent` 实色底 + 固定白色文字 |
| 连接行正文 / 次要信息 | 固定系统文字 | 浅色黑 / 深色白，次要信息为系统灰阶 |
| 行分割线 | 系统分割线 | 半透明系统灰，无独立主题键 |
| 活跃 / 失败状态圆点 | `green` / `red` | 已关闭连接为系统灰阶 |
| 协议 / 方法 Tag | 见下表 | 文字取分类色实色，底为同色低透明度叠加 |

| Tag | 键 |
|---|---|
| TLS | `indigo` |
| UDP | `teal` |
| TCP | `blue` |
| GET | `blue` |
| HEAD | `cyan` |
| QUIC | `purple` |
| STUN | `green` |

Tag 与状态圆点分别按对应分类色渲染，不引入额外主题键；Search、未选中筛选胶囊和行分割线保持系统灰，不参与主题映射。

## 四、控件层 `accent` 与 `indigo` 归属

通过高对比互补色探针 + 深/浅双模实机核对，`accent` 与 `indigo` 的页面归属如下：

### `accent`（控件层，按钮与标签栏图标）

- **分析页操作按钮**：右上角 `Stop/Start` 胶囊按钮与右下角圆形浮动 `+` 按钮（双模实机取样实证：二者均固定悬浮、不随页面滚动，同吃 `accent` 色 + 白色前景）。
- **标签栏选中态**：当前选中 tab 的图标与文字（Settings 页标签栏选中图标/文字双模实测 `#707BF7` / `#5F55EC`）。受 Liquid Glass 材质底衬影响，实际呈现会有轻度偏色（深色略提亮、浅色略压深）。
- **策略页延迟测速图标**：策略组卡片右上角的仪表盘测速图标（100% 实色，无玻璃偏色）。
- **常规控件与设置页交互选中态**：开关等小面积交互控件的激活状态；设置页（Settings → Appearance 双模实测）当前选中的单选对勾 `✓` 及列表操作文字按钮（如 `Add Custom Theme`）均已实机确认严格跟随 `accent`。

### `indigo`（分类层中的固定结构桥接键）

- **规则环（含底轨）**：Analytics 页 Rule 卡片的进度弧线（约 90%–93% 不透明度）及未填充圆环底轨（深色约 20% 透明、浅色约 12%–15% 透明，叠在卡片底色上，而非灰色 `tertiaryGroupedBackground`）。
- **策略页当前选中节点药丸底**：策略组展开后，当前生效节点的背景底色为 `indigo` 半透明叠加在卡片底色上（深色约 35% 透明、浅色约 25%–27% 透明）。
- **MITM 图标**：Tools 页第 7 项 MITM 图标固定吃 `indigo`。

> 设计提示：新主题中 `accent` 与 `indigo` 应适当拉开色相或明度距离，避免规则环/选中药丸与按钮/测速图标/标签栏选中态撞成一团。

## 五、分类层：8 色按量循环 + 固定映射

### 5.1 循环顺序（深/浅双模实测一致）

Policy 堆叠条（含图例圆点）、Hostname 进度条、DNS 大饼共用同一套循环，按出现顺序依次取色（与具体策略或域名无关）：

| 顺序 | 颜色 | Policy 条 & 图例 | Hostname 条 | DNS 大饼 |
|---|---|---|---|---|
| 1 | `blue` | 第 1 项 | 第 1 条 | 第 1 段 |
| 2 | `green` | 第 2 项 | 第 2 条 | 第 2 段 |
| 3 | `orange` | 第 3 项 | 第 3 条 | 第 3 段 |
| 4 | `purple` | 第 4 项 | 第 4 条 | — |
| 5 | `red` | 第 5 项 | 第 5 条 | — |
| 6 | `cyan` | 第 6 项 | — | — |
| 7 | `indigo` | 第 7 项 | — | — |
| 8 | `teal` | 第 8 项 | — | — |
| 9 | `yellow` | 第 9 项（推断） | — | — |

### 5.2 工具图标：固定一对一（深/浅双模实测一致）

| 工具 | 颜色 | 备注 |
|---|---|---|
| Proxy（代理） | `blue` | 100% 实色圆角方块底 + 白色图标 |
| Module（模块） | `green` | 同上 |
| DNS Traffic Control（DNS 流量控制） | `orange` | 同上 |
| Scripts（脚本） | `purple` | 同上 |
| Rewrite（重写） | `red` | 同上 |
| Map Local | `cyan` | 同上 |
| MITM | `indigo` | 同上 |
| HTTP Captures（HTTP 捕获） | `teal` | 同上 |

### 5.3 网络卡片：固定映射（深/浅双模实测一致）

- **上传**（向上箭头圆标 + 折线描边 & 竖向半透明渐变填充）：固定使用 `green`。
- **下载**（向下箭头圆标 + 折线描边 & 竖向半透明渐变填充）：固定使用 `blue`。

## 六、渲染透明度与 iOS 27 液态玻璃特征（实测汇总）

自定义主题下，所有图表与控件全部严格跟随主题 JSON 色值渲染，但不同组件有固定的混合透明度与材质效果（做预览器或调低对比色时务必考虑）：

| 渲染层 | 实测不透明度 / 效果 | 涉及组件 |
|---|---|---|
| 实色层 | ~100% 实色 | Tools 8 图标、Network 上传/下载圆标及折线描边、Policies 测速图标 |
| 图表柔化层 | ~90%–92% 叠卡片底 | Policy 堆叠条与图例圆点、Hostname 进度条、DNS 饼图扇区、Rule 圆环进度弧 |
| 选中填充层 | 深 ~35% / 浅 ~25%–27% 叠卡片底 | Policies 当前选中节点药丸底（`indigo`） |
| 轨道底色层 | 深 ~20% / 浅 ~12%–15% 叠卡片底 | Rule 圆环未填充底轨（`indigo`） |
| 面积渐变层 | 描边实色 + 向下透明渐变 | Network 速率曲线下方填充区域（`green` / `blue`） |
| iOS 27 液态玻璃层 | 材质折射 + 轻微明度/饱和度偏移 | 右上角 `Stop` 胶囊按钮、悬浮胶囊标签栏与选中态（深色微提亮、浅色微压暗） |

> 历史遗留说明（已结案）：早期记录中“原版策略条测到 `#0287EC / #2EC252 / #CB32E2`，与 `Untitled` 文件 `#4D94F8 / #22C68D / #9974F8` 偏差”的问题现已确认——前者是 **iOS 原生系统色（`#0090FF / #2ED158 / #DA34F2`）叠加 ~92% 透明度**的结果，并非图表渲染偏差。

## 七、iOS 固定系统色与设置页分割线（实测红线）

基于 iOS 27 Settings → Appearance 深/浅双模实机像素取样（`1206×2622`，`@3x`，即 `402×874 pt`）逐像素测量，文字与分割线**均由 iOS 系统接管，不会随自定义背景自动反色**。

### 7.1 系统固定文字色

| 文字层级 | 浅色实测 | 深色实测 | 对应系统色值 / 混合验证 |
|---|---|---|---|
| 一级文本（大标题、`Default` 等正文） | `#000000` | `#FFFFFF` | 固定纯黑 / 纯白（`label`） |
| 分组小标题（`Mode`、`Color Theme`，叠在 `groupedBackground` 上） | `#85858A`（叠 `#F2F2F6`） | `#8D8D92`（叠 `#000000`） | 与 `secondaryLabel` 语义一致（深色近似 `rgba(235,235,245,0.60)` 叠加，浅色近似 `rgba(60,60,67,0.60)` 叠加，误差 ±1 LSB） |
| 右侧次要值（`Light` / `Dark`，叠在 `secondaryGroupedBackground` 上） | `#8A8A8D`（叠 `#FFFFFF`） | `#98989E`（叠 `#1C1C1D`） | 同上，叠在各自卡片底色上呈现 |

### 7.2 设置页分组列表分割线（Appearance 实测）

| 测量项 | 浅色实测 | 深色实测 | 说明 |
|---|---|---|---|
| 页面底 / 卡片底 | `#F2F2F6` / `#FFFFFF` | `#000000` / `#1C1C1D` | 与主标签页 `groupedBackground` / `secondaryGroupedBackground` 一致 |
| 分割线实测色值 | `#E7E7E8`（`y=1097..1099`、`1253..1255`） | `#38383A`（`y=1097..1099`、`1253..1255`） | 明显区别于 `tertiaryGroupedBackground`（浅 `#F2F2F6` / 深 `#2C2C2D`） |
| 分割线厚度 | `3 px`（`1 pt`） | `3 px`（`1 pt`） | 非 hairline，标准 `1 pt` 物理线 |
| 卡片与分割线几何位置 | 卡片 `x=48..1157`（边距 `16 pt`），单行高 `156 px`（`52 pt`）；分割线 `x=108..1097` | 同左 | 卡片内左右对称各缩进 `60 px`（`20 pt`） |
| 控制归属 | 系统半透明 `separator`（约 `rgba(60,60,67,0.12)` 叠加特性） | 系统半透明 `separator`（约 `rgba(84,84,88,0.50)` 叠加特性：叠 `#1C1C1D` 约 `#38383A`，叠 `#000000` 约 `#2A2A2B`，误差 ±1 LSB） | Egern 15 键 JSON 无 `separator` 键，不可单独改色 |

### 7.3 自定义背景配色红线

- **严守固定文字可读明度窗与边界**：
  - 浅色结构层主力守住「浅灰/淡彩雾底（`tone 89–95 / C 0–16`）+ 纯白/暖白纸卡（`#FFFFFF` / `#FFFDFB`）」与「纯白页底 + 极浅冷灰卡」，`vividGlass` 浅底收敛至 `tone 88–93 / C 14–24`（告别高彩荧光浅底），且暖黄/橄榄段（20–148°）卡片不着色（`background` 默认同步卡片底，防全屏泛黄老化或切页闪白）；保证纯黑主字与二级灰字（≥ 3.0:1）清晰可读，且页底与卡片底 HCT 明度差 **≥ 4.0**。
  - 深色结构层支持极暗 OLED、中暗有色底（页 `tone 10–18 / C 15–32`，卡片 `tone ≤ 18`）与黑玻璃彩底；保证纯白主字与二级灰字（≥ 4.4:1）清晰可读，且页底与卡片底 HCT 明度差 **≥ 3.5**。
- **卡片底须与分割线拉开区分**：调节 `secondaryGroupedBackground` 时需避免贴近系统分割线亮度（浅色 `#E7E7E8` / 深色 `#38383A ≈ tone 23`），否则设置页等原生分组列表内的行分隔线会隐形。

## 八、工作台配色生成与外部色板引入原则

### 8.1 Studio 配色生成器规则（[generator.ts](../../../studio/src/theme/generator.ts)）

- **预览覆盖**：像素预览包含 Analytics、Policies、Tools、Settings 4 个主标签页，以及 Analytics → Connections 二级页；All / Active / Rule 卡片可进入 Connections（Active 卡预选 Active 筛选），调整 `background`（切换模式或取色）时也会联动打开该页；DNS 饼图扇区分隔线跟随 `background`。
- **主色相来源（2 种）**：`自由选色`（你指定的 hex）与 `跟随背景`（从当前背景/卡片的色相推导）。原先还有「随机」一档，已删除——它等于替你在色轮上随机点一下，既无独有产出，又要和「换一批」共用一个 `variation` 变量，是状态漂移的来源。想要整套随机按「一键配色」，想换主色相直接点色轮。
- **结构层 × 配色算法 × 浓淡 × 微调**：
  - 结构层提供 **6 档（3×2）**底面风格：`保持底色` / `极简反差` / `标准微染` / `柔和雾纸` / `深邃有色` / `鲜艳玻璃`；切换「结构层」传入 `preserveCategories: true`，只写结构键，不动 9 分类色。
  - 分类色提供 **12 档（3×4）**配色算法（UI 文案「配色算法」）：`语义自然`、`邻近色`、`同色系`、`三色均衡`、`分裂互补`、`冷暖对冲`、`双极撞色`、`焦点跳色`、`多簇分布`、`极坐标`、`低彩工业`、`色盲友好`，搭配 3 档氛围浓淡（柔和、均衡、鲜艳）以及明度（`-15..+15`）和饱和度（`-40%..+40%`）微调；滑块拖动实时预览且不污染撤销栈，松手提交一次。
  - 「联动主色 `accent`」与非语义算法下的 `red` / `green` 语义锁定开关默认全为 `false`（由用户手动开启）；「换一批」与切换「结构层」仅在用户开启 `syncAccent` 时更新 `accent`。
  - 固定参数后点击「换一批」仅更新 9 分类色（`preserveSurfaces: true`），通过 `pickDistinctPanelVariation`（8 候选 Chamfer Lab 最远点采样 + 近 10 轮历史记忆）、子窗口明度偏移与 `panelChromaEnvelope`（`0.62–1.28`）避免连续撞脸，且不得因 `lightnessShift !== 0` 旁路去重护栏或白图标/对比度兜底。
- **双模联动（浅色由深色推导）**：双模一键配色时，浅色结构面（`groupedBackground` / `tertiaryGroupedBackground`）的彩度由深色档同键彩度乘以 `0.38` 并封顶 `14`（`softMist` 系数 `0.45`、封顶 `12`）得出，不再各用一套独立区间——同一彩度在 L\*≈92 的浅底上会显得远比 L\*≈9 的深底浓。浅色卡片底保持中性纸白（`secondaryGroupedBackground` 不着色，雾纸档为 `#FFFDFB` 暖白），`background` 默认同步卡片底。
- **首帧延续与锚点失效（roll → 配色器）**：一键配色会把 9 个分类色的实际 HCT 值记进配方（`recipe.slotAnchors`）。面板在未改动任何配方参数时直接复现锚点（`trace` 态，首帧 ΔE ≈ 0），一旦 `surfacesHash`、`paletteStrategy`、`intensity`、`seedSource`、`seedHex`、`variation`、`lightnessShift`、`chromaShift` 任一变化即作废锚点并回到算法推导（`derived` 态）；开启 `red` / `green` 语义锁（`semanticLockKeys`）时优先于 `replayAnchors`，确保即时生效。
- **红的相衬修正（语义模式）**：红色在最后会被拉一次——彩度收进「全盘彩度中位 ×[0.85, 1.05]」（不比别的分类色更抢），色相收进 `-10° ~ 12°` 的朱红区（不偏橙）。只动 hue/chroma、tone 不变，对比度结论不受影响；色盲档不参与（Okabe-Ito 的角是固定的），锚点复现时也跳过。
- **一键配色（`roll-v2` 非彩虹引擎，不绑色键与红绿语义）**：`rollFullThemeWithRecipe` 基于 30 套边界合规原型（覆盖 `duoAccent` 双极撞色、`focalPop` 6+3 焦点跳色、`analogousArc` 有限邻近弧、`multiCluster` 非均匀多簇、`triadic` / `splitComplementary` / `tetradic` / `warmCool`、`chromaticMono` 全色相单色阶与 `curated` 4 簇主题）与 4 档质感跨度，使用 16 候选感知最远点采样（Blue-Noise）及 `visualFamily` / `surfaceMode` / `seedHue` 多轴冷却队列选出方案；roll 阶段不绑红绿语义与键名、允许 `accent` 与分类色撞色，守住结构层级、页卡明度差（深 ≥ 3.5 / 浅 ≥ 4.0）、二级灰字/药丸可读性与白图标（≥ 2.2）/卡片（深 ≥ 4.5 / 浅 ≥ 3.8）对比度底线。
- **红绿语义只剩配色器一侧**：红彩度贴全盘中位、红区中心回收到朱红区这套修正只在面板的语义档生效（`P20_panelSemantic`），roll 侧不再产出可依赖的红绿。
- **accent 与分类色撞色是可接受的**：不做避让。曾加过一版「accent 朝远离红/绿转色相」，代价是把 accent 从主色相拧偏最多 28°，已撤除。
- **一键配色与撤销联动**：顶栏一键配色（30 套原型）支持单模/双模作用范围，并将主色相、结构层风格、配色算法、浓淡、微调与语义锁状态拆分为深/浅分模式控制态回写至生成器，方便继续微调；撤销/重做（`HistorySnapshot` 含 `slotAnchors`）同步回退控制状态，顶栏还原菜单支持「当前配色 / 全部配色」分级还原，还原与导入时清空旧锚点。
- **分类色卡锁定 & 深浅同步规则**：
  - 9 个分类色在生成器中以 3×3 圆角色块呈现，可逐项点击锁定（右上角显示锁徽章），锁定项在生成与换批时保持不动。
  - 结构层不参与深/浅同步；其中 `background`（连接页底色）按当前模式提供「默认 / 同背景 / 同卡片 / 自定义」四态（仅「自定义」开放取色，跟随态随背景或卡片底色实时联动），`tabBarBackground`（标签栏）提供「跟随系统 / 自定义」二态（iOS 26 起采用系统液态玻璃样式，预览保持系统外观）。
  - 控件层 `accent` 与分类层 9 色支持分组「深浅同步」切换开关及分类行逐项同步；生成器不单独提供作用范围开关，生成与「还原默认」严格遵循当前深浅同步状态（未同步仅改当前档，已同步双模写入当前档值）。
- **预览图标**：Connections 页的编号/策略元信息图标来自 `@mdi/js` 内联 SVG，其余手机预览图标沿用 `framework7-icons`；二者均不影响 15 键色值映射。

### 8.2 外部色板 / 设计文档转主题选色护栏（设计约束，待实现，当前工作台仅支持导入 15 键 JSON）

若后续实现从外部设计文档自动抽色导入，需遵循以下约束：
1. **结构层物理红线（先验过滤）**：忽略文档中所有 `text / ink / foreground / border / divider / hairline` 噪音色及无明确背景语义的纯黑纯白；即便是 `background / surface` 标签，只有**极低饱和度且落入浅色高明度或深色低明度可读窗**的颜色才能进入结构层（中间灰丢弃，高饱和转为分类候选）；单模文档需基于同色温合成另一档结构色。
2. **有彩色去重与固定位优先**：剔除过亮/过暗的不可见淡色，对相近色阶（hover/active 等）按色距去重；优先将主品牌色给 `accent`，第二品牌色或紫/靛系给 `indigo`，其余顺位填入空闲分类槽。
3. **自动锁定提取色**：因为除了 `indigo` 外其余 8 个分类色在图表中主要顺位复用，导入外部色板后应**自动锁定直接提取填充的分类槽位**，未提取槽位保持解锁并由生成器补齐，方便用户保留原色同时自由迭代其余配色。

## 九、未确认的点

- `yellow` 是否确实是分类循环第 9 位：逻辑推断，尚未在单张卡片内出现 ≥9 个分类的截图中实证。
- `background` 在 Connections/连接页之外的其它非分组页或弹窗中是否复用，仍待补证。
