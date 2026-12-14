import { Lock, Redo2, Shuffle, Undo2 } from 'lucide-react';
import { contrastInk } from '../lib/color';
import { cn } from '../lib/utils';
import type {
  CategoryKey,
  Mode,
  ThemeLocks,
  ThemeState,
} from '../theme/model';
import { CATEGORY_KEYS } from '../theme/model';
import type {
  CustomSemanticLockKey,
  PaletteIntensity,
  PaletteStrategy,
  SeedSource,
  SurfaceStyle,
} from '../theme/generator';
import {
  generatePalette,
  pickDistinctPanelVariation,
  stripStructure,
} from '../theme/generator';
import type { GenerateInput, SlotAnchors } from '../theme/generator';
import { resolveSolveContext } from '../theme/solverContext';
import { ColorPickerPopover } from './ColorPickerPopover';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Label } from './ui/label';
import { RadioGroup, RadioGroupItem } from './ui/radio-group';
import { ScrollArea } from './ui/scroll-area';
import { Separator } from './ui/separator';
import { Slider } from './ui/slider';
import { Switch } from './ui/switch';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from './ui/tooltip';

export interface GeneratorControlsState {
  seedSource: SeedSource;
  customSeed: string | null;
  surfaceStyle: SurfaceStyle;
  paletteStrategy: PaletteStrategy;
  intensity: PaletteIntensity;
  syncAccent: boolean;
  lockRedSemantic: boolean;
  lockGreenSemantic: boolean;
  lightnessShift: number;
  chromaShift: number;
  variation: number;
}

export function createDefaultGeneratorControls(): GeneratorControlsState {
  return {
    seedSource: 'custom',
    customSeed: null,
    surfaceStyle: 'keep',
    paletteStrategy: 'semantic',
    intensity: 'balanced',
    syncAccent: false,
    lockRedSemantic: false,
    lockGreenSemantic: false,
    lightnessShift: 0,
    chromaShift: 0,
    variation: 0,
  };
}

interface GeneratorPanelProps {
  theme: ThemeState;
  previewTheme?: ThemeState;
  mode: Mode;
  locks: ThemeLocks;
  controls: GeneratorControlsState;
  canUndo: boolean;
  canRedo: boolean;
  hideHeader?: boolean;
  /** roll 的实际色锚点：策略/浓淡未改时用它复现首帧 */
  slotAnchors?: SlotAnchors | null;
  onChangeControls: (patch: Partial<GeneratorControlsState>) => void;
  onPreview?: (updates: ReturnType<typeof generatePalette> | null) => void;
  onApply: (updates: ReturnType<typeof generatePalette>) => void;
  onToggleLock: (key: CategoryKey) => void;
  onUnlockAll: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToast: (message: string) => void;
}

const SEED_SOURCE_OPTIONS: ReadonlyArray<{
  value: SeedSource;
  label: string;
}> = [
  { value: 'custom', label: '自由选色' },
  { value: 'background', label: '跟随背景' },
];

const SURFACE_STYLE_OPTIONS: ReadonlyArray<{
  value: SurfaceStyle;
  label: string;
  hint: string;
}> = [
  {
    value: 'keep',
    label: '保持底色',
    hint: '仅调整分类色与主色，不改动现有背景与卡片底色',
  },
  {
    value: 'highContrast',
    label: '极简反差',
    hint: '深色极暗 OLED / 浅色莫兰迪石页与纯白卡片',
  },
  {
    value: 'standard',
    label: '标准微染',
    hint: '基于主色相派生轻微色偏的深浅层级底面',
  },
  {
    value: 'softMist',
    label: '柔和雾纸',
    hint: '低彩度雾灰与暖白纸面质感的舒缓底面',
  },
  {
    value: 'deepTinted',
    label: '深邃有色',
    hint: '深色中暗有色底 / 浅色中浅莫兰迪彩底与柔白纸卡',
  },
  {
    value: 'vividGlass',
    label: '鲜艳玻璃',
    hint: '深色彩色玻璃与浅色淡彩雾玻璃通透层次',
  },
];

const PALETTE_STRATEGY_OPTIONS: ReadonlyArray<{
  value: PaletteStrategy;
  label: string;
  hint: string;
}> = [
  {
    value: 'semantic',
    label: '语义自然',
    hint: '保留 9 个分类各自色名语义并融入当前主色氛围',
  },
  {
    value: 'chromaticMono',
    label: '同色系',
    hint: '围绕主色相展开单色明暗与彩度层次',
  },
  {
    value: 'industrial',
    label: '低彩工业',
    hint: '围绕主色相展开克制低彩度的金属工业层次',
  },
  {
    value: 'duoAccent',
    label: '双极撞色',
    hint: '主色与对冲副色构成双极撞色聚焦层次',
  },
  {
    value: 'focalPop',
    label: '焦点跳色',
    hint: '6 格克制锚色托起 3 格高饱和焦点跳色',
  },
  {
    value: 'analogous',
    label: '邻近色',
    hint: '基于 HCT 色温提纯展开鲜艳通透的邻近和谐色盘',
  },
  {
    value: 'triadic',
    label: '三色均衡',
    hint: 'Itten 120° 等距三色轮均衡搭配',
  },
  {
    value: 'splitComplementary',
    label: '分裂互补',
    hint: 'Itten ±150° 柔和对比撞色',
  },
  {
    value: 'warmCool',
    label: '冷暖对冲',
    hint: '冷底暖前景或暖底冷前景的电影感撞色',
  },
  {
    value: 'multiCluster',
    label: '多簇分布',
    hint: '240° 非均匀多簇分布并保留留白呼吸感',
  },
  {
    value: 'poline',
    label: '极坐标',
    hint: 'Poline 极坐标锚点平滑曲线插值',
  },
  {
    value: 'colorblind',
    label: '色盲友好',
    hint: 'Okabe-Ito 色觉无障碍高辨识语义色盘',
  },
];

const INTENSITY_OPTIONS: ReadonlyArray<{
  value: PaletteIntensity;
  label: string;
}> = [
  { value: 'soft', label: '柔和' },
  { value: 'balanced', label: '均衡' },
  { value: 'vivid', label: '鲜艳' },
];

const MODE_TEXT: Record<Mode, string> = { light: '浅色', dark: '深色' };

export function GeneratorPanel({
  theme,
  previewTheme,
  mode,
  locks,
  controls,
  canUndo,
  canRedo,
  hideHeader = false,
  slotAnchors,
  onChangeControls,
  onPreview,
  onApply,
  onToggleLock,
  onUnlockAll,
  onUndo,
  onRedo,
  onToast,
}: GeneratorPanelProps) {
  const {
    seedSource,
    customSeed,
    surfaceStyle,
    paletteStrategy,
    intensity,
    syncAccent,
    lockRedSemantic,
    lockGreenSemantic,
    lightnessShift,
    chromaShift,
    variation,
  } = controls;
  const seedSourceValue: SeedSource = seedSource;

  const displayTheme = previewTheme ?? theme;
  const accentFallback =
    theme.colors.accent[mode] ?? theme.colors.indigo[mode] ?? '#5956EB';
  const resolvedSeed = customSeed ?? accentFallback;
  const indigoHex =
    displayTheme.colors.indigo[mode] ?? displayTheme.colors.accent[mode] ?? '#5956EB';
  const lockedCount = CATEGORY_KEYS.filter((key) => locks[key]).length;
  const isSemanticStrategy =
    paletteStrategy === 'semantic' || paletteStrategy === 'colorblind';

  type PaletteOverrides = {
    seedSource?: SeedSource;
    seedHex?: string;
    surfaceStyle?: SurfaceStyle;
    paletteStrategy?: PaletteStrategy;
    intensity?: PaletteIntensity;
    syncAccent?: boolean;
    preserveSurfaces?: boolean;
    preserveCategories?: boolean;
    lockRedSemantic?: boolean;
    lockGreenSemantic?: boolean;
    lightnessShift?: number;
    chromaShift?: number;
    variation?: number;
  };

  const buildGenerateInput = (
    overrides: PaletteOverrides,
  ): Omit<GenerateInput, 'variation'> => {
    const resolvedSeedSource = overrides.seedSource ?? seedSourceValue;
    const resolvedSeedHex = overrides.seedHex ?? resolvedSeed;
    const resolvedSurfaceStyle = overrides.surfaceStyle ?? surfaceStyle;
    const resolvedPaletteStrategy = overrides.paletteStrategy ?? paletteStrategy;
    const resolvedIntensity = overrides.intensity ?? intensity;
    const resolvedSyncAccent = overrides.syncAccent ?? syncAccent;
    const resolvedLockRed = overrides.lockRedSemantic ?? lockRedSemantic;
    const resolvedLockGreen = overrides.lockGreenSemantic ?? lockGreenSemantic;

    const semanticLockKeys: CustomSemanticLockKey[] = [];
    if (
      resolvedPaletteStrategy !== 'semantic' &&
      resolvedPaletteStrategy !== 'colorblind'
    ) {
      if (resolvedLockRed) semanticLockKeys.push('red');
      if (resolvedLockGreen) semanticLockKeys.push('green');
    }

    // 锚点是否还有效由 solverContext 判定：表面被手改过就退回按当前表面重解
    const solve = resolveSolveContext({
      colors: theme.colors,
      mode,
      anchors: slotAnchors ?? null,
      recipeSeedHex: resolvedSeedSource === 'custom' ? resolvedSeedHex : null,
    });

    return {
      theme,
      mode,
      seedSource: resolvedSeedSource,
      seedHex: resolvedSeedHex,
      surfaceStyle: resolvedSurfaceStyle,
      paletteStrategy: resolvedPaletteStrategy,
      intensity: resolvedIntensity,
      syncAccent: resolvedSyncAccent,
      preserveSurfaces: overrides.preserveSurfaces ?? false,
      preserveCategories: overrides.preserveCategories ?? false,
      semanticLockKeys,
      lightnessShift: overrides.lightnessShift ?? lightnessShift,
      chromaShift: overrides.chromaShift ?? chromaShift,
      locks,
      slotAnchors: solve.anchors ?? undefined,
    };
  };

  const computePalette = (overrides: PaletteOverrides) => {
    const updates = generatePalette({
      ...buildGenerateInput(overrides),
      variation: overrides.variation ?? variation,
    });

    // 只有「结构层」控件能写表面：其余动作一律裁回分类色 + accent
    return (overrides.preserveSurfaces ?? false)
      ? stripStructure(updates)
      : updates;
  };

  const applyPalette = (overrides: PaletteOverrides) => {
    const scoped = computePalette(overrides);
    onPreview?.(null);

    if (Object.keys(scoped).length === 0) {
      onToast('没有可更新的配色，请先解锁');
      return;
    }

    onApply(scoped);
  };

  const handleRoll = () => {
    const baseInput = buildGenerateInput({ preserveSurfaces: true });
    const { variation: nextVariation, updates } = pickDistinctPanelVariation({
      ...baseInput,
      slotAnchors: undefined,
    });
    onChangeControls({ variation: nextVariation });
    const scoped = stripStructure(updates);
    onPreview?.(null);

    if (Object.keys(scoped).length === 0) {
      onToast('没有可更新的配色，请先解锁');
      return;
    }

    onApply(scoped);
  };

  const rollHint = '按当前配置换一批分类色';

  return (
    <section className="side-panel generator-panel" aria-label="配色生成器">
      {!hideHeader ? (
        <header className="panel-head">
          <div className="panel-head-left">
            <h2 className="panel-title">配色生成器</h2>
            <Badge variant="secondary">{MODE_TEXT[mode]}</Badge>
          </div>
        </header>
      ) : null}

      <ScrollArea className="min-h-0 flex-1" type="hover">
        <div className="gen-body">
          <section className="gen-section" aria-label="主色相">
            <div className="gen-row-between">
              <span className="text-sm font-semibold text-foreground">
                主色相
              </span>
            </div>
            <Tabs
              value={seedSourceValue}
              onValueChange={(value) => {
                const next = value as SeedSource;
                if (next === 'background') {
                  // 种子来源只决定"主色相从哪来"，不该顺手改结构层；
                  // variation 归零，保证来回切同一个来源得到同一套色
                  onChangeControls({ seedSource: next, variation: 0 });
                  applyPalette({
                    seedSource: next,
                    preserveSurfaces: true,
                    variation: 0,
                  });
                  return;
                }
                onChangeControls(
                  customSeed === null
                    ? { seedSource: 'custom', customSeed: resolvedSeed, variation: 0 }
                    : { seedSource: 'custom', variation: 0 },
                );
                applyPalette({
                  seedSource: 'custom',
                  seedHex: resolvedSeed,
                  preserveSurfaces: true,
                  variation: 0,
                });
              }}
              className="gap-0"
            >
              <TabsList className="grid h-8 w-full grid-cols-2">
                {SEED_SOURCE_OPTIONS.map((option) => (
                  <TabsTrigger
                    key={option.value}
                    value={option.value}
                    className="px-1 text-[11px]"
                  >
                    {option.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>

            {seedSource === 'custom' ? (
              <div className="seed-block">
                <ColorPickerPopover
                  variant="seed"
                  value={resolvedSeed}
                  fallback={accentFallback}
                  label="主色相"
                  onChange={(nextSeed) => {
                    onChangeControls({ customSeed: nextSeed, variation: 0 });
                    applyPalette({
                      seedSource: 'custom',
                      seedHex: nextSeed,
                      preserveSurfaces: true,
                      variation: 0,
                    });
                  }}
                />
              </div>
            ) : null}
          </section>

          <Separator />

          <section className="gen-section" aria-label="结构层">
            <div className="gen-row-between">
              <span className="text-sm font-semibold text-foreground">
                结构层
              </span>
              <span className="gen-sub-hint">背景 · 卡片 · 轨道</span>
            </div>
            <RadioGroup
              value={surfaceStyle}
              onValueChange={(value) => {
                const next = value as SurfaceStyle;
                if (next === 'keep') {
                  onChangeControls({ surfaceStyle: next });
                  return;
                }
                if (seedSource === 'background') {
                  const currentBg =
                    theme.colors.groupedBackground[mode] ??
                    theme.colors.secondaryGroupedBackground[mode] ??
                    resolvedSeed;
                  onChangeControls({
                    seedSource: 'custom',
                    customSeed: currentBg,
                    surfaceStyle: next,
                  });
                  applyPalette({
                    seedSource: 'custom',
                    seedHex: currentBg,
                    surfaceStyle: next,
                    preserveSurfaces: false,
                    preserveCategories: true,
                  });
                  return;
                }
                onChangeControls({ surfaceStyle: next });
                applyPalette({
                  surfaceStyle: next,
                  preserveSurfaces: false,
                  preserveCategories: true,
                });
              }}
              className="grid grid-cols-3 gap-2"
            >
              {SURFACE_STYLE_OPTIONS.map((option) => {
                const id = `surface-style-${option.value}`;
                const checked = surfaceStyle === option.value;
                return (
                  <div key={option.value} className="relative">
                    <RadioGroupItem
                      id={id}
                      value={option.value}
                      className="peer sr-only"
                    />
                    <Label
                      htmlFor={id}
                      title={option.hint}
                      className={cn(
                        'flex h-9 w-full cursor-pointer items-center justify-center rounded-md border px-2 text-center text-xs font-medium whitespace-nowrap transition-colors',
                        checked
                          ? 'border-primary/70 bg-primary/12 text-primary hover:bg-primary/18'
                          : 'border-border bg-muted/40 text-muted-foreground hover:bg-accent hover:text-foreground',
                      )}
                    >
                      {option.label}
                    </Label>
                  </div>
                );
              })}
            </RadioGroup>
          </section>

          <Separator />

          <section className="gen-section" aria-label="分类色">
            <div className="gen-row-between">
              <span className="text-sm font-semibold text-foreground">
                分类色
              </span>
            </div>

            <div className="flex flex-col gap-3">
              <div className="gen-section">
                <span className="gen-label">配色算法</span>
                <RadioGroup
                  value={paletteStrategy}
                  onValueChange={(value) => {
                    const next = value as PaletteStrategy;
                    onChangeControls({ paletteStrategy: next, variation: 0 });
                    applyPalette({
                      paletteStrategy: next,
                      preserveSurfaces: true,
                      variation: 0,
                    });
                  }}
                  className="grid grid-cols-3 gap-2"
                >
                  {PALETTE_STRATEGY_OPTIONS.map((option) => {
                    const id = `palette-strategy-${option.value}`;
                    const checked = paletteStrategy === option.value;
                    return (
                      <div key={option.value} className="relative">
                        <RadioGroupItem
                          id={id}
                          value={option.value}
                          className="peer sr-only"
                        />
                        <Label
                          htmlFor={id}
                          title={option.hint}
                          className={cn(
                            'flex h-9 w-full cursor-pointer items-center justify-center rounded-md border px-2 text-center text-xs font-medium whitespace-nowrap transition-colors',
                            checked
                              ? 'border-primary/70 bg-primary/12 text-primary hover:bg-primary/18'
                              : 'border-border bg-muted/40 text-muted-foreground hover:bg-accent hover:text-foreground',
                          )}
                        >
                          {option.label}
                        </Label>
                      </div>
                    );
                  })}
                </RadioGroup>
              </div>

              <div className="gen-section">
                <span className="gen-label">氛围浓淡</span>
                <Tabs
                  value={intensity}
                  onValueChange={(value) => {
                    const next = value as PaletteIntensity;
                    onChangeControls({ intensity: next, variation: 0 });
                    applyPalette({
                      intensity: next,
                      preserveSurfaces: true,
                      variation: 0,
                    });
                  }}
                  className="gap-0"
                >
                  <TabsList className="grid h-8 w-full grid-cols-3">
                    {INTENSITY_OPTIONS.map((option) => (
                      <TabsTrigger key={option.value} value={option.value}>
                        {option.label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              </div>

              <div className="gen-sliders">
                <div className="gen-slider-row">
                  <span className="gen-slider-meta">
                    <span className="gen-label">明度（深浅）</span>
                    <span className="gen-slider-val tabular">
                      {lightnessShift > 0 ? `+${lightnessShift}` : lightnessShift}
                    </span>
                  </span>
                  <Slider
                    thumbOnly
                    min={-15}
                    max={15}
                    step={1}
                    value={[lightnessShift]}
                    aria-label="明度微调"
                    onValueChange={(next) => {
                      if (typeof next[0] === 'number') {
                        onChangeControls({ lightnessShift: next[0] });
                        const preview = computePalette({
                          lightnessShift: next[0],
                          preserveSurfaces: true,
                        });
                        onPreview?.(
                          Object.keys(preview).length > 0 ? preview : null,
                        );
                      }
                    }}
                    onValueCommit={(next) => {
                      if (typeof next[0] === 'number') {
                        applyPalette({
                          lightnessShift: next[0],
                          preserveSurfaces: true,
                        });
                      }
                    }}
                  />
                </div>

                <div className="gen-slider-row">
                  <span className="gen-slider-meta">
                    <span className="gen-label">饱和度</span>
                    <span className="gen-slider-val tabular">
                      {chromaShift > 0 ? `+${chromaShift}%` : `${chromaShift}%`}
                    </span>
                  </span>
                  <Slider
                    thumbOnly
                    min={-40}
                    max={40}
                    step={5}
                    value={[chromaShift]}
                    aria-label="饱和度微调"
                    onValueChange={(next) => {
                      if (typeof next[0] === 'number') {
                        onChangeControls({ chromaShift: next[0] });
                        const preview = computePalette({
                          chromaShift: next[0],
                          preserveSurfaces: true,
                        });
                        onPreview?.(
                          Object.keys(preview).length > 0 ? preview : null,
                        );
                      }
                    }}
                    onValueCommit={(next) => {
                      if (typeof next[0] === 'number') {
                        applyPalette({
                          chromaShift: next[0],
                          preserveSurfaces: true,
                        });
                      }
                    }}
                  />
                </div>
              </div>

              <label
                htmlFor="generator-sync-accent"
                className="flex min-h-9 cursor-pointer items-center justify-between gap-3 rounded-md border border-border bg-muted/35 px-3 py-1.5 transition-colors hover:bg-muted/60"
              >
                <span className="text-xs font-medium text-foreground/85">
                  联动主色{' '}
                  <span className="font-mono text-muted-foreground">accent</span>
                </span>
                <Switch
                  id="generator-sync-accent"
                  checked={syncAccent}
                  onCheckedChange={(checked) => {
                    const next = checked === true;
                    onChangeControls({ syncAccent: next });
                    if (next) {
                      applyPalette({ syncAccent: true, preserveSurfaces: true });
                    }
                  }}
                />
              </label>

              {!isSemanticStrategy ? (
                <div className="gen-section">
                  <span className="gen-label">语义锁定</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        {
                          key: 'red',
                          dot: '#EF4444',
                          active: lockRedSemantic,
                          onToggle: () => {
                            const next = !lockRedSemantic;
                            onChangeControls({ lockRedSemantic: next });
                            applyPalette({
                              lockRedSemantic: next,
                              preserveSurfaces: true,
                            });
                          },
                        },
                        {
                          key: 'green',
                          dot: '#22C55E',
                          active: lockGreenSemantic,
                          onToggle: () => {
                            const next = !lockGreenSemantic;
                            onChangeControls({ lockGreenSemantic: next });
                            applyPalette({
                              lockGreenSemantic: next,
                              preserveSurfaces: true,
                            });
                          },
                        },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        aria-pressed={item.active}
                        onClick={item.onToggle}
                        className={cn(
                          'flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-md border px-2.5 text-xs font-medium transition-colors',
                          item.active
                            ? 'border-primary/70 bg-primary/12 text-primary hover:bg-primary/18'
                            : 'border-border bg-muted/40 text-muted-foreground hover:bg-accent hover:text-foreground',
                        )}
                      >
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ background: item.dot }}
                          aria-hidden="true"
                        />
                        <span className="font-mono">{item.key}</span>
                        {item.active ? (
                          <Lock
                            className="size-3 shrink-0"
                            strokeWidth={2.2}
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="gen-section">
                <div className="gen-row-between">
                  <span className="gen-label">
                    分类色卡 · 已锁 <span className="tabular">{lockedCount}/9</span>
                  </span>
                  {lockedCount > 0 ? (
                    <button
                      type="button"
                      onClick={onUnlockAll}
                      className="cursor-pointer text-xs font-medium text-primary transition-colors hover:text-primary/80 active:opacity-75"
                    >
                      全部解锁
                    </button>
                  ) : null}
                </div>
                <div
                  className="palette-strip"
                  aria-label="分类色卡（点击色块可锁定）"
                >
                  {CATEGORY_KEYS.map((key) => {
                    const color = displayTheme.colors[key][mode] ?? indigoHex;
                    const locked = locks[key];
                    return (
                      <Tooltip key={key}>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            className={`palette-row${locked ? ' is-locked' : ''}`}
                            style={{
                              background: color,
                              color: contrastInk(color),
                            }}
                            title={`${key} ${color}${locked ? ' · 已锁定（点击解锁）' : '（点击锁定）'}`}
                            aria-pressed={locked}
                            aria-label={`${locked ? '解锁' : '锁定'} ${key}`}
                            onClick={() => onToggleLock(key)}
                          >
                            <span className="palette-row-name">{key}</span>
                            {locked ? (
                              <span
                                className="palette-lock-badge"
                                aria-hidden="true"
                              >
                                <Lock className="size-3" strokeWidth={2.4} />
                              </span>
                            ) : null}
                            <span className="palette-row-hex tabular">
                              {color}
                            </span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {key} {color}
                          {locked ? ' · 已锁定（点击解锁）' : '（点击锁定）'}
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <Separator />

          {hideHeader ? (
            <Button
              type="button"
              size="sm"
              className="h-9 w-full"
              title={rollHint}
              onClick={handleRoll}
            >
              <Shuffle aria-hidden="true" />
              <span>换一批</span>
            </Button>
          ) : (
            <div className="grid grid-cols-[36px_minmax(0,1fr)_36px] gap-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={!canUndo}
                    onClick={onUndo}
                    aria-label="撤销"
                  >
                    <Undo2 size={16} aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>撤销 · Ctrl/Cmd + Z</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 w-full"
                    title={rollHint}
                    onClick={handleRoll}
                  >
                    <Shuffle aria-hidden="true" />
                    <span>换一批</span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{rollHint}</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={!canRedo}
                    onClick={onRedo}
                    aria-label="重做"
                  >
                    <Redo2 size={16} aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>重做 · Ctrl/Cmd + Shift + Z</TooltipContent>
              </Tooltip>
            </div>
          )}
        </div>
      </ScrollArea>
    </section>
  );
}
