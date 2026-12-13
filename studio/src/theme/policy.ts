/**
 * 配色策略表（唯一事实源）
 *
 * 全部阈值、窗口、随机幅度集中在这里；generator.ts 只读不写。
 * 每一项都对应 scripts/color-audit 里的一条探针与验收线，改动前先查：
 * 1) 表里有没有方向相反的项（例如"抬高白图标对比"和"拉宽明度窗口"互斥）；
 * 2) 改完跑 `pnpm audit:color` 与 `snapshot.mjs` 前后对比。
 *
 * 数值来源：2026-12 的材质实测（Tools 图标 56pt 方块 + 30pt 白图标、tag 13pt semibold）
 * 与 `skills/egern-theme-design/references/color-logic.md` 的渲染口径。
 */
export const PALETTE_POLICY = {
  /** 对比度门槛（WCAG 比值；APCA 等价见 color-logic.md 与审计 README） */
  contrast: {
    /** 分类色 vs 卡片底：图表条是最大面积用法 */
    card: { light: 3.8, dark: 4.5 },
    /** 连接页 tag 小字：实色文字落在同色 12%（浅）/20%（深）的底上 */
    tag: { light: 3.5, dark: 3.0 },
    /** Tools 页白色实心图标（深色档；浅色档不单独设，靠明度窗口兜） */
    iconDark: 2.2,
    /** 分类色在 tertiary 轨道上的可见度 */
    barOnTertiary: 3.05,
  },

  /** 明度（HCT tone）窗口 */
  tone: {
    /** mood 给的 targetTone 落在这个历史区间里，映射到实际窗口时按比例 */
    legacySpan: {
      dark: { lo: 55, hi: 61.5 },
      light: { lo: 30, hi: 49.5 },
    },
    /** 单张盘的明度阶梯最大高度（再宽就不像"同层级的类别色"） */
    windowMaxSpan: { dark: 17, light: 30 },
    /** 每轮在窗口里挑的子窗口宽度：越窄盘间整体轻重差异越大 */
    subWindowWidth: { dark: 6, light: 9 },
  },

  /** 表面层与结构桥接位的可视性边界 */
  surface: {
    /** iOS 固定二级灰字 rgba(235,235,245,0.60) / rgba(60,60,67,0.60) 相对页底/卡片底的最小对比度 */
    secondaryLabelMin: { dark: 4.4, light: 3.0 },
    /** 页面底（groupedBackground）与卡片底（secondaryGroupedBackground）的最小 HCT 明度差，防卡片融入背景 */
    pageCardToneGapMin: { dark: 3.5, light: 4.0 },
    /** Policies 选中节点药丸（indigo 35% 深 / 26% 浅叠卡片）上一级黑白字的最小对比度 */
    indigoPillTextMin: 4.5,
    /** 深色中暗有色底安全区（页 tone 10–18、彩度 15–32，卡片避开 #38383A ≈ tone 23 分割线） */
    darkTintedPage: {
      tone: [10, 18] as const,
      chroma: [15, 32] as const,
      cardMaxTone: 18,
    },
    /** 浅色主力页底（浅灰/淡彩雾底 + 纯白/暖白卡片，保证二级字 ≥ 3.0:1 且不刺眼） */
    lightPage: {
      tone: [89, 95] as const,
      chroma: [0, 16] as const,
    },
    /** 浅色玻璃底收敛区（告别旧版 tone 66–80 / chroma 44–76 的刺眼荧光壁纸） */
    vividGlassLight: {
      tone: [88, 93] as const,
      chroma: [14, 24] as const,
    },
  },

  /** 浅色卡片底：只准是"纸/白"，不允许承载色相 */
  lightCard: {
    /** 暖黄/橄榄段（最容易读成"屏幕老化"） */
    warmHueRange: [20, 148] as const,
    maxChromaWarm: 0.15,
    maxChromaCool: 0.25,
    /** 生成后 RGB 通道差超过这个值直接中和（HCT chroma 在 tone≥96 不可靠） */
    maxRgbSpread: 4,
    /** 玻璃档允许保留一点染色 */
    glassMaxRgbSpread: 6,
    /** 雾纸档的暖白卡片底（唯一带温度的档，实机已确认可接受） */
    warmHex: '#FFFDFB',
    /** 各结构层档传给 formatLightCardHctHex 的上限 */
    maxChromaByStyle: {
      standard: 0.25,
      softMist: 0.25,
      deepTinted: 0.25,
      highContrast: 0.2,
      vividGlass: 0.5,
    },
  },

  /** 一键配色（roll）的变异幅度 */
  roll: {
    /** 语义类：彩度包络系数区间（色相不动） */
    semanticChromaEnvelope: [0.78, 1.12] as const,
    /** 面板「换一批」用的更宽彩度包络（roll 侧保持上面的窄区间） */
    panelChromaEnvelope: [0.62, 1.28] as const,
    /** 语义类：非锚走廊每轮整体平移的幅度（±值，走廊间隙最小的 5° 决定上限） */
    semanticZoneShift: 10,
    /** 语义锚：这两条走廊不参与平移 */
    semanticAnchorKeys: ['red', 'green'] as const,
    /** curated / 工业 / 蓝图 色组的整体旋转幅度（±） */
    fixedGroupRotation: 28,
    /** 双模联动：浅色结构面彩度 = 深色同键彩度 × 系数，并封顶 */
    dualMode: {
      lightChromaFromDark: 0.38,
      lightChromaCap: 14,
      softMistFactor: 0.45,
      softMistCap: 12,
    },
  },

  /** ΔE 去重护栏：相邻（策略条/饼图邻接）与全盘最小距离 */
  distinctness: {
    panel: {
      adjacent: { default: 13, mono: 9 },
      pair: { default: 9, mono: 6.5 },
    },
    roll: {
      adjacent: { default: 12, mono: 7 },
      /** 单色系盘内 9 色同族，pair 门槛提到 6.5：低于此值肉眼已难分（实测 worst 5.0） */
      pair: { default: 9, mono: 6.5 },
      /** 浅色档略微提高相邻门槛（浅底上更难分辨） */
      adjacentLight: 13,
      adjacentLightMono: 8,
      pairLight: 9,
    },
    /** 候选扰动步长（护栏只在必要时按这个顺序挪） */
    steps: {
      hueSemantic: [0, 6, -6, 12, -12] as const,
      hueFree: [0, 12, -12, 24, -24, 36, -36, 48, -48, 64, -64] as const,
      toneDark: [0, -4, 4, -8, 8, 12] as const,
      toneLight: [0, -6, 6, -12, 12, -18] as const,
      chromaMono: [0, 12, -10, 22] as const,
      chromaFree: [0, 14, -14, 24] as const,
    },
  },
} as const;

export type PalettePolicy = typeof PALETTE_POLICY;
