import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './ui/button';

export const TOUR_STORAGE_KEY = 'egern-theme-studio-tour-v1';

interface TourStep {
  selector: string;
  placement: 'top' | 'bottom';
  text: string;
}

const MOBILE_STEPS: readonly TourStep[] = [
  {
    selector: '[data-tour="mobile-mode-menu"]',
    placement: 'bottom',
    text: '切换配色模式，默认：单模',
  },
  {
    selector: '[data-tour="mobile-roll"]',
    placement: 'top',
    text: '点击随机生成配色，默认：单模',
  },
  {
    selector: '[data-tour="mobile-mode-fab"]',
    placement: 'bottom',
    text: '切换深/浅配色预览',
  },
];

const WIDE_STEPS: readonly TourStep[] = [
  {
    selector: '[data-tour="pc-roll-menu"]',
    placement: 'top',
    text: '切换配色模式，默认：单模',
  },
  {
    selector: '[data-tour="pc-roll"]',
    placement: 'top',
    text: '点击随机生成配色，默认：单模',
  },
  {
    selector: '[data-tour="pc-mode-tabs"]',
    placement: 'bottom',
    text: '切换深/浅配色预览',
  },
];

interface TargetRect {
  left: number;
  top: number;
  width: number;
  height: number;
  radius: number;
}

interface OnboardingTourProps {
  tier: 'wide' | 'mobile';
}

function readTourCompleted(): boolean {
  try {
    return window.localStorage.getItem(TOUR_STORAGE_KEY) === 'done';
  } catch {
    return true;
  }
}

function writeTourCompleted(): void {
  try {
    window.localStorage.setItem(TOUR_STORAGE_KEY, 'done');
  } catch {
    // 隐私模式禁用 localStorage 时忽略持久化。
  }
}

function isTargetVisible(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.closest('[aria-hidden="true"]')) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  if (Number.parseFloat(style.opacity || '1') <= 0.05) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  if (
    rect.right <= 0 ||
    rect.left >= window.innerWidth ||
    rect.bottom <= 0 ||
    rect.top >= window.innerHeight
  ) {
    return false;
  }
  return true;
}

export function OnboardingTour({ tier }: OnboardingTourProps) {
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const prevTierRef = useRef(tier);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const hasFocusedTourRef = useRef(false);
  const skipButtonRef = useRef<HTMLButtonElement>(null);
  const nextButtonRef = useRef<HTMLButtonElement>(null);

  const steps = tier === 'mobile' ? MOBILE_STEPS : WIDE_STEPS;

  const finishTour = useCallback(() => {
    writeTourCompleted();
    setActive(false);
    setTargetRect(null);
    hasFocusedTourRef.current = false;
    const prev = prevFocusRef.current;
    prevFocusRef.current = null;
    if (prev && prev.isConnected) {
      window.requestAnimationFrame(() => prev.focus({ preventScroll: true }));
    }
  }, []);

  useEffect(() => {
    if (readTourCompleted()) return;
    const timer = window.setTimeout(() => {
      setStepIndex(0);
      setActive(true);
    }, 350);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (prevTierRef.current === tier) return;
    prevTierRef.current = tier;
    if (!active) return;
    setStepIndex(0);
    setTargetRect(null);
  }, [active, tier]);

  const measureTarget = useCallback(() => {
    if (!active) return;
    const step = steps[stepIndex];
    if (!step) {
      finishTour();
      return;
    }
    const el = document.querySelector(step.selector);
    if (!el || !isTargetVisible(el)) {
      if (stepIndex < steps.length - 1) {
        setStepIndex((prev) => prev + 1);
      } else {
        finishTour();
      }
      return;
    }
    const rect = el.getBoundingClientRect();
    const pad = 6;
    const margin = 4;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const computedRadius = Number.parseFloat(
      window.getComputedStyle(el).borderRadius || '12',
    );
    const radius = Number.isFinite(computedRadius)
      ? Math.min(999, computedRadius + pad)
      : 16;

    const clampedLeft = Math.max(margin, rect.left - pad);
    const clampedTop = Math.max(margin, rect.top - pad);
    const clampedRight = Math.min(viewportW - margin, rect.right + pad);
    const clampedBottom = Math.min(viewportH - margin, rect.bottom + pad);
    const width = Math.min(
      Math.max(0, viewportW - margin * 2),
      Math.max(24, clampedRight - clampedLeft),
    );
    const height = Math.min(
      Math.max(0, viewportH - margin * 2),
      Math.max(24, clampedBottom - clampedTop),
    );
    const left = Math.max(margin, Math.min(clampedLeft, viewportW - margin - width));
    const top = Math.max(margin, Math.min(clampedTop, viewportH - margin - height));

    setTargetRect({ left, top, width, height, radius });
  }, [active, finishTour, stepIndex, steps]);

  useLayoutEffect(() => {
    if (!active) return;
    measureTarget();
    const rafId = window.requestAnimationFrame(measureTarget);
    return () => window.cancelAnimationFrame(rafId);
  }, [active, measureTarget]);

  useEffect(() => {
    if (!active || !targetRect || hasFocusedTourRef.current) return;
    hasFocusedTourRef.current = true;
    const activeEl = document.activeElement;
    prevFocusRef.current = activeEl instanceof HTMLElement ? activeEl : null;
    nextButtonRef.current?.focus({ preventScroll: true });
  }, [active, targetRect]);

  useEffect(() => {
    if (!active) return;
    const handleUpdate = () => measureTarget();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finishTour();
        return;
      }
      if (event.key === 'Tab') {
        const skipBtn = skipButtonRef.current;
        const nextBtn = nextButtonRef.current;
        if (!skipBtn || !nextBtn) return;
        event.preventDefault();
        const activeEl = document.activeElement;
        if (event.shiftKey) {
          (activeEl === skipBtn ? nextBtn : skipBtn).focus();
        } else {
          (activeEl === nextBtn ? skipBtn : nextBtn).focus();
        }
      }
    };
    window.addEventListener('resize', handleUpdate);
    window.addEventListener('orientationchange', handleUpdate);
    window.addEventListener('scroll', handleUpdate, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', handleUpdate);
      window.removeEventListener('orientationchange', handleUpdate);
      window.removeEventListener('scroll', handleUpdate, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [active, finishTour, measureTarget]);

  if (!active || !targetRect) return null;

  const step = steps[stepIndex];
  if (!step) return null;

  const cardWidth = 272;
  const cardGap = 12;
  const estCardHeight = 96;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;

  const targetCenterX = targetRect.left + targetRect.width / 2;
  const cardLeft = Math.max(
    12,
    Math.min(viewportWidth - cardWidth - 12, targetCenterX - cardWidth / 2),
  );

  const canPlaceTop = targetRect.top - cardGap - estCardHeight >= 12;
  const canPlaceBottom =
    targetRect.top + targetRect.height + cardGap + estCardHeight <=
    viewportHeight - 12;
  const resolvedPlacement =
    step.placement === 'top'
      ? canPlaceTop || !canPlaceBottom
        ? 'top'
        : 'bottom'
      : canPlaceBottom || !canPlaceTop
        ? 'bottom'
        : 'top';

  const cardPositionStyle =
    resolvedPlacement === 'top'
      ? {
          left: cardLeft,
          bottom: Math.max(12, viewportHeight - (targetRect.top - cardGap)),
        }
      : {
          left: cardLeft,
          top: Math.min(
            viewportHeight - estCardHeight - 12,
            targetRect.top + targetRect.height + cardGap,
          ),
        };

  const isLast = stepIndex >= steps.length - 1;

  return createPortal(
    <div
      className="fixed inset-0 z-[120]"
      role="dialog"
      aria-modal="true"
      aria-label="新手引导"
      data-tour-dialog="true"
    >
      <div
        className="fixed inset-0 touch-none"
        onClick={(event) => event.stopPropagation()}
        aria-hidden="true"
      />

      <div
        aria-hidden="true"
        className="pointer-events-none fixed"
        style={{
          left: targetRect.left,
          top: targetRect.top,
          width: targetRect.width,
          height: targetRect.height,
          borderRadius: targetRect.radius,
          boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.62)',
          border: '2px solid rgba(99, 102, 241, 0.85)',
          transition:
            'left 240ms cubic-bezier(0.22, 1, 0.36, 1), top 240ms cubic-bezier(0.22, 1, 0.36, 1), width 240ms cubic-bezier(0.22, 1, 0.36, 1), height 240ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 240ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />

      <div
        className="fixed w-[272px] rounded-xl border border-border bg-popover p-3.5 text-popover-foreground shadow-2xl"
        style={{
          ...cardPositionStyle,
          transition: 'left 240ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-medium leading-snug text-popover-foreground">
            {step.text}
          </p>
          <span className="shrink-0 text-xs text-muted-foreground tabular">
            {stepIndex + 1}/{steps.length}
          </span>
        </div>

        <div className="mt-3 flex items-center justify-end gap-1.5">
          <Button
            ref={skipButtonRef}
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground"
            onClick={finishTour}
          >
            跳过
          </Button>
          <Button
            ref={nextButtonRef}
            type="button"
            variant="default"
            size="sm"
            className="h-7 px-3 text-xs"
            onClick={() => {
              if (isLast) {
                finishTour();
              } else {
                setStepIndex((prev) => prev + 1);
              }
            }}
          >
            {isLast ? '开始使用' : '下一步'}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
