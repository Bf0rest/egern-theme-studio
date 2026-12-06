import { useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  RadioCards,
  ScrollArea,
  SegmentedControl,
  Select,
  Slider,
  Text,
  Tooltip,
} from '@radix-ui/themes';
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

  const lockedCount = CATEGORY_KEYS.filter((key) => locks[key]).length;
  const indigoHex =
    theme.colors.indigo[mode] ?? theme.colors.accent[mode] ?? '#5956EB';

  const anchorHex =
    anchor === 'seed' ? seed : theme.colors[anchor][mode] ?? indigoHex;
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
      resolvedAnchor === 'seed'
        ? resolvedSeed
        : theme.colors[resolvedAnchor][mode] ?? indigoHex;
    const anchorCategory =
      resolvedStrategy === 'custom' &&
      resolvedAnchor !== 'seed' &&
      resolvedAnchor !== 'accent'
        ? resolvedAnchor
        : null;

    const updates = generatePalette({
      theme,
      mode,
      strategy: resolvedStrategy,
      sourceHex,
      anchorCategory,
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
            <Heading size="3" as="h2" className="panel-title">
              配色生成器
            </Heading>
            <Badge
              variant="soft"
              color="gray"
              radius="full"
              size="1"
              className="mode-chip"
            >
              {MODE_TEXT[mode]}
            </Badge>
          </div>
        </header>
      ) : null}

      <ScrollArea
        className="generator-scroll"
        type="hover"
        scrollbars="vertical"
      >
        <div className="generator-scroll-body">
          <div className="gen-body">
            <section className="gen-section">
              <SegmentedControl.Root
                className="gen-style-bar"
                size="1"
                value={strategy}
                onValueChange={(value) => {
                  if (value === 'semantic' || value === 'custom') {
                    setStrategy(value);
                  }
                }}
                aria-label="配色生成方式"
              >
                {STRATEGY_OPTIONS.map((option) => (
                  <SegmentedControl.Item
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </SegmentedControl.Item>
                ))}
              </SegmentedControl.Root>
            </section>

            {strategy === 'semantic' ? (
              <section className="gen-section">
                <Flex align="center" justify="between" gap="2">
                  <Text as="span" size="1" className="gen-label">
                    风格
                  </Text>
                  <Text as="span" size="1" className="gen-sub-hint">
                    保持各色键语义
                  </Text>
                </Flex>
                <SegmentedControl.Root
                  className="gen-style-bar"
                  size="1"
                  value={semanticStyle}
                  onValueChange={(value) => {
                    const nextStyle = value as SemanticStyle;
                    const option = SEMANTIC_STYLE_OPTIONS.find(
                      (item) => item.value === nextStyle,
                    );
                    setSemanticStyle(nextStyle);
                    applyPalette(
                      { strategy: 'semantic', semanticStyle: nextStyle },
                      {
                        toastLabel: `已应用「按语义 · ${option?.label ?? nextStyle}」`,
                      },
                    );
                  }}
                  aria-label="语义配色风格"
                >
                  {SEMANTIC_STYLE_OPTIONS.map((option) => (
                    <SegmentedControl.Item
                      key={option.value}
                      value={option.value}
                    >
                      {option.label}
                    </SegmentedControl.Item>
                  ))}
                </SegmentedControl.Root>
              </section>
            ) : (
              <>
                <section className="gen-section">
                  <Flex align="center" justify="between" gap="2">
                    <Text as="span" size="1" className="gen-label">
                      基准色
                    </Text>
                    <Text as="span" size="1" className="gen-sub-hint">
                      Material 主源色
                    </Text>
                  </Flex>
                  <Select.Root
                    size="2"
                    value={anchor}
                    onValueChange={(value) => {
                      const next = value as GeneratorAnchor;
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
                        <span className="anchor-opt-hex tabular">
                          {anchorHex}
                        </span>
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
                              <span className="anchor-opt-hex tabular">
                                {hex}
                              </span>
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
                  <Flex align="center" justify="between" gap="2">
                    <Text as="span" size="1" className="gen-label">
                      Material 方案
                    </Text>
                    <Text as="span" size="1" className="gen-sub-hint">
                      HCT 动态配色
                    </Text>
                  </Flex>
                  <RadioCards.Root
                    className="harmony-grid"
                    columns="3"
                    size="1"
                    gap="2"
                    value={materialVariant ?? ''}
                    onValueChange={(value) => {
                      const nextVariant = value as MaterialSchemeVariant;
                      const option = MATERIAL_SCHEME_OPTIONS.find(
                        (item) => item.value === nextVariant,
                      );
                      setMaterialVariant(nextVariant);
                      applyPalette(
                        { strategy: 'custom', materialVariant: nextVariant },
                        { toastLabel: `已应用「${option?.label ?? nextVariant}」方案` },
                      );
                    }}
                    aria-label="Material 配色方案"
                  >
                    {MATERIAL_SCHEME_OPTIONS.map((option) => (
                      <RadioCards.Item
                        key={option.value}
                        value={option.value}
                        title={option.hint}
                      >
                        {option.label}
                      </RadioCards.Item>
                    ))}
                  </RadioCards.Root>
                </section>

                <section className="gen-section">
                  <Text as="span" size="1" className="gen-label">
                    对比度
                  </Text>
                  <SegmentedControl.Root
                    className="gen-style-bar"
                    size="1"
                    value={String(contrastLevel)}
                    onValueChange={(value) => {
                      const nextLevel = Number(value) as MaterialContrastLevel;
                      setContrastLevel(nextLevel);
                      if (materialVariant) {
                        applyPalette({
                          strategy: 'custom',
                          contrastLevel: nextLevel,
                        });
                      }
                    }}
                    aria-label="Material 对比度"
                  >
                    {CONTRAST_OPTIONS.map((option) => (
                      <SegmentedControl.Item
                        key={option.value}
                        value={String(option.value)}
                      >
                        {option.label}
                      </SegmentedControl.Item>
                    ))}
                  </SegmentedControl.Root>
                </section>
              </>
            )}

            <section className="gen-section">
              <Flex direction="column" gap="3" className="gen-sliders">
                <Box className="gen-slider-row">
                  <Flex
                    align="center"
                    justify="between"
                    gap="2"
                    className="gen-slider-meta"
                  >
                    <Text as="span" size="1" className="gen-label">
                      明度（深浅）
                    </Text>
                    <Text as="span" size="1" className="gen-slider-val tabular">
                      {lightnessShift > 0
                        ? `+${lightnessShift}`
                        : lightnessShift}
                    </Text>
                  </Flex>
                  <Slider
                    size="1"
                    min={-15}
                    max={15}
                    step={1}
                    value={[lightnessShift]}
                    aria-label="明度微调"
                    onValueChange={(value) => {
                      const next = value[0];
                      if (typeof next === 'number') setLightnessShift(next);
                    }}
                    onValueCommit={(value) => {
                      const next = value[0];
                      if (canAutoApply && typeof next === 'number') {
                        applyPalette({ lightnessShift: next });
                      }
                    }}
                  />
                </Box>

                <Box className="gen-slider-row">
                  <Flex
                    align="center"
                    justify="between"
                    gap="2"
                    className="gen-slider-meta"
                  >
                    <Text as="span" size="1" className="gen-label">
                      饱和度
                    </Text>
                    <Text as="span" size="1" className="gen-slider-val tabular">
                      {chromaShift > 0 ? `+${chromaShift}%` : `${chromaShift}%`}
                    </Text>
                  </Flex>
                  <Slider
                    size="1"
                    min={-40}
                    max={40}
                    step={5}
                    value={[chromaShift]}
                    aria-label="饱和度微调"
                    onValueChange={(value) => {
                      const next = value[0];
                      if (typeof next === 'number') setChromaShift(next);
                    }}
                    onValueCommit={(value) => {
                      const next = value[0];
                      if (canAutoApply && typeof next === 'number') {
                        applyPalette({ chromaShift: next });
                      }
                    }}
                  />
                </Box>
              </Flex>
            </section>

            <section className="gen-section">
              <Flex align="center" justify="between" gap="2">
                <Text as="span" size="1" className="gen-label">
                  分类色卡 · 已锁{' '}
                  <span className="tabular">{lockedCount}/9</span>
                </Text>
                <Text as="span" size="1" className="gen-sub-hint">
                  点击色块锁定
                </Text>
              </Flex>
              <Box
                className="palette-strip"
                aria-label="分类色卡（点击色块可锁定）"
              >
                {CATEGORY_KEYS.map((key) => {
                  const color = theme.colors[key][mode] ?? indigoHex;
                  const locked = locks[key];
                  return (
                    <Tooltip
                      key={key}
                      content={
                        locked
                          ? `${key} ${color} · 已锁定（点击解锁）`
                          : `${key} ${color} · 点击锁定`
                      }
                    >
                      <Button
                        variant="surface"
                        color="gray"
                        radius="small"
                        className={`palette-row${locked ? ' is-locked' : ''}`}
                        style={{ background: color, color: contrastInk(color) }}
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
                            <Lock size={11} strokeWidth={2.4} />
                          </span>
                        ) : null}
                        <span className="palette-row-hex tabular">{color}</span>
                      </Button>
                    </Tooltip>
                  );
                })}
              </Box>
            </section>

            <Flex
              gap="2"
              className="gen-action-bar"
              role="group"
              aria-label="配色生成操作"
            >
              <Tooltip
                content={
                  strategy === 'semantic'
                    ? '在各自语义色域内随机换一组配色'
                    : '在当前 Material 方案内随机换一组配色'
                }
              >
                <Button
                  variant="solid"
                  style={{ flex: 1 }}
                  onClick={() => {
                    const nextVariation = Math.floor(
                      Math.random() * 1_000_000,
                    );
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
                      applyPalette({
                        strategy: 'semantic',
                        variation: nextVariation,
                      });
                    }
                  }}
                >
                  <Shuffle size={14} aria-hidden="true" />
                  <span>换一批</span>
                </Button>
              </Tooltip>
              <Tooltip content="将 9 个分类色还原为默认值">
                <Button
                  variant="soft"
                  color="gray"
                  style={{ flex: 1 }}
                  onClick={() => {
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
                </Button>
              </Tooltip>
            </Flex>
          </div>
        </div>
      </ScrollArea>
    </section>
  );
}
