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

完整 JSON Schema 见 [references/theme-schema.json](references/theme-schema.json)，可运行示例见 [examples/untitled.json](examples/untitled.json)。

## 5 + 1 + 9 三层模型

15 个键不是 15 个独立颜色，而是三层复用：

| 层 | 键 | 职责 |
|---|---|---|
| 结构层（5） | `groupedBackground` `background` `secondaryGroupedBackground` `tertiaryGroupedBackground` `tabBarBackground` | 页面底、连接页底、卡片、内层/轨道、底栏 |
| 控件层（1） | `accent` | 按钮与导航栏图标（主按钮、浮动 `+`、底栏选中、测速图标、开关与设置页选中态） |
| 分类层（9） | `blue` `green` `orange` `purple` `red` `cyan` `indigo` `teal` `yellow` | 图表顺位循环 + 工具图标固定映射 |

`background` 的实测归属：Connections/连接页背景；入口为 All / Active / Rule 卡片，以及大饼/饼图分割线颜色。配色建议首选与卡片底色同步，次选与页面底色同步，或保留默认黑/白。

推荐设计顺序：先结构层 → 再 `accent` 与 `indigo`（拉开色相/明度）→ 最后补齐其余分类色。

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

### `indigo` 的特殊结构绑定

- Analytics 规则环进度弧与未填充底轨。
- Policies 当前选中节点药丸底。
- MITM 图标。

除上述固定位外，其余 8 个分类色在图表中主要顺位复用。

## iOS 固定文字与分割线红线

以下元素由 iOS 系统接管，**不会**随自定义背景自动反色：

- 一级文本：浅色固定 `#000000`，深色固定 `#FFFFFF`。
- 分组小标题 / 次要值：系统 `secondaryLabel` 半透明叠加（浅色约 60% `rgb(60,60,67)`，深色约 60% `rgb(235,235,245)`）。
- 分组列表分割线：浅色约 `#E7E7E8`，深色约 `#38383A`；Egern 15 键无 `separator` 键，不可单独改色。

结构层必须遵守可读明度窗：

- 浅色结构层：高明度、极低饱和度，保证纯黑主字可读。
- 深色结构层：低明度、极低饱和度，保证纯白主字可读。
- 卡片底色不要贴近分割线亮度，否则原生列表分割线会隐形。
- 禁止因为命名为 `background` / `surface` 就填入高饱和彩色。

## 透明度系数速查

| 渲染层 | 不透明度 / 效果 |
|---|---|
| 实色层（工具图标、上传/下载圆标、测速图标） | 100% |
| 图表柔化层（Policy/Hostname/DNS/Rule 弧） | 约 90%–92% 叠卡片底 |
| 选中填充层（Policies 选中药丸，`indigo`） | 深约 35% / 浅约 25%–27% 叠卡片底 |
| 轨道底色层（Rule 圆环底轨，`indigo`） | 深约 20% / 浅约 12%–15% 叠卡片底 |
| 面积渐变层（Network 曲线下填充） | 描边实色 + 向下透明 |
| iOS 27 Liquid Glass（`Stop` 胶囊、悬浮底栏） | 材质折射 + 轻微明度偏移 |

预览或压测低对比主题时，必须把上述混合层计算在内，不要只用原始 HEX 判断可见性。

## 生成 / 审查工作流

1. **确定基调**：选取一个主色作为 `accent` 种子，明确浅/深双模目标。
2. **先做结构层**：从白/浅灰与黑/深灰出发，保持低饱和；验证黑/白文字对比度。
3. **定 `accent` 与 `indigo`**：二者拉开色相或明度，避免按钮、底栏选中、规则环撞色。
4. **补齐 9 个分类色**：彼此可区分、饱和度克制；`indigo` 保持固定位语义。
5. **检查固定映射**：Tools 8 图标、Network 上传/下载、图表循环顺序。
6. **应用透明度系数**：对叠加层做可见性预判。
7. **输出 JSON**：严格 15 键，保留 `light` / `dark`，`tabBarBackground` 可为 `null`。
8. **运行校验**：结构与对比度全部通过后再交付。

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
- [ ] `accent` 对白色前景可读（按钮/底栏）。
- [ ] `accent` 与 `indigo` 可区分。
  - 说明：`examples/untitled.json` 为 Egern 原生默认模板，允许 `accent == indigo`；新建主题仍建议区分。
- [ ] 卡片底未贴近系统分割线亮度。
- [ ] 9 个分类色彼此可区分且不过度饱和。
- [ ] 固定映射（Tools / Network / 循环顺序）未被破坏。
- [ ] 已运行 `validate-theme.mjs` 且无 FAIL。

## 已知未确认项

- `yellow` 是否为分类循环第 9 位：逻辑推断，尚缺 ≥9 个分类同屏的实机证据。
- `background` 在 Connections/连接页之外的其它非分组页或弹窗中是否复用，仍待补证。
- `tabBarBackground` 填入实色后在 iOS 27 Liquid Glass 底栏上的叠加表现。
- 自定义彩色 `secondaryGroupedBackground` 下分割线是半透明混合还是不透明实色。
- 拆分 `accent` 与 `indigo` 后，设置页选中对勾与 `Add Custom Theme` 是否严格跟随 `accent`。

## 知识源

- 完整配色逻辑、实测数据与透明度明细：[references/color-logic.md](references/color-logic.md)
- 机器可读结构约束：[references/theme-schema.json](references/theme-schema.json)

## 免责声明

本 Skill 为社区整理的非官方文档，与 Egern、Apple Inc. 均无隶属、赞助或背书关系。Egern、iOS、Apple 及相关名称为其各自权利人的商标。仓库内不含 Apple / Egern 私有素材；实机截图仅在本地留存，不随仓库分发。使用本 Skill 产生的主题由使用者自行承担兼容性与合规责任。
