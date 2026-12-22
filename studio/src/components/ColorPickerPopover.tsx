import { useEffect, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import type { HslChannels } from '../lib/color';
import { hexToHsl, hslToHex } from '../lib/color';
import { normalizeHex } from '../theme/model';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Slider } from './ui/slider';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from './ui/dialog';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from './ui/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from './ui/tooltip';

type PickerInputMode = 'hex' | 'hsl';

const COMPACT_MEDIA = '(max-width: 1023.98px)';

function useIsCompactViewport(): boolean {
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia(COMPACT_MEDIA).matches
      : false,
  );

  useEffect(() => {
    const query = window.matchMedia(COMPACT_MEDIA);
    const handleChange = () => setCompact(query.matches);
    query.addEventListener('change', handleChange);
    return () => {
      query.removeEventListener('change', handleChange);
    };
  }, []);

  return compact;
}

function restoreBodyPointerEvents() {
  window.requestAnimationFrame(() => {
    if (document.body.style.pointerEvents === 'none') {
      document.body.style.pointerEvents = 'auto';
    }
  });
}

interface ColorPickerPopoverProps {
  value: string | null;
  fallback: string;
  label: string;
  disabled?: boolean;
  variant?: 'swatch' | 'seed';
  side?: 'left' | 'right' | 'top' | 'bottom';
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
  side = 'right',
  onOpen,
  onClose,
  onPreview,
  onChange,
}: ColorPickerPopoverProps) {
  const isCompact = useIsCompactViewport();
  const [open, setOpen] = useState(false);
  const resolved =
    normalizeHex(value ?? '') ?? normalizeHex(fallback) ?? '#000000';
  const [inputMode, setInputMode] = useState<PickerInputMode>('hex');
  const [draftHex, setDraftHex] = useState(resolved);
  const [hexInput, setHexInput] = useState(resolved.slice(1));
  const [hsl, setHsl] = useState<HslChannels>(() => hexToHsl(resolved));
  const [hslDraft, setHslDraft] = useState<Record<keyof HslChannels, string>>(
    () => ({
      h: String(hexToHsl(resolved).h),
      s: String(hexToHsl(resolved).s),
      l: String(hexToHsl(resolved).l),
    }),
  );

  useEffect(() => {
    if (!open) {
      const nextHsl = hexToHsl(resolved);
      setDraftHex(resolved);
      setHexInput(resolved.slice(1));
      setHsl(nextHsl);
      setHslDraft({
        h: String(nextHsl.h),
        s: String(nextHsl.s),
        l: String(nextHsl.l),
      });
    }
  }, [open, resolved]);

  const syncFromHex = (nextHex: string, updateHsl = true) => {
    setDraftHex(nextHex);
    setHexInput(nextHex.slice(1));
    if (updateHsl) {
      const nextHsl = hexToHsl(nextHex);
      setHsl(nextHsl);
      setHslDraft({
        h: String(nextHsl.h),
        s: String(nextHsl.s),
        l: String(nextHsl.l),
      });
    }
    onPreview?.(nextHex);
  };

  const syncFromHsl = (nextHsl: HslChannels) => {
    const nextHex = hslToHex(nextHsl.h, nextHsl.s, nextHsl.l);
    setHsl(nextHsl);
    setHslDraft({
      h: String(nextHsl.h),
      s: String(nextHsl.s),
      l: String(nextHsl.l),
    });
    setDraftHex(nextHex);
    setHexInput(nextHex.slice(1));
    onPreview?.(nextHex);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      onOpen?.();
      setDraftHex(resolved);
      setHexInput(resolved.slice(1));
      const nextHsl = hexToHsl(resolved);
      setHsl(nextHsl);
      setHslDraft({
        h: String(nextHsl.h),
        s: String(nextHsl.s),
        l: String(nextHsl.l),
      });
      setOpen(true);
    } else {
      onPreview?.(null);
      onClose?.();
      setOpen(false);
      if (isCompact) restoreBodyPointerEvents();
    }
  };

  const handleConfirm = () => {
    const finalHex = normalizeHex(hexInput) ?? draftHex;
    onPreview?.(null);
    onChange(finalHex);
    onClose?.();
    setOpen(false);
    if (isCompact) restoreBodyPointerEvents();
  };

  const handleCancel = () => {
    onPreview?.(null);
    const nextHsl = hexToHsl(resolved);
    setDraftHex(resolved);
    setHexInput(resolved.slice(1));
    setHsl(nextHsl);
    setHslDraft({
      h: String(nextHsl.h),
      s: String(nextHsl.s),
      l: String(nextHsl.l),
    });
    onClose?.();
    setOpen(false);
    if (isCompact) restoreBodyPointerEvents();
  };

  const trigger =
    variant === 'seed' ? (
      <Button
        type="button"
        variant="outline"
        className="h-8 max-w-full justify-start gap-2 px-2 font-normal"
        aria-label={`${label}，打开取色器`}
      >
        <span
          className="size-[18px] shrink-0 rounded border border-border"
          style={{ background: resolved }}
          aria-hidden="true"
        />
        <span className="font-mono text-[13px] tabular-nums">{resolved}</span>
      </Button>
    ) : (
      <Button
        type="button"
        variant="outline"
        className={`relative size-6 shrink-0 overflow-hidden rounded-md p-0 shadow-inner ${
          value === null ? 'bg-muted' : ''
        }`}
        style={value ? { background: value } : undefined}
        aria-label={`${label}，打开取色器`}
      >
        {value === null ? (
          <span
            className="absolute top-1/2 left-1/2 h-px w-5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-muted-foreground"
            aria-hidden="true"
          />
        ) : null}
      </Button>
    );

  if (disabled) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex shrink-0">
            <Button
              type="button"
              variant="outline"
              disabled
              className={`relative size-6 shrink-0 cursor-not-allowed overflow-hidden rounded-md p-0 opacity-70 ${
                value === null ? 'bg-muted' : ''
              }`}
              style={value ? { background: value } : undefined}
              aria-label={`${label} 当前不可编辑`}
            >
              {value === null ? (
                <span
                  className="absolute top-1/2 left-1/2 h-px w-5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-muted-foreground"
                  aria-hidden="true"
                />
              ) : null}
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>{label}（切换为自定义后可编辑）</TooltipContent>
      </Tooltip>
    );
  }

  const pickerBody = (
    <>
        <div className="mb-2 flex items-center justify-between gap-2">
          <span
            className="min-w-0 flex-1 truncate text-xs text-muted-foreground"
            title={label}
          >
            {label}
          </span>
          <span className="shrink-0 font-mono text-xs tabular-nums text-foreground">
            {draftHex}
          </span>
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

        <Tabs
          value={inputMode}
          onValueChange={(next) => {
            if (next === 'hex' || next === 'hsl') setInputMode(next);
          }}
          className="mt-2 gap-0"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="hex">HEX</TabsTrigger>
            <TabsTrigger value="hsl">HSL</TabsTrigger>
          </TabsList>
        </Tabs>

        {inputMode === 'hex' ? (
          <div className="relative mt-2">
            <span
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 font-mono text-xs text-muted-foreground"
              aria-hidden="true"
            >
              #
            </span>
            <Input
              className="h-8 pl-6 font-mono text-xs tracking-wider uppercase"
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
                    const nextHsl = hexToHsl(normalized);
                    setDraftHex(normalized);
                    setHsl(nextHsl);
                    setHslDraft({
                      h: String(nextHsl.h),
                      s: String(nextHsl.s),
                      l: String(nextHsl.l),
                    });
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
          <div className="mt-2 flex flex-col gap-2">
            {HSL_FIELDS.map((field) => (
              <div
                className="grid grid-cols-[14px_1fr_64px] items-center gap-2"
                key={field.key}
              >
                <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                  {field.label}
                </span>
                <Slider
                  min={0}
                  max={field.max}
                  step={1}
                  value={[hsl[field.key]]}
                  aria-label={`${label} ${field.label}`}
                  onValueChange={(next) => {
                    const channel = next[0];
                    if (typeof channel !== 'number') return;
                    syncFromHsl({ ...hsl, [field.key]: channel });
                  }}
                />
                <div className="relative">
                  <Input
                    type="number"
                    className="h-7 pr-4 pl-1.5 font-mono text-[11px] tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    min={0}
                    max={field.max}
                    value={hslDraft[field.key]}
                    aria-label={`${label} ${field.label} 数值`}
                    onChange={(event) => {
                      const raw = event.target.value;
                      setHslDraft((prev) => ({
                        ...prev,
                        [field.key]: raw,
                      }));
                      if (raw.trim() === '') return;
                      const parsed = Number(raw);
                      if (!Number.isFinite(parsed)) return;
                      const clamped = Math.min(
                        field.max,
                        Math.max(0, Math.round(parsed)),
                      );
                      syncFromHsl({ ...hsl, [field.key]: clamped });
                    }}
                    onBlur={() => {
                      setHslDraft((prev) => ({
                        ...prev,
                        [field.key]: String(hsl[field.key]),
                      }));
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
                  <span className="pointer-events-none absolute top-1/2 right-1 -translate-y-1/2 text-[10px] text-muted-foreground">
                    {field.suffix}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2">
          <span
            className="inline-flex h-4 w-9 overflow-hidden rounded border border-border"
            title={`原色 ${resolved} → 新色 ${draftHex}`}
            aria-hidden="true"
          >
            <span className="flex-1" style={{ background: resolved }} />
            <span className="flex-1" style={{ background: draftHex }} />
          </span>
          <div className="inline-flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={handleCancel}
            >
              取消
            </Button>
            <Button type="button" size="sm" onClick={handleConfirm}>
              确认
            </Button>
          </div>
        </div>
    </>
  );

  if (isCompact) {
    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogTrigger asChild>{trigger}</DialogTrigger>
        <DialogContent
          showCloseButton={false}
          overlayClassName="bg-black/35 backdrop-blur-none"
          data-vaul-no-drag=""
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          className="max-h-[min(460px,calc(100dvh-2rem))] w-[min(312px,calc(100vw-2rem))] max-w-none gap-0 overflow-y-auto rounded-xl p-3"
          aria-label={`${label} 取色器`}
        >
          <DialogTitle className="sr-only">{label} 取色器</DialogTitle>
          <DialogDescription className="sr-only">
            选择或输入颜色值，实时预览效果。
          </DialogDescription>
          {pickerBody}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>
          {label} {value ?? 'null'}
        </TooltipContent>
      </Tooltip>

      <PopoverContent
        side={side}
        align="start"
        sideOffset={10}
        collisionPadding={12}
        className="max-h-[min(460px,72dvh)] w-[280px] overflow-y-auto"
        aria-label={`${label} 取色器`}
      >
        {pickerBody}
      </PopoverContent>
    </Popover>
  );
}
