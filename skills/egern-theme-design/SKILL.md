---
name: egern-theme-design
description: >-
  Egern theme color-system skill for 15-key light/dark palette JSON
  (Egern theme / 15-key / light/dark / palette / contrast / JSON). Use when
  generating, reviewing, or validating an Egern 15-key theme, mapping the
  5+1+9 token layers, checking iOS fixed text and separator contrast, or
  packaging palette JSON for import. 用于生成、审查或校验 Egern 15 键主题、
  5+1+9 分层映射、iOS 固定文字/分割线对比度，以及导入前 JSON 校验。
license: MIT
---

# Egern Theme Design

## 适用范围

- 为 Egern 生成、调整、审查 15 键自定义主题。
- 将一份外部色板收敛为 Egern 的 `5 + 1 + 9` 三层配色。
- 校验主题 JSON 的结构、HEX 合法性、`null` 规则与关键对比度。
- 为工作台、预览器或自动化脚本提供统一的配色口径。

## 不适用范围

- 修改 Egern App 本身或注入非官方主题机制。
- 生成非 15 键的任意 CSS 主题、Widget 主题或其它 App 主题。
- 替代真机验收：本 Skill 只能做结构/数学校验，不能保证与 iOS 实机逐像素一致。
- 训练或再分发 Apple / Egern 的私有素材、截图或字体。

## 15 键输出契约

主题必须是一个 JSON 对象：

```json
{ "name": "Theme Name", "colors": { "<15 keys>": { "light": "#RRGGBB", "dark": "#RRGGBB" } } }
```

硬性规则：

1. `name` 为非空字符串。
2. `colors` 恰好包含 15 个键，不得多也不得少。
3. 每个键同时包含 `light` 与 `dark` 两个模式。
4. 色值为 3 位或 6 位 HEX（`#FFF` / `#FFFFFF`），必须带 `#`。
5. 只有 `tabBarBackground` 允许 `null`；其余 14 键不可为 `null`。
6. 15 个键固定为：

```
groupedBackground, background, secondaryGroupedBackground,
tertiaryGroupedBackground, tabBarBackground,
accent,
blue, green, orange, purple, red, cyan, indigo, teal, yellow
```

> **契约口径说明**：上述 15 键成对必填为本 Skill 与工作台的工程规范（用于防止缺键回退翻车），严于 Egern 导入时的最低要求。实测 Egern 导入仅要求 `accent` 与 9 个分类色的 `light` 值必填，其余 `dark` 值及 5 个结构层背景键均可省略或设为 `null`；但省略 `dark` 在深色模式下会直接沿用同键 `light` 值（浅色背景叠深色系统白字会导致不可读），因此本 Skill 与 Schema 仍强制输出完整的 `light` / `dark` 成对配置（仅 `tabBarBackground` 允许且建议为 `null`）。

完整 JSON Schema 见 [references/theme-schema.json](references/theme-schema.json)，可运行示例见 [examples/untitled.json](examples/untitled.json)。

## 5 + 1 + 9 三层模型

15 个键不是 15 个独立颜色，而是三层复用：

| 层 | 键 | 职责 |
|---|---|---|
| 结构层（5） | `groupedBackground` `background` `secondaryGroupedBackground` `tertiaryGroupedBackground` `tabBarBackground` | 页面底、连接页底、卡片（含透明模式 Widget 底色）、内层/轨道、标签栏 |
| 控件层（1） | `accent` | 按钮与标签栏图标（主按钮、浮动 `+`、标签栏选中、测速图标、开关与设置页选中态） |
| 分类层（9） | `blue` `green` `orange` `purple` `red` `cyan` `indigo` `teal` `yellow` | 图表顺位循环 + 工具图标固定映射 |

`background` 的实测归属：Connections/连接页背景（入口为 All / Active / Rule 卡片）以及 DNS 饼图扇区分隔线颜色。

## UI 层级与固定文字落点

配置文件仅控制以下 15 个实色键（透明度与玻璃材质由系统接管）。层级树中标出了**固定系统文字（浅 `#000` / 深 `#FFF` + 灰阶次字）**与**固定纯白前景（`#FFF`）**的落点，用来保证每一层的可读性：

```text
TabBar [tabBarBackground（默认 null）]
  └─ 选中态图标与文字 [accent]（未选中为系统固定文字）

4 个主 Tab 页底 [groupedBackground] ◀── 落固定文字：大标题、分组小标题、Uptime
├── Analytics
│   ├── 悬浮控件: Stop/Start 胶囊（iOS 26+ 实底白字 / iOS 18 灰底 [accent] 字）、右下角 + [accent] ◀── 落固定 #FFF 前景
│   ├── All / Active 统计卡 [secondaryGroupedBackground] ◀── 落固定文字 ──▶ Connections 二级页 [background] ◀── 落固定文字
│   ├── Network 卡片 [secondaryGroupedBackground] ◀── 落固定文字
│   │   └─ 上传 [green] / 下载 [blue]（圆标内落固定 #FFF 箭头）
│   ├── Policy 卡片 [secondaryGroupedBackground] ◀── 落固定文字（总量、图例）
│   │   └─ 堆叠条与图例圆点 [9 分类色顺位]
│   ├── Rule 卡片条 [secondaryGroupedBackground] ◀── 落固定文字（命中数、规则名）──▶ Connections [background]
│   │   └─ 规则圆环（进度弧与底轨） [indigo]
│   ├── Connections 二级页 [background] ◀── 落固定文字 + 固定系统分割线
│   │   ├─ Search 搜索框、未选中筛选胶囊 [系统灰填充]
│   │   ├─ 选中筛选胶囊 [accent] ◀── 落固定 #FFF 前景
│   │   ├─ 连接行：活跃圆点 [green] / 失败圆点 [red]
│   │   └─ 协议与方法 Tag：TLS [indigo]、UDP [teal]、TCP/GET [blue]、HEAD [cyan]、QUIC [purple]、STUN [green]
│   ├── Hostname 卡片 [secondaryGroupedBackground] ◀── 落固定文字（域名、流量）
│   │   └─ 进度条底轨 [tertiaryGroupedBackground] ← 填充条 [9 分类色顺位]
│   └── DNS 卡片 [secondaryGroupedBackground] ◀── 落固定文字（图例）
│       └─ 饼图 [9 分类色顺位]（扇区分隔线 [background]）
├── Policies
│   └── 策略组卡片 [secondaryGroupedBackground] ◀── 落固定文字（组名、当前节点）
│       ├── 测速图标 [accent]
│       └── 节点网格（并列相邻）:
│           ├── 选中节点 [indigo] ◀── 落固定文字（节点名、模式）+ 右下角测速（正常 ms [green] / Timeout [red]）
│           └── 未选中节点 [tertiaryGroupedBackground] ◀── 落固定文字（节点名、模式）+ 右下角测速（正常 ms [green] / Timeout [red]）
├── Tools
│   └── 8 张功能行卡片 [secondaryGroupedBackground] ◀── 落固定文字（工具名）
│       └─ 左侧图标底色 [blue → teal 1:1 固定] ◀── 落固定 #FFF 图标
└── Settings → Appearance
    └── 分组列表卡片 [secondaryGroupedBackground] ◀── 落固定文字 + 固定系统分割线
        └─ 选中对勾 ✓、Add Custom Theme 文字 [accent]

Widget（适配透明模式：根节点省略 backgroundColor / backgroundGradient / backgroundImage）
└── App 内小组件画廊 / 预览卡片 [secondaryGroupedBackground] ◀── 落组件自适应前景色（不做主屏单色压白）
```

默认结构阶梯参考（见 `examples/untitled.json`）：浅色下传统 `Untitled` 的 `groupedBackground` 与 `tertiaryGroupedBackground` 同色（靠中间 `#FFFFFF` 卡片隔开），而在工作台/一键生成浅色中统一采用 **`页底 < 轨道 < 卡片`**（卡片始终浅于页底、轨道位于二者中间，避免进入同步卡片底色的 Connections 二级页时出现视觉反差）；深色下页底与卡片支持两套同色相阶梯方向——抬升式（`页底 < 卡片`）与黑玻璃 / 下沉式（`页底 > 卡片`，叠纯黑遮罩压暗卡片至 `T 9–13`），而轨道/策略组内格（`tertiaryGroupedBackground`）在全深色档统一以卡片为底叠纯黑遮罩微压暗 `3.2–4.5` Tone（保底 `T ≥ 5.2` 防死黑窟窿）。

## 固定映射

### 分类循环顺序（图表顺位）

`blue` → `green` → `orange` → `purple` → `red` → `cyan` → `indigo` → `teal` → `yellow`

用于 Policy 堆叠条与图例、Hostname 进度条、DNS 饼图；与业务语义无关，只按出现顺序取色。

### Tools 工具图标（1:1 固定）

| 工具 | 键 |
|---|---|
| Proxy | `blue` |
| Module | `green` |
| DNS Traffic Control | `orange` |
| Scripts | `purple` |
| Rewrite | `red` |
| Map Local | `cyan` |
| MITM | `indigo` |
| HTTP Captures | `teal` |

### Network 卡片

- 上传折线与圆标：`green`
- 下载折线与圆标：`blue`

### Connections 协议与方法 Tag

| Tag | 键 |
|---|---|
| TLS | `indigo` |
| UDP | `teal` |
| TCP | `blue` |
| GET | `blue` |
| QUIC | `purple` |
| STUN | `green` |

活跃状态圆点 `green`，失败状态圆点 `red`；Search 与未选中筛选胶囊为系统灰填充，选中胶囊跟随 `accent`。

### `indigo` 的特殊结构绑定

- Analytics 规则环进度弧与未填充底轨。
- Policies 当前选中节点药丸底。
- MITM 图标。

除上述固定位外，其余 8 个分类色在图表中主要顺位复用。

## iOS 固定文字与分割线红线

以下元素由 iOS 系统接管，**不会**随自定义背景自动反色：

- 一级文本：浅色固定 `#000000`，深色固定 `#FFFFFF`。
- 分组小标题 / 次要值：系统 `secondaryLabel` 半透明叠加（浅色约 60% `rgb(60,60,67)`，深色约 60% `rgb(235,235,245)`）。
- 分组列表分割线：系统半透明 `separator`（浅色约 `rgba(60,60,67,0.12)`，叠 `#FFFFFF` 约 `#E7E7E8`；深色约 `rgba(84,84,88,0.50)`，叠 `#1C1C1D` 约 `#38383A`、叠 `#000000` 约 `#2A2A2B`）；Egern 15 键无 `separator` 键，不可单独改色。
- `tabBarBackground`：iOS 26+ 液态玻璃悬浮标签栏下填入色值无可见变化；iOS 18 及以下仅当 `light` 非空时生效（仅填 `dark`、`light` 为 `null` 时不会生效），且生效后会替换系统磨砂为不透明实色底。全版本 iOS 均建议保持 `light` 与 `dark` 均为 `null`。

结构层可读性约束（色相与饱和度可按主题风格自由发挥，但须守住明度对比）：

- 浅色结构层（黑字界面）：统一采用 **`页底 < 轨道 < 卡片`** 与**莫兰迪/彩色混合**骨架——卡片明亮不发灰（HSL `L ≥ 98%`、`T 96.0–99.2`，纯白档 100）、纸面与 `accent` 避让浑浊黄褐段（`62°–128°` / `55°–118°`），涵盖 iOS 原生洁白（`#F2F2F7 → #F6F6FA → #FFFFFF`，差 `4.38`，主打 `accent` 与分类色出彩）、莫兰迪石页（`T 91.5–94.4 / C 1.8–6.2`）+纯白卡、莫兰迪雾底（`T 83.2–87.8`）+柔白纸卡（`T 96.8–99.0`）、水粉纸面（`T 80.5–85.8`）+明亮纸卡（`T 96.7–99.1`）、中浅莫兰迪彩底（`T 75.6–84.2 / C 14–28`）+同色浅染纸卡（`T 96.8–99.0`）与收敛玻璃底（`T 88–92.2`）+透白卡（`T 98.1–100`）；`accent` 按原型在莫兰迪低彩（`C 28–58`）与清透彩之间并存；页底二级灰字对比度 ≥ 2.6:1、卡片 ≥ 2.9:1、页卡 HCT 明度差 ≥ 4.2（非原白档 ≥ 5.5）；`T ≥ 95` 时卡片暖黄段（20–148°）严禁泛色（`background` 默认同步卡片防切页闪白或老化感）。
- 深色结构层：保持足够低的明度，保证纯白主字清晰且二级灰字对比度 ≥ 4.4:1、页底与卡片底 HCT 明度差 ≥ 3.5；页底与卡片支持抬升式（`页底 < 卡片`，极暗 OLED 至中暗有色页 `T 0–13.5` → 卡 `≤ 18`）与黑玻璃/下沉式（`页底 > 卡片`，页 `T 14–25` 叠纯黑遮罩至卡 `T 9–13`），而轨道/策略组内格（`tertiaryGroupedBackground`）在全深色档统一以卡片叠纯黑遮罩压暗 `3.2–4.5` Tone（等价取色器 HSL `L` 降 3%–4%，保底 `T ≥ 5.2` 防黑洞），卡片须避开系统分割线亮度（`#38383A ≈ tone 23`，卡片 tone ≤ 18）。
- `indigo` 选中药丸底（深 35% / 浅 26% 叠卡片）上的一级黑白字对比度须 ≥ 4.5:1；Tools 8 格实底上白色图标深色须 ≥ 2.2:1。
- 9 个分类色（图表、规则环、选中节点、工具图标）直接叠在 `secondaryGroupedBackground`（以及 Hostname 底轨 `tertiaryGroupedBackground`）上，须与二者拉开明度/色相区分，避免撞色隐形。
- 分类层键名（`blue`、`green` 等）仅代表固定槽位，不强制与字面色相一致，可按主题风格自由配色（只需留意 Network 固定使用 `green`/`blue`、Policies 选中节点与 Rule 环固定使用 `indigo`）。
- 系统对图表、选中药丸与底轨的固定渲染透明度细节见 [references/color-logic.md](references/color-logic.md)（配置文件无透明度键，无需手动模拟）。

## 校验命令

```bash
node skills/egern-theme-design/scripts/validate-theme.mjs <path/to/theme.json>
```

脚本为零外部依赖 Node.js ESM，会检查：

- JSON 合法性、顶层结构、`name` 非空。
- 恰好 15 键、无多余键、`light` / `dark` 齐全。
- HEX 为 3/6 位、仅 `tabBarBackground` 可为 `null`。
- 浅色结构层对 `#000000`、深色结构层对 `#FFFFFF`、`accent` 对 `#FFFFFF` 的 WCAG 对比度。

输出 `PASS` / `WARN` / `FAIL`；结构错误 exit 1，对比度低于 3.0:1 亦 exit 1。

示例：

```bash
node skills/egern-theme-design/scripts/validate-theme.mjs \
  skills/egern-theme-design/examples/untitled.json
```

## 自检清单

- [ ] `name` 非空。
- [ ] `colors` 恰好 15 键，无拼写错误与多余键。
- [ ] 每个键都有 `light` 与 `dark`。
- [ ] 所有非空色值均为合法 3/6 位 HEX。
- [ ] 仅 `tabBarBackground` 使用 `null`。
- [ ] 浅色结构层对纯黑主字清晰可读。
- [ ] 深色结构层对纯白主字清晰可读。
- [ ] `accent` 对白色前景（按钮）及卡片底（设置页文字）均清晰可读。
- [ ] 卡片底与页底、卡片底与系统分割线之间有清晰层次（且 `secondaryGroupedBackground` 兼作透明模式 Widget 底色，深浅均需保证文字可读）。
- [ ] 9 个分类色均与卡片底（`secondaryGroupedBackground`）及底轨（`tertiaryGroupedBackground`）明显区分、不撞色。
- [ ] 同屏相邻的分类色可区分（如 Network 的 `green`/`blue`、图表前几位），且 Tools 8 色上白色图标清晰可读。
- [ ] 已运行 `validate-theme.mjs` 且无 FAIL。

## 已知未确认项

- `background` 在 Connections/连接页之外的其它非分组页或弹窗中是否复用，仍待补证。

## 知识源

- 完整配色逻辑、实测数据与透明度明细：[references/color-logic.md](references/color-logic.md)
- 机器可读结构约束：[references/theme-schema.json](references/theme-schema.json)

## 免责声明

本 Skill 为社区整理的非官方文档，与 Egern、Apple Inc. 均无隶属、赞助或背书关系。Egern、iOS、Apple 及相关名称为其各自权利人的商标。仓库内不含 Apple / Egern 私有素材；实机截图仅在本地留存，不随仓库分发。使用本 Skill 产生的主题由使用者自行承担兼容性与合规责任。
