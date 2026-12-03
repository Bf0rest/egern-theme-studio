import { useState } from 'react';
import {
  IconButton,
  SegmentedControl,
  Select,
} from '@radix-ui/themes';
import { Lock, RotateCcw, Shuffle, X } from 'lucide-react';
import { contrastInk } from '../lib/color';
import type { CategoryKey, Mode, ThemeLocks, ThemeState } from '../theme/model';
import { CATEGORY_KEYS, NON_STRUCTURE_KEYS } from '../theme/model';
import type {
  GeneratorAnchor,
  GeneratorHarmony,
  GeneratorScope,
  GeneratorStyle,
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
  onClose?: () => void;
}

const STYLE_OPTIONS: ReadonlyArray<{
  value: GeneratorStyle;
  label: string;
}> = [
  { value: 'balanced', label: '均衡' },
  { value: 'soft', label: '柔和' },
  { value: 'vivid', label: '鲜明' },
  { value: 'unified', label: '统一' },
];

const HARMONY_OPTIONS: ReadonlyArray<{
  value: GeneratorHarmony;
  label: string;
}> = [
  { value: 'full', label: '全谱' },
  { value: 'complementary', label: '互补' },
  { value: 'split', label: '分裂互补' },
  { value: 'triadic', label: '三分' },
  { value: 'analogous', label: '类似' },
  { value: 'monochrome', label: '单色' },
];

const SCOPE_OPTIONS: ReadonlyArray<{
  value: GeneratorScope;
  label: string;
}> = [
  { value: 'both', label: '浅色 + 深色' },
  { value: 'current', label: '仅当前档' },
];

const MODE_TEXT: Record<Mode, string> = { light: '浅色', dark: '深色' };

export function GeneratorPanel({
  theme,
  mode,
  locks,
  hideHeader = false,
  onApply,
  onToggleLock,
  onRestoreDefaults,
  onToast,
  onClose,
}: GeneratorPanelProps) {
  const [anchor, setAnchor] = useState<GeneratorAnchor>('indigo');
  const [style, setStyle] = useState<GeneratorStyle>('balanced');
  const [harmony, setHarmony] = useState<GeneratorHarmony | null>(null);
  const [lightnessShift, setLightnessShift] = useState(0);
  const [chromaShift, setChromaShift] = useState(0);
  const [scope, setScope] = useState<GeneratorScope>('both');
  const [seed, setSeed] = useState(
    theme.colors.accent[mode] ?? theme.colors.indigo[mode] ?? '#5956EB',
  );
  const [variation, setVariation] = useState(0);

  const lockedCount = CATEGORY_KEYS.filter((key) => locks[key]).length;
  const indigoHex =
    theme.colors.indigo[mode] ?? theme.colors.accent[mode] ?? '#5956EB';

  const anchorHex =
    anchor === 'seed'
      ? seed
      : theme.colors[anchor][mode] ?? indigoHex;

  const applyPalette = (
    overrides: {
      anchor?: GeneratorAnchor;
      seed?: string;
      style?: GeneratorStyle;
      harmony?: GeneratorHarmony;
      lightnessShift?: number;
      chromaShift?: number;
      scope?: GeneratorScope;
      variation?: number;
    },
    options?: { toastLabel?: string },
  ) => {
    const resolvedHarmony = overrides.harmony ?? harmony;
    if (!resolvedHarmony) return;

    const updates = generatePalette({
      theme,
      mode,
      anchor: overrides.anchor ?? anchor,
      seed: overrides.seed ?? seed,
      style: overrides.style ?? style,
      harmony: resolvedHarmony,
      lightnessShift: overrides.lightnessShift ?? lightnessShift,
      chromaShift: overrides.chromaShift ?? chromaShift,
      scope: overrides.scope ?? scope,
      locks,
      variation: overrides.variation ?? variation,
    });
    const count = Object.keys(updates).length;
    if (count === 0) {
      onToast('没有可更新的分类色，请先解锁');
      return;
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
          {onClose ? (
            <div className="panel-head-right">
              <IconButton
                size="1"
                variant="ghost"
                color="gray"
                onClick={onClose}
                aria-label="关闭生成器面板"
                title="关闭"
              >
                <X size={16} />
              </IconButton>
            </div>
          ) : null}
        </header>
      ) : null}

      <div className="generator-scroll">
        <div className="gen-body">
          <section className="gen-section">
            <span className="gen-label">基准色</span>
            <Select.Root
              size="2"
              value={anchor}
              onValueChange={(value) => {
                const next = value as GeneratorAnchor;
                setAnchor(next);
                if (harmony) applyPalette({ anchor: next });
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
                  const hex = theme.colors[key][mode] ?? indigoHex;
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
                    if (harmony) applyPalette({ seed: nextSeed });
                  }}
                />
              </div>
            ) : null}
          </section>

          <section className="gen-section">
            <span className="gen-label">风格</span>
            <SegmentedControl.Root
              className="gen-segments"
              size="2"
              value={style}
              onValueChange={(value) => {
                const next = value as GeneratorStyle;
                setStyle(next);
                if (harmony) applyPalette({ style: next });
              }}
            >
              {STYLE_OPTIONS.map((option) => (
                <SegmentedControl.Item key={option.value} value={option.value}>
                  {option.label}
                </SegmentedControl.Item>
              ))}
            </SegmentedControl.Root>
          </section>

          <section className="gen-section">
            <span className="gen-label">配色关系</span>
            <div className="harmony-grid" role="radiogroup" aria-label="配色关系">
              {HARMONY_OPTIONS.map((option) => {
                const active = harmony === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`harmony-btn${active ? ' is-active' : ''}`}
                    onClick={() => {
                      setHarmony(option.value);
                      applyPalette(
                        { harmony: option.value },
                        { toastLabel: `已应用「${option.label}」配色` },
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
                    if (harmony) {
                      applyPalette({
                        lightnessShift: Number(event.currentTarget.value),
                      });
                    }
                  }}
                  onKeyUp={(event) => {
                    if (harmony) {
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
                    if (harmony) {
                      applyPalette({
                        chromaShift: Number(event.currentTarget.value),
                      });
                    }
                  }}
                  onKeyUp={(event) => {
                    if (harmony) {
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
            <span className="gen-label">作用范围</span>
            <SegmentedControl.Root
              className="gen-segments"
              size="2"
              value={scope}
              onValueChange={(value) => {
                const next = value as GeneratorScope;
                setScope(next);
                if (harmony) applyPalette({ scope: next });
              }}
            >
              {SCOPE_OPTIONS.map((option) => (
                <SegmentedControl.Item key={option.value} value={option.value}>
                  {option.label}
                </SegmentedControl.Item>
              ))}
            </SegmentedControl.Root>
          </section>

          <section className="gen-section">
            <div className="gen-row-between">
              <span className="gen-label">
                分类色卡 · 已锁 <span className="tabular">{lockedCount}/9</span>
              </span>
              <span className="gen-sub-hint">点击色块锁定</span>
            </div>
            <div className="palette-strip" aria-label="分类色卡（点击整行可锁定）">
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
                    onClick={() => onToggleLock(key)}
                  >
                    <span className="palette-row-name">{key}</span>
                    {locked ? (
                      <span className="palette-lock-badge" aria-hidden="true">
                        <Lock size={13} strokeWidth={2.3} />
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
              title="随机换一组配色方案"
              onClick={() => {
                const activeHarmony = harmony ?? 'full';
                const nextVariation = Math.floor(Math.random() * 1_000_000);
                if (!harmony) setHarmony(activeHarmony);
                setVariation(nextVariation);
                applyPalette(
                  { harmony: activeHarmony, variation: nextVariation },
                  { toastLabel: '已换一批' },
                );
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
                setHarmony(null);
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
