# Egern Theme Studio

Egern Theme Studio 是一个纯前端、可离线运行的 Egern 主题配色工作台。它围绕 Egern 自定义主题的 **15 个颜色键**，提供三层编辑、深浅双模同步、iPhone 多页实机预览（4 个主标签页 + Connections 二级页）和基于 Material HCT 的智能配色生成，帮助你在导入 App 之前把主题调准。

> 本项目是非官方社区工具，与 Egern、Apple Inc. 均无隶属、赞助或背书关系。详见 [免责声明](#免责声明)。

![Egern Theme Studio 界面预览](docs/assets/studio-preview.png)

## 功能

- **15 键三层编辑**：按结构层（5）、控件层（1）、分类层（9）分组管理全部颜色键，支持逐键编辑、键名悬停提示与深浅同步。
- **结构跟随与深浅同步**：`background`（连接页底色）按深/浅分别提供「默认 / 同背景 / 同卡片 / 自定义」四态，`tabBarBackground`（底部导航栏）提供「跟随系统 / 自定义」二态；控件层 `accent` 与分类层 9 色支持开关或逐项深浅同步，另一档自动跟随。
- **像素校准 iPhone 多页预览**：内置 Analytics、Policies、Tools、Settings（含 Settings → Appearance）4 个主标签页，以及可从 Analytics 的 All / Active / Rule 卡片进入的 Connections 二级页；调整连接页底色 `background`（切换模式或取色）时也会自动联动打开该页，DNS 饼图扇区分隔线同样跟随 `background`。整体按 `402 × 874 pt` 逻辑画布等比缩放，支持三栏工作台与移动端单舞台浮层自适应切换。
- **HCT 配色生成器**：基于 `@material/material-color-utilities`，提供「按语义」（不设基准色，保持红/绿等 9 个分类色语义，支持 4 种风格）与「自定义」（以基准色为源色，提供 8 种 Material 3 动态方案 + 同色系及对比度等级）两套模式，配合明度/饱和度微调与 3×3 分类色块锁定，生成与还原默认均严格遵循颜色编辑器的深浅同步状态。
- **粘贴导入与导出 JSON**：严格校验 15 键结构、HEX 格式与 `null` 规则；一键复制可直接粘贴回 Egern 的主题 JSON。
- **撤销 / 重做与本地自动保存**：最多 80 步历史，主题自动保存在浏览器 `localStorage`。

## 使用方式

构建产物是单个自包含 HTML 文件：

```
studio/dist/index.html
```

直接双击用浏览器打开即可使用，全程无网络请求。若在 macOS / iOS 的 Safari 中通过 `file://` 打开，受浏览器安全策略影响：

- 剪贴板 API 可能不可用，工作台会自动回退到隐藏 `textarea` + `execCommand('copy')`。
- 若复制仍被拦截，可改用本地静态服务器打开（例如 `pnpm --dir studio preview`）。
- 隐私模式下 `localStorage` 可能被禁用，自动保存会失效，但预览与导出仍可正常使用。

## 配色逻辑 Skill

仓库附带 [`skills/egern-theme-design`](skills/egern-theme-design/SKILL.md)，把 15 键配色逻辑沉淀为可分发的知识源，适合人或 Agent 在生成 / 审查主题时复用。

- [`SKILL.md`](skills/egern-theme-design/SKILL.md)：适用范围、15 键输出契约、`5 + 1 + 9` 模型、UI 层级与固定文字落点、固定映射、iOS 固定文字与分割线红线、校验命令与自检清单。
- [`references/color-logic.md`](skills/egern-theme-design/references/color-logic.md)：完整配色逻辑与实测数据（唯一知识源）。
- [`references/theme-schema.json`](skills/egern-theme-design/references/theme-schema.json)：Draft 2020-12 JSON Schema。
- [`examples/untitled.json`](skills/egern-theme-design/examples/untitled.json)：标准 15 键合法示例。

校验任意主题 JSON：

```bash
node skills/egern-theme-design/scripts/validate-theme.mjs path/to/theme.json
```

脚本零外部依赖，校验 JSON 合法性、15 键完整性、无多余键、HEX 格式、`null` 规则，并计算浅 / 深结构层与 `accent` 的 WCAG 对比度；结构错误或以低于 3.0:1 的对比度失败时返回 exit 1。

## 本地开发

需要 Node.js >= 20 与 pnpm 9。

```bash
pnpm --dir studio install
pnpm --dir studio dev
pnpm --dir studio build
```

构建产物输出到 `studio/dist/index.html`。仓库不提交 `node_modules/`，依赖版本以 `studio/pnpm-lock.yaml` 为准。

## 目录结构

```
.
├── studio/                  # Vite + React + TypeScript 工作台
│   ├── src/                 # 组件、主题模型、配色生成器与样式
│   ├── index.html           # 开发入口（含内联 favicon 与元信息）
│   └── dist/index.html      # 单文件离线构建产物
├── skills/egern-theme-design/
│   ├── SKILL.md
│   ├── references/
│   ├── examples/
│   └── scripts/validate-theme.mjs
├── .github/workflows/deploy-pages.yml
├── LICENSE
├── THIRD-PARTY-NOTICES.md
└── README.md
```

## 许可证

本项目以 [MIT License](LICENSE) 开源，Copyright (c) 2026 Bf0rest。

第三方依赖及其许可证见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## 免责声明

本项目为个人维护的非官方工具，不代表 Egern 或 Apple Inc.，也未获得其授权或背书。“Egern”“iOS”“Apple”“iPhone”等名称与商标归各自权利人所有。仓库中不包含 Apple 或 Egern 的私有素材；实机截图仅在本地留存，不随仓库分发。使用本项目生成的主题，其兼容性与合规性由使用者自行负责。
