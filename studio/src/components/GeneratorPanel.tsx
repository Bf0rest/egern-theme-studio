import { useEffect, useState } from 'react';
import { Lock, Redo2, Shuffle, Undo2 } from 'lucide-react';
import { contrastInk } from '../lib/color';
import { cn } from '../lib/utils';
import type {
  CategoryKey,
  Mode,
  SurfaceAnchorKey,
  ThemeLocks,
  ThemeState,
} from '../theme/model';
import {
  CATEGORY_KEYS,
  NON_STRUCTURE_KEYS,
  SURFACE_ANCHOR_KEYS,
} from '../theme/model';
import type {
  CustomSemanticLockKey,
  GeneratorAnchor,
  GeneratorStrategy,
  MaterialContrastLevel,
  MaterialSchemeVariant,
  SemanticStyle,
} from '../theme/generator';
import { generatePalette } from '../theme/generator';
import { ColorPickerPopover } from './ColorPickerPopover';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Label } from './ui/label';
import { RadioGroup, RadioGroupItem } from './ui/radio-group';
import { ScrollArea } from './ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { Slider } from './ui/slider';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from './ui/tooltip';

interface GeneratorPanelProps {
  theme: ThemeState;
  mode: Mode;
  locks: ThemeLocks;
  canUndo: boolean;
  canRedo: boolean;
  resetNonce: number;
  hideHeader?: boolean;
  onApply: (updates: ReturnType<typeof generatePalette>) => void;
  onToggleLock: (key: CategoryKey) => void;
  onUnlockAll: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToast: (message: string) => void;
}

const STRATEGY_OPTIONS: ReadonlyArray<{
  value: GeneratorStrategy;
  label: string;
}> = [
  { value: 'semantic', label: '按语义' },
  { value: 'custom', label: '自定义' },
];

const SEMANTIC_STYLE_OPTIONS: ReadonlyArray<{
  value: SemanticStyle;
  label: string;
}> = [
  { value: 'balanced', label: '均衡' },
  { value: 'soft', label: '柔和' },
  { value: 'vivid', label: '鲜明' },
  { value: 'colorblind', label: '色盲' },
];

const MATERIAL_SCHEME_OPTIONS: ReadonlyArray<{
  value: MaterialSchemeVariant;
  label: string;
  hint: string;
}> = [
  { value: 'tonalSpot', label: '色调点', hint: 'Material 3 动态均衡配色（Tonal Spot / Vibrant）' },
  { value: 'expressive', label: '表现力', hint: 'Material 3 跨色相大胆搭配（Expressive）' },
  { value: 'content', label: '邻近原色', hint: 'Material 3 温度邻近色（Content / Fidelity）' },
  { value: 'rainbow', label: '彩虹', hint: 'Material 3 活泼多色组合（Rainbow / Fruit Salad）' },
  { value: 'neutral', label: '中性', hint: 'Material 3 低彩度高级灰调（Neutral）' },
  { value: 'monochromatic', label: '同色系', hint: '基于基准色展开同色系深浅色阶' },
  { value: 'triadic', label: '三色均衡', hint: 'Itten 120° 等距三色轮（Triadic）' },
  { value: 'splitComplementary', label: '分裂互补', hint: 'Itten ±150° 柔和撞色（Split-Complementary）' },
  { value: 'poline', label: '极坐标', hint: 'Poline 极坐标锚点平滑曲线插值' },
];

const CONTRAST_OPTIONS: ReadonlyArray<{
  value: MaterialContrastLevel;
  label: string;
  ratio: string;
}> = [
  { value: 0, label: '标准', ratio: '4.5:1' },
  { value: 0.5, label: '中', ratio: '6.0:1' },
  { value: 1, label: '高', ratio: '7.5:1' },
];

const MODE_TEXT: Record<Mode, string> = { light: '浅色', dark: '深色' };

const ANCHOR_LABELS: Record<string, string> = {
  groupedBackground: '背景颜色',
  secondaryGroupedBackground: '卡片底色',
  tertiaryGroupedBackground: '轨道与内格',
  seed: '自定义主色',
  accent: 'accent（按钮强调）',
  blue: 'blue 蓝色',
  green: 'green 绿色',
  orange: 'orange 橙色',
  purple: 'purple 紫色',
  red: 'red 红色',
  cyan: 'cyan 青色',
  indigo: 'indigo 靛蓝',
  teal: 'teal 青绿',
  yellow: 'yellow 黄色',
};

const SURFACE_ANCHOR_SET: ReadonlySet<string> = new Set(SURFACE_ANCHOR_KEYS);

function isSurfaceAnchor(value: GeneratorAnchor): value is SurfaceAnchorKey {
  return SURFACE_ANCHOR_SET.has(value);
}

function anchorLabel(value: string): string {
  return ANCHOR_LABELS[value] ?? value;
}

export function GeneratorPanel({
  theme,
  mode,
  locks,
  canUndo,
  canRedo,
  resetNonce,
  hideHeader = false,
  onApply,
  onToggleLock,
  onUnlockAll,
  onUndo,
  onRedo,
  onToast,
}: GeneratorPanelProps) {
  const [strategy, setStrategy] = useState<GeneratorStrategy>('semantic');
  const [anchor, setAnchor] = useState<GeneratorAnchor>('indigo');
  const [semanticStyle, setSemanticStyle] = useState<SemanticStyle>('balanced');
  const [materialVariant, setMaterialVariant] =
    useState<MaterialSchemeVariant | null>(null);
  const [contrastLevel, setContrastLevel] = useState<MaterialContrastLevel>(0);
  const [lightnessShift, setLightnessShift] = useState(0);
  const [chromaShift, setChromaShift] = useState(0);
  const [lockRedSemantic, setLockRedSemantic] = useState(true);
  const [lockGreenSemantic, setLockGreenSemantic] = useState(true);
  const [customSeed, setCustomSeed] = useState<string | null>(null);
  const [variation, setVariation] = useState(0);

  useEffect(() => {
    if (resetNonce === 0) return;
    setMaterialVariant(null);
    setContrastLevel(0);
    setLightnessShift(0);
    setChromaShift(0);
    setCustomSeed(null);
  }, [resetNonce]);

  const seed =
    customSeed ?? theme.colors.accent[mode] ?? theme.colors.indigo[mode] ?? '#5956EB';

  const lockedCount = CATEGORY_KEYS.filter((key) => locks[key]).length;
  const indigoHex =
    theme.colors.indigo[mode] ?? theme.colors.accent[mode] ?? '#5956EB';

  const canAutoApply = strategy === 'semantic' || materialVariant !== null;

  const applyPalette = (
    overrides: {
      strategy?: GeneratorStrategy;
      anchor?: GeneratorAnchor;
      seed?: string;
      semanticStyle?: SemanticStyle;
      materialVariant?: MaterialSchemeVariant;
      contrastLevel?: MaterialContrastLevel;
      lightnessShift?: number;
      chromaShift?: number;
      lockRedSemantic?: boolean;
      lockGreenSemantic?: boolean;
      variation?: number;
    },
  ) => {
    const resolvedStrategy = overrides.strategy ?? strategy;
    const resolvedVariant = overrides.materialVariant ?? materialVariant;
    if (resolvedStrategy === 'custom' && !resolvedVariant) return;

    const resolvedAnchor = overrides.anchor ?? anchor;
    const resolvedSeed = overrides.seed ?? seed;
    if (resolvedAnchor === 'seed' && customSeed === null) {
      setCustomSeed(resolvedSeed);
    }
    const sourceHex =
      resolvedAnchor === 'seed'
        ? resolvedSeed
        : theme.colors[resolvedAnchor][mode] ?? indigoHex;
    const anchorSurface =
      resolvedStrategy === 'custom' && isSurfaceAnchor(resolvedAnchor)
        ? resolvedAnchor
        : null;
    const anchorCategory =
      resolvedStrategy === 'custom' &&
      !isSurfaceAnchor(resolvedAnchor) &&
      resolvedAnchor !== 'seed' &&
      resolvedAnchor !== 'accent'
        ? resolvedAnchor
        : null;
    const includeAccent =
      resolvedStrategy === 'custom' && resolvedAnchor !== 'accent';
    const resolvedLockRed = overrides.lockRedSemantic ?? lockRedSemantic;
    const resolvedLockGreen = overrides.lockGreenSemantic ?? lockGreenSemantic;
    const semanticLockKeys: CustomSemanticLockKey[] = [];
    if (resolvedStrategy === 'custom') {
      if (resolvedLockRed) semanticLockKeys.push('red');
      if (resolvedLockGreen) semanticLockKeys.push('green');
    }

    const updates = generatePalette({
      theme,
      mode,
      strategy: resolvedStrategy,
      sourceHex,
      anchorCategory,
      anchorSurface,
      includeAccent,
      semanticLockKeys,
      semanticStyle: overrides.semanticStyle ?? semanticStyle,
      materialVariant: resolvedVariant ?? 'tonalSpot',
      contrastLevel: overrides.contrastLevel ?? contrastLevel,
      lightnessShift: overrides.lightnessShift ?? lightnessShift,
      chromaShift: overrides.chromaShift ?? chromaShift,
      locks,
      variation: overrides.variation ?? variation,
    });
    const totalCount = Object.keys(updates).length;
    if (totalCount === 0) {
      onToast('没有可更新的配色，请先解锁');
      return;
    }

    onApply(updates);
  };

  const handleRoll = () => {
    const nextVariation = Math.floor(Math.random() * 1_000_000);
    setVariation(nextVariation);
    if (strategy === 'custom') {
      const activeVariant = materialVariant ?? 'tonalSpot';
      if (!materialVariant) setMaterialVariant(activeVariant);
      applyPalette({
        strategy: 'custom',
        materialVariant: activeVariant,
        variation: nextVariation,
      });
    } else {
      applyPalette({ strategy: 'semantic', variation: nextVariation });
    }
  };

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
          <section className="gen-section">
            <Tabs
              value={strategy}
              onValueChange={(value) =>
                setStrategy(value as GeneratorStrategy)
              }
              className="gap-0"
            >
              <TabsList className="grid h-8 w-full grid-cols-2">
                {STRATEGY_OPTIONS.map((option) => (
                  <TabsTrigger key={option.value} value={option.value}>
                    {option.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </section>

          {strategy === 'semantic' ? (
            <section className="gen-section">
              <div className="gen-row-between">
                <span className="gen-label">风格</span>
                <span className="gen-sub-hint">
                  {semanticStyle === 'colorblind'
                    ? 'Okabe-Ito 色觉友好'
                    : '贴合当前主色与底色'}
                </span>
              </div>
              <Tabs
                value={semanticStyle}
                onValueChange={(value) => {
                  const next = value as SemanticStyle;
                  setSemanticStyle(next);
                  applyPalette({ strategy: 'semantic', semanticStyle: next });
                }}
                className="gap-0"
              >
                <TabsList className="grid h-8 w-full grid-cols-4">
                  {SEMANTIC_STYLE_OPTIONS.map((option) => (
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
            </section>
          ) : (
            <>
              <section className="gen-section">
                <div className="gen-row-between">
                  <span className="gen-label">基准色</span>
                  <span className="gen-sub-hint">
                    {isSurfaceAnchor(anchor)
                      ? '派生表面与主色'
                      : anchor === 'accent'
                        ? '保留当前 accent'
                        : '同步生成 accent'}
                  </span>
                </div>
                <Select
                  value={anchor}
                  onValueChange={(value) => {
                    const next = value as GeneratorAnchor;
                    setAnchor(next);
                    if (materialVariant) applyPalette({ anchor: next });
                  }}
                >
                  <SelectTrigger aria-label="选择基准色">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SURFACE_ANCHOR_KEYS.map((key) => {
                      const hex =
                        theme.colors[key][mode] ??
                        (mode === 'dark' ? '#1C1C1E' : '#F2F2F7');
                      return (
                        <SelectItem key={key} value={key}>
                          <span className="anchor-option">
                            <span
                              className="anchor-dot"
                              style={{ background: hex }}
                              aria-hidden="true"
                            />
                            <span>{anchorLabel(key)}</span>
                            <span className="anchor-opt-hex tabular">
                              {hex}
                            </span>
                          </span>
                        </SelectItem>
                      );
                    })}
                    <SelectSeparator />
                    {NON_STRUCTURE_KEYS.map((key) => {
                      const hex = theme.colors[key][mode] ?? indigoHex;
                      return (
                        <SelectItem key={key} value={key}>
                          <span className="anchor-option">
                            <span
                              className="anchor-dot"
                              style={{ background: hex }}
                              aria-hidden="true"
                            />
                            <span>{anchorLabel(key)}</span>
                            <span className="anchor-opt-hex tabular">
                              {hex}
                            </span>
                          </span>
                        </SelectItem>
                      );
                    })}
                    <SelectSeparator />
                    <SelectItem value="seed">
                      <span className="anchor-option">
                        <span
                          className="anchor-dot"
                          style={{ background: seed }}
                          aria-hidden="true"
                        />
                        <span>自定义主色</span>
                        <span className="anchor-opt-hex tabular">{seed}</span>
                      </span>
                    </SelectItem>
                  </SelectContent>
                </Select>

                {anchor === 'seed' ? (
                  <div className="seed-block">
                    <ColorPickerPopover
                      variant="seed"
                      value={seed}
                      fallback={indigoHex}
                      label="基准主色"
                      onChange={(nextSeed) => {
                        setCustomSeed(nextSeed);
                        if (materialVariant) applyPalette({ seed: nextSeed });
                      }}
                    />
                  </div>
                ) : null}
              </section>

              <section className="gen-section">
                <div className="gen-row-between">
                  <span className="gen-label">算法方案</span>
                  <span className="gen-sub-hint">M3 / 几何 / Poline</span>
                </div>
                <RadioGroup
                  value={materialVariant ?? ''}
                  onValueChange={(value) => {
                    const next = value as MaterialSchemeVariant;
                    setMaterialVariant(next);
                    applyPalette({ strategy: 'custom', materialVariant: next });
                  }}
                  className="grid grid-cols-3 gap-2"
                >
                  {MATERIAL_SCHEME_OPTIONS.map((option) => {
                    const id = `material-scheme-${option.value}`;
                    const checked = materialVariant === option.value;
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
                              ? 'border-indigo-500/70 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/20 hover:text-indigo-100'
                              : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200',
                          )}
                        >
                          {option.label}
                        </Label>
                      </div>
                    );
                  })}
                </RadioGroup>
              </section>

              <section className="gen-section">
                <div className="gen-row-between">
                  <span className="gen-label">目标对比度</span>
                  <span className="gen-sub-hint tabular">
                    {CONTRAST_OPTIONS.find((o) => o.value === contrastLevel)
                      ?.ratio ?? '4.5:1'}{' '}
                    · 实底求解
                  </span>
                </div>
                <Tabs
                  value={String(contrastLevel)}
                  onValueChange={(value) => {
                    const next = Number(value) as MaterialContrastLevel;
                    setContrastLevel(next);
                    if (materialVariant) {
                      applyPalette({
                        strategy: 'custom',
                        contrastLevel: next,
                      });
                    }
                  }}
                  className="gap-0"
                >
                  <TabsList className="grid h-8 w-full grid-cols-3">
                    {CONTRAST_OPTIONS.map((option) => (
                      <TabsTrigger
                        key={option.value}
                        value={String(option.value)}
                      >
                        {option.label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              </section>
            </>
          )}

          <section className="gen-section">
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
                      setLightnessShift(next[0]);
                    }
                  }}
                  onValueCommit={(next) => {
                    if (canAutoApply && typeof next[0] === 'number') {
                      applyPalette({ lightnessShift: next[0] });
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
                      setChromaShift(next[0]);
                    }
                  }}
                  onValueCommit={(next) => {
                    if (canAutoApply && typeof next[0] === 'number') {
                      applyPalette({ chromaShift: next[0] });
                    }
                  }}
                />
              </div>
            </div>
          </section>

          {strategy === 'custom' ? (
            <section className="gen-section">
              <div className="gen-row-between">
                <span className="gen-label">语义锁定</span>
                <div className="flex items-center gap-3.5">
                  <div className="flex items-center gap-1.5">
                    <Checkbox
                      id="custom-semantic-lock-red"
                      checked={lockRedSemantic}
                      onCheckedChange={(checked) => {
                        const next = checked === true;
                        setLockRedSemantic(next);
                        if (materialVariant) {
                          applyPalette({
                            strategy: 'custom',
                            lockRedSemantic: next,
                          });
                        }
                      }}
                    />
                    <Label
                      htmlFor="custom-semantic-lock-red"
                      className="cursor-pointer font-mono text-xs font-normal text-zinc-300"
                    >
                      red
                    </Label>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Checkbox
                      id="custom-semantic-lock-green"
                      checked={lockGreenSemantic}
                      onCheckedChange={(checked) => {
                        const next = checked === true;
                        setLockGreenSemantic(next);
                        if (materialVariant) {
                          applyPalette({
                            strategy: 'custom',
                            lockGreenSemantic: next,
                          });
                        }
                      }}
                    />
                    <Label
                      htmlFor="custom-semantic-lock-green"
                      className="cursor-pointer font-mono text-xs font-normal text-zinc-300"
                    >
                      green
                    </Label>
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          <section className="gen-section">
            <div className="gen-row-between">
              <span className="gen-label">
                分类色卡 · 已锁 <span className="tabular">{lockedCount}/9</span>
              </span>
              {lockedCount > 0 ? (
                <button
                  type="button"
                  onClick={onUnlockAll}
                  className="cursor-pointer text-xs font-medium text-indigo-300 transition-colors hover:text-indigo-200 active:opacity-75"
                >
                  全部解锁
                </button>
              ) : (
                <span className="gen-sub-hint">点击色块锁定</span>
              )}
            </div>
            <div
              className="palette-strip"
              aria-label="分类色卡（点击色块可锁定）"
            >
              {CATEGORY_KEYS.map((key) => {
                const color = theme.colors[key][mode] ?? indigoHex;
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
                            <Lock className="size-[11px]" strokeWidth={2.4} />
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
          </section>

          {hideHeader ? (
            <Button
              type="button"
              size="sm"
              className="h-9 w-full"
              title={
                strategy === 'semantic'
                  ? '在各自语义色域内随机换一组配色'
                  : '在当前算法方案内随机换一组配色'
              }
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
                    title={
                      strategy === 'semantic'
                        ? '在各自语义色域内随机换一组配色'
                        : '在当前算法方案内随机换一组配色'
                    }
                    onClick={handleRoll}
                  >
                    <Shuffle aria-hidden="true" />
                    <span>换一批</span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  {strategy === 'semantic'
                    ? '在各自语义色域内随机换一组配色'
                    : '在当前算法方案内随机换一组配色'}
                </TooltipContent>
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
