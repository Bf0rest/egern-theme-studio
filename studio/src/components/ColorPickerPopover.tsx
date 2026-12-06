import { useEffect, useState } from 'react';
import { Button, Popover, SegmentedControl } from '@radix-ui/themes';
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
      <button
        type="button"
        className={`swatch-button is-disabled${value === null ? ' is-null' : ''}`}
        style={value ? { background: value } : undefined}
        title={`${label}（切换为自定义后可编辑）`}
        aria-label={`${label} 当前不可编辑`}
        disabled
      />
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
      <button
        type="button"
        className="seed-trigger"
        aria-label={`${label}，打开取色器`}
        title={label}
      >
        <span className="seed-swatch" style={{ background: resolved }} />
        <span className="seed-hex tabular">{resolved}</span>
      </button>
    ) : (
      <button
        type="button"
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
        <div className="picker-head">
          <span className="picker-head-label" title={label}>
            {label}
          </span>
          <span className="picker-current tabular">{draftHex}</span>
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
        >
          <SegmentedControl.Item value="hex">HEX</SegmentedControl.Item>
          <SegmentedControl.Item value="hsl">HSL</SegmentedControl.Item>
        </SegmentedControl.Root>

        {inputMode === 'hex' ? (
          <div className="picker-hex-field">
            <span className="picker-hash" aria-hidden="true">
              #
            </span>
            <input
              className="picker-hex-input tabular"
              value={hexInput}
              aria-label={`${label} HEX`}
              spellCheck={false}
              autoComplete="off"
              maxLength={7}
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
            />
          </div>
        ) : (
          <div className="picker-hsl-fields">
            {HSL_FIELDS.map((field) => {
              const channelVal = hsl[field.key];
              return (
                <label className="picker-hsl-row" key={field.key}>
                  <span className="picker-hsl-name">{field.label}</span>
                  <input
                    type="range"
                    className="picker-hsl-range"
                    min={0}
                    max={field.max}
                    value={channelVal}
                    aria-label={`${label} ${field.label}`}
                    onChange={(event) => {
                      const nextVal = Number(event.target.value);
                      syncFromHsl({ ...hsl, [field.key]: nextVal });
                    }}
                  />
                  <div className="picker-hsl-num-wrap">
                    <input
                      type="number"
                      className="picker-hsl-num tabular"
                      min={0}
                      max={field.max}
                      value={channelVal}
                      aria-label={`${label} ${field.label} 数值`}
                      onChange={(event) => {
                        const raw = Number(event.target.value);
                        if (!Number.isFinite(raw)) return;
                        const clamped = Math.min(field.max, Math.max(0, Math.round(raw)));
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
                    <span className="picker-hsl-unit">{field.suffix}</span>
                  </div>
                </label>
              );
            })}
          </div>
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
          <div className="picker-action-btns">
            <Button size="1" variant="soft" color="gray" onClick={handleCancel}>
              取消
            </Button>
            <Button size="1" variant="solid" onClick={handleConfirm}>
              确认
            </Button>
          </div>
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}
