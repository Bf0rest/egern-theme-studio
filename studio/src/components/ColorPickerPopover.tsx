import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Flex,
  Popover,
  ScrollArea,
  SegmentedControl,
  Slider,
  Text,
  TextField,
  Tooltip,
} from '@radix-ui/themes';
import { HexColorPicker } from 'react-colorful';
import type { HslChannels } from '../lib/color';
import { hexToHsl, hslToHex } from '../lib/color';
import { normalizeHex } from '../theme/model';

type PickerInputMode = 'hex' | 'hsl';

interface ColorPickerPopoverProps {
  value: string | null;
  fallback: string;
  label: string;
  disabled?: boolean;
  variant?: 'swatch' | 'seed';
  onOpen?: () => void;
  onClose?: () => void;
  onPreview?: (hex: string | null) => void;
  onChange: (hex: string) => void;
}

const HSL_FIELDS: ReadonlyArray<{
  key: keyof HslChannels;
  label: string;
  max: number;
  suffix: string;
}> = [
  { key: 'h', label: 'H', max: 360, suffix: '°' },
  { key: 's', label: 'S', max: 100, suffix: '%' },
  { key: 'l', label: 'L', max: 100, suffix: '%' },
];

export function ColorPickerPopover({
  value,
  fallback,
  label,
  disabled = false,
  variant = 'swatch',
  onOpen,
  onClose,
  onPreview,
  onChange,
}: ColorPickerPopoverProps) {
  const [open, setOpen] = useState(false);
  const resolved = normalizeHex(value ?? '') ?? normalizeHex(fallback) ?? '#000000';
  const [inputMode, setInputMode] = useState<PickerInputMode>('hex');
  const [draftHex, setDraftHex] = useState(resolved);
  const [hexInput, setHexInput] = useState(resolved.slice(1));
  const [hsl, setHsl] = useState<HslChannels>(() => hexToHsl(resolved));

  useEffect(() => {
    if (!open) {
      setDraftHex(resolved);
      setHexInput(resolved.slice(1));
      setHsl(hexToHsl(resolved));
    }
  }, [open, resolved]);

  if (disabled) {
    return (
      <Tooltip content="切换为自定义后可编辑">
        <Box
          tabIndex={0}
          role="button"
          aria-disabled="true"
          className={`swatch-button is-disabled${value === null ? ' is-null' : ''}`}
          style={value ? { background: value } : undefined}
          aria-label={`${label} 当前不可编辑，切换为自定义后可编辑`}
        />
      </Tooltip>
    );
  }

  const syncFromHex = (nextHex: string, updateHsl = true) => {
    setDraftHex(nextHex);
    setHexInput(nextHex.slice(1));
    if (updateHsl) setHsl(hexToHsl(nextHex));
    onPreview?.(nextHex);
  };

  const syncFromHsl = (nextHsl: HslChannels) => {
    const nextHex = hslToHex(nextHsl.h, nextHsl.s, nextHsl.l);
    setHsl(nextHsl);
    setDraftHex(nextHex);
    setHexInput(nextHex.slice(1));
    onPreview?.(nextHex);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      onOpen?.();
      setDraftHex(resolved);
      setHexInput(resolved.slice(1));
      setHsl(hexToHsl(resolved));
      setOpen(true);
    } else {
      onPreview?.(null);
      onClose?.();
      setOpen(false);
    }
  };

  const handleConfirm = () => {
    const finalHex = normalizeHex(hexInput) ?? draftHex;
    onPreview?.(null);
    onChange(finalHex);
    onClose?.();
    setOpen(false);
  };

  const handleCancel = () => {
    onPreview?.(null);
    setDraftHex(resolved);
    setHexInput(resolved.slice(1));
    setHsl(hexToHsl(resolved));
    onClose?.();
    setOpen(false);
  };

  const trigger =
    variant === 'seed' ? (
      <Button
        variant="soft"
        color="gray"
        radius="medium"
        className="seed-trigger"
        aria-label={`${label}，打开取色器`}
        title={label}
      >
        <span className="seed-swatch" style={{ background: resolved }} />
        <span className="seed-hex tabular">{resolved}</span>
      </Button>
    ) : (
      <Button
        variant="surface"
        color="gray"
        radius="small"
        className={`swatch-button${value === null ? ' is-null' : ''}`}
        style={value ? { background: value } : undefined}
        aria-label={`${label}，打开取色器`}
        title={`${label} ${value ?? 'null'}`}
      />
    );

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger>{trigger}</Popover.Trigger>
      <Popover.Content
        className="color-picker-pop"
        side="right"
        align="start"
        sideOffset={10}
        collisionPadding={12}
        aria-label={`${label} 取色器`}
      >
        <ScrollArea
          className="picker-scroll"
          type="hover"
          scrollbars="vertical"
        >
          <div className="picker-body">
            <div className="picker-head">
              <Text as="span" size="1" className="picker-head-label" title={label}>
                {label}
              </Text>
              <Text as="span" size="1" className="picker-current tabular">
                {draftHex}
              </Text>
            </div>

            <div className="picker-canvas">
              <HexColorPicker
                color={draftHex}
                onChange={(hex) => {
                  const normalized = normalizeHex(hex);
                  if (!normalized) return;
                  syncFromHex(normalized, true);
                }}
              />
            </div>

            <SegmentedControl.Root
              className="picker-mode-tabs"
              size="1"
              value={inputMode}
              onValueChange={(next) => {
                if (next === 'hex' || next === 'hsl') setInputMode(next);
              }}
              aria-label="颜色输入格式"
            >
              <SegmentedControl.Item value="hex">HEX</SegmentedControl.Item>
              <SegmentedControl.Item value="hsl">HSL</SegmentedControl.Item>
            </SegmentedControl.Root>

            {inputMode === 'hex' ? (
              <TextField.Root
                className="picker-hex-input"
                size="1"
                variant="surface"
                value={hexInput}
                aria-label={`${label} HEX`}
                spellCheck={false}
                autoComplete="off"
                maxLength={6}
                onChange={(event) => {
                  const cleaned = event.target.value
                    .replace(/[^0-9a-f]/gi, '')
                    .slice(0, 6)
                    .toUpperCase();
                  setHexInput(cleaned);
                  if (cleaned.length === 6) {
                    const normalized = normalizeHex(cleaned);
                    if (normalized) {
                      setDraftHex(normalized);
                      setHsl(hexToHsl(normalized));
                      onPreview?.(normalized);
                    }
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    handleConfirm();
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    handleCancel();
                  }
                }}
                onBlur={() => {
                  const normalized = normalizeHex(hexInput);
                  if (normalized) {
                    syncFromHex(normalized, true);
                  } else {
                    setHexInput(draftHex.slice(1));
                  }
                }}
              >
                <TextField.Slot>#</TextField.Slot>
              </TextField.Root>
            ) : (
              <Flex direction="column" gap="2" className="picker-hsl-fields">
                {HSL_FIELDS.map((field) => {
                  const channelVal = hsl[field.key];
                  return (
                    <Box className="picker-hsl-row" key={field.key}>
                      <Text as="span" size="1" className="picker-hsl-name">
                        {field.label}
                      </Text>
                      <Slider
                        className="picker-hsl-slider"
                        size="1"
                        min={0}
                        max={field.max}
                        step={1}
                        value={[channelVal]}
                        aria-label={`${label} ${field.label} 通道`}
                        onValueChange={(next) => {
                          const nextVal = next[0];
                          if (typeof nextVal !== 'number') return;
                          syncFromHsl({ ...hsl, [field.key]: nextVal });
                        }}
                      />
                      <TextField.Root
                        className="picker-hsl-num"
                        size="1"
                        variant="surface"
                        type="number"
                        min={0}
                        max={field.max}
                        value={channelVal}
                        aria-label={`${label} ${field.label} 数值`}
                        onChange={(event) => {
                          const raw = event.target.value;
                          // 清空输入框时 Number('') === 0，会误把通道归零；先跳过空值。
                          if (raw === '') return;
                          const next = Number(raw);
                          if (!Number.isFinite(next)) return;
                          const clamped = Math.min(
                            field.max,
                            Math.max(0, Math.round(next)),
                          );
                          syncFromHsl({ ...hsl, [field.key]: clamped });
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            handleConfirm();
                          } else if (event.key === 'Escape') {
                            event.preventDefault();
                            handleCancel();
                          }
                        }}
                      />
                      <Text as="span" size="1" className="picker-hsl-unit">
                        {field.suffix}
                      </Text>
                    </Box>
                  );
                })}
              </Flex>
            )}

            <div className="picker-actions">
              <span
                className="picker-compare"
                title={`原色 ${resolved} → 新色 ${draftHex}`}
                aria-hidden="true"
              >
                <span style={{ background: resolved }} />
                <span style={{ background: draftHex }} />
              </span>
              <Flex align="center" gap="2" className="picker-action-btns">
                <Button
                  size="1"
                  variant="soft"
                  color="gray"
                  onClick={handleCancel}
                >
                  取消
                </Button>
                <Button size="1" variant="solid" onClick={handleConfirm}>
                  确认
                </Button>
              </Flex>
            </div>
          </div>
        </ScrollArea>
      </Popover.Content>
    </Popover.Root>
  );
}
