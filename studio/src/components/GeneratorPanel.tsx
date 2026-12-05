import { useRef, useState } from 'react';
import { Select } from '@radix-ui/themes';
import { Lock, RotateCcw, Shuffle } from 'lucide-react';
import { contrastInk } from '../lib/color';
import type { CategoryKey, Mode, ThemeLocks, ThemeState } from '../theme/model';
import { CATEGORY_KEYS, NON_STRUCTURE_KEYS } from '../theme/model';
import type {
  GeneratorAnchor,
  GeneratorStrategy,
  MaterialContrastLevel,
  MaterialSchemeVariant,
  SemanticStyle,
} from '../theme/generator';
import { generatePalette } from '../theme/generator';
import { ColorPickerPopover } from './ColorPickerPopover';

interface GeneratorPanelProps {
  theme: ThemeState;
  mode: Mode;
  locks: ThemeLocks;
  hideHeader?: boolean;
  onApply: (updates: ReturnType<typeof generatePalette>) => void;
  onToggleLock: (key: CategoryKey) => void;
  onRestoreDefaults: () => void;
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
  { value: 'unified', label: '统一' },
];

const MATERIAL_SCHEME_OPTIONS: ReadonlyArray<{
  value: MaterialSchemeVariant;
  label: string;
  hint: string;
}> = [
  { value: 'tonalSpot', label: '色调点', hint: 'Material 3 默认动态配色（Tonal Spot）' },
  { value: 'vibrant', label: '鲜明', hint: '高彩度活力配色（Vibrant）' },
  { value: 'expressive', label: '表现力', hint: '跨色相大胆搭配（Expressive）' },
  { value: 'content', label: '内容原色', hint: '忠实主色与温度邻近色（Content）' },
  { value: 'fidelity', label: '高保真', hint: '精准贴合基准色（Fidelity）' },
  { value: 'fruitSalad', label: '水果沙拉', hint: '活泼明快撞色（Fruit Salad）' },
  { value: 'rainbow', label: '彩虹', hint: '清爽多色组合（Rainbow）' },
  { value: 'neutral', label: '中性', hint: '低彩度高级灰调（Neutral）' },
  { value: 'monochromatic', label: '同色系', hint: '基于基准色展开同色系深浅色阶' },
];

const CONTRAST_OPTIONS: ReadonlyArray<{
  value: MaterialContrastLevel;
  label: string;
}> = [
  { value: 0, label: '标准' },
  { value: 0.5, label: '中' },
  { value: 1, label: '高' },
];

const MODE_TEXT: Record<Mode, string> = { light: '浅色', dark: '深色' };

interface PinnedSource {
  mode: Mode;
  anchor: GeneratorAnchor;
  sourceHex: string;
  lastAppliedHex: string | null;
}

export function GeneratorPanel({
  theme,
  mode,
  locks,
  hideHeader = false,
  onApply,
  onToggleLock,
  onRestoreDefaults,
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
  const [seed, setSeed] = useState(
    theme.colors.accent[mode] ?? theme.colors.indigo[mode] ?? '#5956EB',
  );
  const [variation, setVariation] = useState(0);
  const pinnedSourceRef = useRef<PinnedSource | null>(null);

  const lockedCount = CATEGORY_KEYS.filter((key) => locks[key]).length;
  const indigoHex =
    theme.colors.indigo[mode] ?? theme.colors.accent[mode] ?? '#5956EB';

  const resolveSourceHex = (
    targetAnchor: GeneratorAnchor = anchor,
    targetSeed: string = seed,
  ): string => {
    if (targetAnchor === 'seed') return targetSeed;
    const liveHex = theme.colors[targetAnchor][mode] ?? indigoHex;
    if (targetAnchor !== 'accent' && locks[targetAnchor]) {
      return liveHex;
    }
    const pinned = pinnedSourceRef.current;
    if (
      pinned &&
      pinned.mode === mode &&
      pinned.anchor === targetAnchor &&
      pinned.lastAppliedHex === liveHex
    ) {
      return pinned.sourceHex;
    }
    return liveHex;
  };

  const anchorHex = resolveSourceHex(anchor, seed);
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
      variation?: number;
    },
    options?: { toastLabel?: string },
  ) => {
    const resolvedStrategy = overrides.strategy ?? strategy;
    const resolvedVariant = overrides.materialVariant ?? materialVariant;
    if (resolvedStrategy === 'custom' && !resolvedVariant) return;

    const resolvedAnchor = overrides.anchor ?? anchor;
    const resolvedSeed = overrides.seed ?? seed;
    const sourceHex =
      resolvedStrategy === 'custom'
        ? resolveSourceHex(resolvedAnchor, resolvedSeed)
        : indigoHex;

    const updates = generatePalette({
      theme,
      mode,
      strategy: resolvedStrategy,
      sourceHex,
      semanticStyle: overrides.semanticStyle ?? semanticStyle,
      materialVariant: resolvedVariant ?? 'tonalSpot',
      contrastLevel: overrides.contrastLevel ?? contrastLevel,
      lightnessShift: overrides.lightnessShift ?? lightnessShift,
      chromaShift: overrides.chromaShift ?? chromaShift,
      locks,
      variation: overrides.variation ?? variation,
    });
    const count = Object.keys(updates).length;
    if (count === 0) {
      onToast('没有可更新的分类色，请先解锁');
      return;
    }

    if (
      resolvedStrategy === 'custom' &&
      resolvedAnchor !== 'seed' &&
      resolvedAnchor !== 'accent' &&
      updates[resolvedAnchor]?.[mode]
    ) {
      pinnedSourceRef.current = {
        mode,
        anchor: resolvedAnchor,
        sourceHex,
        lastAppliedHex: updates[resolvedAnchor][mode] ?? null,
      };
    } else {
      pinnedSourceRef.current = null;
    }

    onApply(updates);
    if (options?.toastLabel) {
      onToast(`${options.toastLabel} · ${count} 个分类色更新`);
    }
  };

  return (
    <section className="side-panel generator-panel" aria-label="配色生成器">
      {!hideHeader ? (
        <header className="panel-head">
          <div className="panel-head-left">
            <h2 className="panel-title">配色生成器</h2>
            <span className="mode-chip">{MODE_TEXT[mode]}</span>
          </div>
        </header>
      ) : null}

      <div className="generator-scroll">
        <div className="gen-body">
          <section className="gen-section">
            <div
              className="grid-action-bar gen-style-bar"
              role="tablist"
              aria-label="配色生成方式"
            >
              {STRATEGY_OPTIONS.map((option) => {
                const active = strategy === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`grid-bar-btn${active ? ' is-active' : ''}`}
                    onClick={() => setStrategy(option.value)}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </section>

          {strategy === 'semantic' ? (
            <section className="gen-section">
              <div className="gen-row-between">
                <span className="gen-label">风格</span>
                <span className="gen-sub-hint">保持各色键语义</span>
              </div>
              <div
                className="grid-action-bar gen-style-bar"
                role="radiogroup"
                aria-label="语义配色风格"
              >
                {SEMANTIC_STYLE_OPTIONS.map((option) => {
                  const active = semanticStyle === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`grid-bar-btn${active ? ' is-active' : ''}`}
                      onClick={() => {
                        setSemanticStyle(option.value);
                        applyPalette(
                          { strategy: 'semantic', semanticStyle: option.value },
                          { toastLabel: `已应用「按语义 · ${option.label}」` },
                        );
                      }}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </section>
          ) : (
            <>
              <section className="gen-section">
                <div className="gen-row-between">
                  <span className="gen-label">基准色</span>
                  <span className="gen-sub-hint">Material 主源色</span>
                </div>
                <Select.Root
                  size="2"
                  value={anchor}
                  onValueChange={(value) => {
                    const next = value as GeneratorAnchor;
                    pinnedSourceRef.current = null;
                    setAnchor(next);
                    if (materialVariant) applyPalette({ anchor: next });
                  }}
                >
                  <Select.Trigger
                    className="anchor-select-trigger"
                    aria-label="选择基准色"
                  >
                    <span className="anchor-option">
                      <span
                        className="anchor-dot"
                        style={{ background: anchorHex }}
                        aria-hidden="true"
                      />
                      <span>{anchor === 'seed' ? '自定义主色' : anchor}</span>
                      <span className="anchor-opt-hex tabular">{anchorHex}</span>
                    </span>
                  </Select.Trigger>
                  <Select.Content position="popper" align="start">
                    {NON_STRUCTURE_KEYS.map((key) => {
                      const hex =
                        key === anchor
                          ? anchorHex
                          : theme.colors[key][mode] ?? indigoHex;
                      return (
                        <Select.Item key={key} value={key}>
                          <span className="anchor-option">
                            <span
                              className="anchor-dot"
                              style={{ background: hex }}
                              aria-hidden="true"
                            />
                            <span>{key}</span>
                            <span className="anchor-opt-hex tabular">{hex}</span>
                          </span>
                        </Select.Item>
                      );
                    })}
                    <Select.Separator />
                    <Select.Item value="seed">
                      <span className="anchor-option">
                        <span
                          className="anchor-dot"
                          style={{ background: seed }}
                          aria-hidden="true"
                        />
                        <span>自定义主色</span>
                      </span>
                    </Select.Item>
                  </Select.Content>
                </Select.Root>

                {anchor === 'seed' ? (
                  <div className="seed-block">
                    <ColorPickerPopover
                      variant="seed"
                      value={seed}
                      fallback={indigoHex}
                      label="基准主色"
                      onChange={(nextSeed) => {
                        setSeed(nextSeed);
                        if (materialVariant) applyPalette({ seed: nextSeed });
                      }}
                    />
                  </div>
                ) : null}
              </section>

              <section className="gen-section">
                <div className="gen-row-between">
                  <span className="gen-label">Material 方案</span>
                  <span className="gen-sub-hint">HCT 动态配色</span>
                </div>
                <div
                  className="harmony-grid"
                  role="radiogroup"
                  aria-label="Material 配色方案"
                >
                  {MATERIAL_SCHEME_OPTIONS.map((option) => {
                    const active = materialVariant === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        title={option.hint}
                        className={`harmony-btn${active ? ' is-active' : ''}`}
                        onClick={() => {
                          setMaterialVariant(option.value);
                          applyPalette(
                            { strategy: 'custom', materialVariant: option.value },
                            { toastLabel: `已应用「${option.label}」方案` },
                          );
                        }}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="gen-section">
                <span className="gen-label">对比度</span>
                <div
                  className="grid-action-bar gen-style-bar"
                  role="radiogroup"
                  aria-label="Material 对比度"
                >
                  {CONTRAST_OPTIONS.map((option) => {
                    const active = contrastLevel === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`grid-bar-btn${active ? ' is-active' : ''}`}
                        onClick={() => {
                          setContrastLevel(option.value);
                          if (materialVariant) {
                            applyPalette({
                              strategy: 'custom',
                              contrastLevel: option.value,
                            });
                          }
                        }}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          <section className="gen-section">
            <div className="gen-sliders">
              <label className="gen-slider-row">
                <span className="gen-slider-meta">
                  <span className="gen-label">明度（深浅）</span>
                  <span className="gen-slider-val tabular">
                    {lightnessShift > 0 ? `+${lightnessShift}` : lightnessShift}
                  </span>
                </span>
                <input
                  type="range"
                  className="gen-range"
                  min={-15}
                  max={15}
                  step={1}
                  value={lightnessShift}
                  aria-label="明度微调"
                  onChange={(event) => setLightnessShift(Number(event.target.value))}
                  onPointerUp={(event) => {
                    if (canAutoApply) {
                      applyPalette({
                        lightnessShift: Number(event.currentTarget.value),
                      });
                    }
                  }}
                  onKeyUp={(event) => {
                    if (canAutoApply) {
                      applyPalette({
                        lightnessShift: Number(event.currentTarget.value),
                      });
                    }
                  }}
                />
              </label>

              <label className="gen-slider-row">
                <span className="gen-slider-meta">
                  <span className="gen-label">饱和度</span>
                  <span className="gen-slider-val tabular">
                    {chromaShift > 0 ? `+${chromaShift}%` : `${chromaShift}%`}
                  </span>
                </span>
                <input
                  type="range"
                  className="gen-range"
                  min={-40}
                  max={40}
                  step={5}
                  value={chromaShift}
                  aria-label="饱和度微调"
                  onChange={(event) => setChromaShift(Number(event.target.value))}
                  onPointerUp={(event) => {
                    if (canAutoApply) {
                      applyPalette({
                        chromaShift: Number(event.currentTarget.value),
                      });
                    }
                  }}
                  onKeyUp={(event) => {
                    if (canAutoApply) {
                      applyPalette({
                        chromaShift: Number(event.currentTarget.value),
                      });
                    }
                  }}
                />
              </label>
            </div>
          </section>

          <section className="gen-section">
            <div className="gen-row-between">
              <span className="gen-label">
                分类色卡 · 已锁 <span className="tabular">{lockedCount}/9</span>
              </span>
              <span className="gen-sub-hint">点击色块锁定</span>
            </div>
            <div className="palette-strip" aria-label="分类色卡（点击色块可锁定）">
              {CATEGORY_KEYS.map((key) => {
                const color = theme.colors[key][mode] ?? indigoHex;
                const locked = locks[key];
                return (
                  <button
                    key={key}
                    type="button"
                    className={`palette-row${locked ? ' is-locked' : ''}`}
                    style={{ background: color, color: contrastInk(color) }}
                    title={`${key} ${color}${locked ? ' · 已锁定（点击解锁）' : '（点击锁定）'}`}
                    aria-pressed={locked}
                    aria-label={`${locked ? '解锁' : '锁定'} ${key}`}
                    onClick={() => {
                      if (key === anchor) pinnedSourceRef.current = null;
                      onToggleLock(key);
                    }}
                  >
                    <span className="palette-row-name">{key}</span>
                    {locked ? (
                      <span className="palette-lock-badge" aria-hidden="true">
                        <Lock size={11} strokeWidth={2.4} />
                      </span>
                    ) : null}
                    <span className="palette-row-hex tabular">{color}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <div className="grid-action-bar gen-action-bar" role="group" aria-label="配色生成操作">
            <button
              type="button"
              className="grid-bar-btn is-primary"
              title={
                strategy === 'semantic'
                  ? '在各自语义色域内随机换一组配色'
                  : '在当前 Material 方案内随机换一组配色'
              }
              onClick={() => {
                const nextVariation = Math.floor(Math.random() * 1_000_000);
                setVariation(nextVariation);
                if (strategy === 'custom') {
                  const activeVariant = materialVariant ?? 'tonalSpot';
                  if (!materialVariant) setMaterialVariant(activeVariant);
                  applyPalette(
                    {
                      strategy: 'custom',
                      materialVariant: activeVariant,
                      variation: nextVariation,
                    },
                    { toastLabel: '已换一批' },
                  );
                } else {
                  applyPalette(
                    { strategy: 'semantic', variation: nextVariation },
                    { toastLabel: '已换一批（按语义）' },
                  );
                }
              }}
            >
              <Shuffle size={14} aria-hidden="true" />
              <span>换一批</span>
            </button>
            <button
              type="button"
              className="grid-bar-btn"
              title="将 9 个分类色还原为默认值"
              onClick={() => {
                pinnedSourceRef.current = null;
                setMaterialVariant(null);
                setContrastLevel(0);
                setLightnessShift(0);
                setChromaShift(0);
                onRestoreDefaults();
                onToast('9 个分类色已还原');
              }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>还原默认</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
