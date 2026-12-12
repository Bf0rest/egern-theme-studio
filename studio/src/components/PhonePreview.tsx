import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, TouchEvent as ReactTouchEvent } from 'react';
import type { ReactZoomPanPinchRef } from 'react-zoom-pan-pinch';
import { TransformComponent, TransformWrapper } from 'react-zoom-pan-pinch';
import { RotateCcw } from 'lucide-react';
import type { IosIconName } from './IosIcon';
import { IosIcon } from './IosIcon';
import { Button } from './ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from './ui/tooltip';
import type { Mode, ThemeState, TokenKey } from '../theme/model';
import { buildPhoneStyle } from '../theme/phone';
import { AnalyticsPage } from './phone/AnalyticsPage';
import type { ConnectionFilter } from './phone/ConnectionsPage';
import { ConnectionsPage } from './phone/ConnectionsPage';
import { PoliciesPage } from './phone/PoliciesPage';
import { ToolsPage } from './phone/ToolsPage';
import { SettingsPage } from './phone/SettingsPage';

export type InteractiveTabId = 'analytics' | 'policies' | 'tools' | 'settings';

export interface ScrollRequest {
  section: 'top' | 'hostname';
  nonce: number;
}

export interface PhonePreviewProps {
  theme: ThemeState;
  mode: Mode;
  hoverToken: TokenKey | null;
  activeTab: InteractiveTabId;
  onTabChange: (tab: InteractiveTabId) => void;
  connectionsOpen?: boolean;
  connectionsFilter?: ConnectionFilter | null;
  onOpenConnections?: (filter?: ConnectionFilter) => void;
  onCloseConnections?: () => void;
  scrollRequest?: ScrollRequest | null;
  mobileDock?: ReactNode;
  enableTouchDoubleTap?: boolean;
  autoResetKey?: boolean | number;
  zoomDisabled?: boolean;
  onToggleMode?: () => void;
}

interface InteractiveTabItem {
  id: InteractiveTabId;
  label: string;
  icon: IosIconName;
}

const INTERACTIVE_TABS: readonly InteractiveTabItem[] = [
  { id: 'analytics', label: 'Analytics', icon: 'waveform' },
  { id: 'policies', label: 'Policies', icon: 'airplane' },
  { id: 'tools', label: 'Tools', icon: 'tray_2' },
  { id: 'settings', label: 'Settings', icon: 'gear' },
];

const PAGE_TITLE: Record<InteractiveTabId, string> = {
  analytics: 'Analytics',
  policies: 'Policies',
  tools: 'Tools',
  settings: 'Appearance',
};

export const PHONE_LOGICAL_WIDTH = 432;
export const PHONE_LOGICAL_HEIGHT = 904;

export function computeFitScale(availWidth: number, availHeight: number): number {
  const compact = availWidth < 600;
  const usableW = Math.max(120, availWidth - (compact ? 24 : 44));
  const usableH = Math.max(120, availHeight - (compact ? 24 : 60));
  const raw = Math.min(
    1,
    usableW / PHONE_LOGICAL_WIDTH,
    usableH / PHONE_LOGICAL_HEIGHT,
  );
  return Math.max(0.24, Number(raw.toFixed(3)));
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    Boolean(
      target.closest(
        'button, a, input, [role="button"], .settings-row, .stat-card--interactive, .rule-card--interactive, .policy-node, .tab-item, .conn-filter-chip, .conn-chip',
      ),
    )
  );
}

export function PhonePreview({
  theme,
  mode,
  hoverToken,
  activeTab,
  onTabChange,
  connectionsOpen = false,
  connectionsFilter = null,
  onOpenConnections,
  onCloseConnections,
  scrollRequest,
  mobileDock,
  enableTouchDoubleTap = false,
  autoResetKey,
  zoomDisabled = false,
  onToggleMode,
}: PhonePreviewProps) {
  const [stopped, setStopped] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [fitScale, setFitScale] = useState(0.76);
  const [isAtFit, setIsAtFit] = useState(true);
  const [zoomHudVisible, setZoomHudVisible] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const hudLabelRef = useRef<HTMLSpanElement>(null);
  const zoomRef = useRef<ReactZoomPanPinchRef | null>(null);
  const fitScaleRef = useRef(0.76);
  const scaleRef = useRef(0.76);
  const isAtFitRef = useRef(true);
  const zoomHudTimerRef = useRef<number | null>(null);
  const suppressHudRef = useRef(true);
  const hasMeasuredRef = useRef(false);
  const lastAutoResetKeyRef = useRef(autoResetKey);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrolledRef = useRef(false);
  const scrollPositions = useRef<Record<InteractiveTabId, number>>({
    analytics: 0,
    policies: 0,
    tools: 0,
    settings: 0,
  });

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const syncScaleUi = (nextScale: number, targetFit = fitScaleRef.current) => {
    scaleRef.current = nextScale;
    if (hudLabelRef.current) {
      hudLabelRef.current.textContent = `${Math.round(nextScale * 100)}%`;
    }
    const nextAtFit = Math.abs(nextScale - targetFit) <= 0.04;
    if (nextAtFit !== isAtFitRef.current) {
      isAtFitRef.current = nextAtFit;
      setIsAtFit(nextAtFit);
    }
  };

  const readRenderedScale = (fallback: number): number => {
    const rendered = zoomRef.current?.state?.scale;
    return typeof rendered === 'number' && Number.isFinite(rendered) && rendered > 0
      ? rendered
      : fallback;
  };

  const centerStageView = (
    instance: ReactZoomPanPinchRef,
    scale: number,
    animationTime = 0,
    animationType: 'easeOut' = 'easeOut',
  ) => {
    const stage = stageRef.current;
    if (stage && stage.clientWidth > 0 && stage.clientHeight > 0) {
      const posX = Math.round((stage.clientWidth - PHONE_LOGICAL_WIDTH * scale) / 2);
      const posY = Math.round((stage.clientHeight - PHONE_LOGICAL_HEIGHT * scale) / 2);
      instance.setTransform(posX, posY, scale, animationTime, animationType);
      return;
    }
    instance.centerView(scale, animationTime, animationType);
  };

  const measureFitScale = (): number | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (width <= 0 || height <= 0) return null;
    const nextFit = computeFitScale(width, height);
    fitScaleRef.current = nextFit;
    setFitScale((prev) => (prev === nextFit ? prev : nextFit));
    return nextFit;
  };

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let hudRafId: number | null = null;
    let orientationRafId: number | null = null;
    const measure = () => {
      const prevFit = fitScaleRef.current;
      const nextFit = measureFitScale();
      if (nextFit === null) return;
      const zoom = zoomRef.current;
      const activeScale =
        zoom && Number.isFinite(zoom.state?.scale)
          ? zoom.state.scale
          : scaleRef.current;
      const wasAtFit = Math.abs(activeScale - prevFit) <= 0.04;
      const isFirstMeasure = !hasMeasuredRef.current;

      // 仅在首次测量或用户仍停在适配比例时重置视图；手动缩放时保留当前状态。
      if (!zoom || (!isFirstMeasure && !wasAtFit)) {
        if (zoom) syncScaleUi(activeScale, nextFit);
        return;
      }

      hasMeasuredRef.current = true;
      suppressHudRef.current = true;
      centerStageView(zoom, nextFit, 0);
      const rendered = readRenderedScale(nextFit);
      syncScaleUi(rendered, nextFit);
      if (hudRafId !== null) window.cancelAnimationFrame(hudRafId);
      hudRafId = window.requestAnimationFrame(() => {
        hudRafId = null;
        suppressHudRef.current = false;
      });
    };
    const handleOrientationChange = () => {
      if (orientationRafId !== null) window.cancelAnimationFrame(orientationRafId);
      orientationRafId = window.requestAnimationFrame(() => {
        orientationRafId = null;
        measure();
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    window.addEventListener('orientationchange', handleOrientationChange);
    return () => {
      observer.disconnect();
      window.removeEventListener('orientationchange', handleOrientationChange);
      if (hudRafId !== null) window.cancelAnimationFrame(hudRafId);
      if (orientationRafId !== null) window.cancelAnimationFrame(orientationRafId);
    };
  }, []);

  useLayoutEffect(() => {
    if (lastAutoResetKeyRef.current === autoResetKey) return;
    lastAutoResetKeyRef.current = autoResetKey;
    const nextFit = measureFitScale() ?? fitScaleRef.current;
    const activeScale = readRenderedScale(scaleRef.current);
    const isClosing = autoResetKey === false;
    // 抽屉开关本身由外层纯 CSS GPU 合成线程驱动；收起时或用户此前手动放大过预览时静默复位回最新适配比例。
    if (
      !isClosing &&
      isAtFitRef.current &&
      Math.abs(activeScale - nextFit) <= 0.04
    ) {
      return;
    }
    const zoom = zoomRef.current;
    if (!zoom) return;
    suppressHudRef.current = true;
    setZoomHudVisible(false);
    centerStageView(zoom, nextFit, 0);
    const rendered = readRenderedScale(nextFit);
    syncScaleUi(rendered, nextFit);
    const rafId = window.requestAnimationFrame(() => {
      suppressHudRef.current = false;
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      suppressHudRef.current = false;
    };
  }, [autoResetKey]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    // 手势拦截只作用于画布容器，避免影响页面其余可滚动区域。
    const preventPageGesture = (event: Event) => {
      if (event.cancelable) event.preventDefault();
    };
    const handleMultiTouchMove = (event: TouchEvent) => {
      if (event.touches.length > 1 && event.cancelable) {
        event.preventDefault();
      }
    };
    const handleStageWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      if (event.cancelable) event.preventDefault();
      const target = event.target;
      if (target instanceof Element && target.closest('.phone-scroll')) {
        const nextScale = Math.min(
          2.2,
          Math.max(0.24, scaleRef.current * Math.exp(-event.deltaY * 0.01)),
        );
        zoomRef.current?.zoomToPoint(nextScale, event.clientX, event.clientY, 0);
      }
    };

    stage.addEventListener('gesturestart', preventPageGesture, { passive: false });
    stage.addEventListener('gesturechange', preventPageGesture, { passive: false });
    stage.addEventListener('gestureend', preventPageGesture, { passive: false });
    stage.addEventListener('touchmove', handleMultiTouchMove, { passive: false });
    stage.addEventListener('wheel', handleStageWheel, { passive: false });

    return () => {
      stage.removeEventListener('gesturestart', preventPageGesture);
      stage.removeEventListener('gesturechange', preventPageGesture);
      stage.removeEventListener('gestureend', preventPageGesture);
      stage.removeEventListener('touchmove', handleMultiTouchMove);
      stage.removeEventListener('wheel', handleStageWheel);
    };
  }, []);

  const phoneStyle = useMemo(() => buildPhoneStyle(theme, mode), [theme, mode]);

  const applyScrollState = (scrollTop: number) => {
    const screen = screenRef.current;
    if (screen) {
      const collapse = Math.min(1, Math.max(0, scrollTop / 36));
      screen.style.setProperty('--collapse', collapse.toFixed(3));
    }
    const nextScrolled = scrollTop > 3;
    if (nextScrolled !== scrolledRef.current) {
      scrolledRef.current = nextScrolled;
      setScrolled(nextScrolled);
    }
  };

  const isConnections = activeTab === 'analytics' && connectionsOpen;
  const scrollKey = isConnections ? 'connections' : activeTab;

  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll) return;
    const saved =
      scrollKey === 'connections' ? 0 : scrollPositions.current[scrollKey];
    scroll.scrollTop = saved;
    applyScrollState(saved);
  }, [scrollKey]);

  useEffect(() => {
    if (!scrollRequest) return;
    const id = window.requestAnimationFrame(() => {
      const scroll = scrollRef.current;
      if (!scroll) return;
      if (scrollRequest.section === 'top') {
        scroll.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const target = scroll.querySelector<HTMLElement>(
        `[data-section="${scrollRequest.section}"]`,
      );
      if (!target) return;
      scroll.scrollTo({
        top: Math.max(0, target.offsetTop - 114),
        behavior: 'smooth',
      });
    });
    return () => window.cancelAnimationFrame(id);
  }, [scrollRequest, scrollKey]);

  const handleScroll = () => {
    const scroll = scrollRef.current;
    if (!scroll) return;
    if (scrollKey !== 'connections') {
      scrollPositions.current[scrollKey] = scroll.scrollTop;
    }
    applyScrollState(scroll.scrollTop);
  };

  const selectTab = (tab: InteractiveTabId) => {
    if (tab === activeTab) {
      if (isConnections) onCloseConnections?.();
      return;
    }
    const scroll = scrollRef.current;
    if (scroll && scrollKey !== 'connections') {
      scrollPositions.current[scrollKey] = scroll.scrollTop;
    }
    if (isConnections) onCloseConnections?.();
    onTabChange(tab);
  };

  const page = useMemo(
    () =>
      activeTab === 'analytics' ? (
        isConnections ? (
          <ConnectionsPage initialFilter={connectionsFilter} />
        ) : (
          <AnalyticsPage onOpenConnections={onOpenConnections} />
        )
      ) : activeTab === 'policies' ? (
        <PoliciesPage />
      ) : activeTab === 'tools' ? (
        <ToolsPage />
      ) : (
        <SettingsPage mode={mode} onToggleMode={onToggleMode} />
      ),
    [
      activeTab,
      connectionsFilter,
      isConnections,
      mode,
      onOpenConnections,
      onToggleMode,
    ],
  );

  useEffect(() => {
    return () => {
      if (zoomHudTimerRef.current !== null) {
        window.clearTimeout(zoomHudTimerRef.current);
      }
    };
  }, []);

  const revealZoomHud = () => {
    setZoomHudVisible(true);
    if (zoomHudTimerRef.current !== null) {
      window.clearTimeout(zoomHudTimerRef.current);
    }
    zoomHudTimerRef.current = window.setTimeout(() => {
      setZoomHudVisible(false);
      zoomHudTimerRef.current = null;
    }, 1400);
  };

  const resetZoom = () => {
    const nextFit = measureFitScale() ?? fitScaleRef.current;
    const instance = zoomRef.current;
    if (!instance) return;
    const duration = prefersReducedMotion() ? 0 : 200;
    centerStageView(instance, nextFit, duration, 'easeOut');
    window.setTimeout(() => {
      const rendered = readRenderedScale(nextFit);
      syncScaleUi(rendered, nextFit);
    }, duration + 40);
  };

  const panningConfig = useMemo(
    () => ({
      disabled: zoomDisabled,
      excluded: isAtFit
        ? [
            'phone-scroll',
            'phone-tabbar',
            'phone-fab',
            'stop-pill',
            'nav-circle-btn',
            'stat-card--interactive',
            'rule-card--interactive',
            'conn-filter-chip',
            'settings-row',
          ]
        : [
            'phone-tabbar',
            'phone-fab',
            'stop-pill',
            'nav-circle-btn',
            'stat-card--interactive',
            'rule-card--interactive',
            'conn-filter-chip',
            'settings-row',
          ],
    }),
    [isAtFit, zoomDisabled],
  );
  const wheelConfig = useMemo(
    () => ({ disabled: zoomDisabled, step: 0.0007, excluded: ['phone-scroll'] }),
    [zoomDisabled],
  );
  const pinchConfig = useMemo(
    () => ({ disabled: zoomDisabled, allowPanning: true }),
    [zoomDisabled],
  );
  const doubleClickConfig = useMemo(() => ({ disabled: true }), []);

  const isMobileDock = mobileDock != null;
  const useTouchDoubleTap = enableTouchDoubleTap || isMobileDock;

  const handleStageTouchStart = (event: ReactTouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    touchStartRef.current = touch
      ? { x: touch.clientX, y: touch.clientY }
      : null;
    if (event.touches.length > 1) lastTapRef.current = null;
  };

  const handleStageTouchMove = (event: ReactTouchEvent<HTMLDivElement>) => {
    if (event.touches.length > 1) {
      lastTapRef.current = null;
      return;
    }
    const start = touchStartRef.current;
    const touch = event.touches[0];
    if (!start || !touch) return;
    if (Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 12) {
      lastTapRef.current = null;
    }
  };

  const handleStageTouchEnd = (event: ReactTouchEvent<HTMLDivElement>) => {
    touchStartRef.current = null;
    if (zoomDisabled || !useTouchDoubleTap || event.changedTouches.length !== 1)
      return;
    if (isInteractiveTarget(event.target)) {
      lastTapRef.current = null;
      return;
    }
    const touch = event.changedTouches[0];
    const now = Date.now();
    const prev = lastTapRef.current;
    if (
      prev &&
      now - prev.time < 320 &&
      Math.hypot(touch.clientX - prev.x, touch.clientY - prev.y) < 32
    ) {
      lastTapRef.current = null;
      // 阻止 iOS 紧随 touchend 派发的合成 mousedown/dblclick 打断复位动画
      if (event.cancelable) event.preventDefault();
      // 延后到下一帧，等 react-zoom-pan-pinch 自身的 window touchend 收尾完毕再启动复位动画
      window.requestAnimationFrame(() => {
        resetZoom();
        revealZoomHud();
      });
      return;
    }
    lastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };
  };

  const stageCanvas = (
    <div
      className={`phone-canvas-stage${isAtFit ? '' : ' is-zoomed'}`}
      ref={stageRef}
      onTouchStart={handleStageTouchStart}
      onTouchMove={handleStageTouchMove}
      onTouchEnd={handleStageTouchEnd}
      onDoubleClick={(event) => {
        if (zoomDisabled || useTouchDoubleTap || isInteractiveTarget(event.target))
          return;
        resetZoom();
        revealZoomHud();
      }}
    >
      <TransformWrapper
        ref={zoomRef}
        initialScale={fitScale}
        minScale={0.2}
        maxScale={2.2}
        limitToBounds
        centerZoomedOut
        centerOnInit
        doubleClick={doubleClickConfig}
        pinch={pinchConfig}
        wheel={wheelConfig}
        panning={panningConfig}
        onInit={(ctx) => {
          const nextFit = measureFitScale() ?? fitScaleRef.current;
          suppressHudRef.current = true;
          centerStageView(ctx, nextFit, 0);
          const rendered =
            Number.isFinite(ctx.state?.scale) && ctx.state.scale > 0
              ? ctx.state.scale
              : nextFit;
          hasMeasuredRef.current = true;
          syncScaleUi(rendered, nextFit);
          window.requestAnimationFrame(() => {
            suppressHudRef.current = false;
          });
        }}
        onTransform={(_ctx, state) => {
          const prevScale = scaleRef.current;
          syncScaleUi(state.scale);
          if (!suppressHudRef.current && Math.abs(state.scale - prevScale) > 0.005) {
            revealZoomHud();
          }
        }}
      >
        <TransformComponent>
          <div className="phone-shell-unit">
            <div className="phone-shell-shadow" aria-hidden="true" />
            <div className="phone-shell-frame">
              <span className="phone-antenna phone-antenna--tl" aria-hidden="true" />
            <span className="phone-antenna phone-antenna--tr" aria-hidden="true" />
            <span className="phone-antenna phone-antenna--bl" aria-hidden="true" />
            <span className="phone-antenna phone-antenna--br" aria-hidden="true" />

            <div className="phone-shell-bezel">
              <span className="phone-earpiece" aria-hidden="true" />
              <div
                className="phone-viewport"
                style={phoneStyle}
                role="region"
                aria-label="Egern iPhone 实机预览"
              >
                <div className="phone-dynamic-island" aria-hidden="true" />
                <div
                  className={`phone-screen${scrolled ? ' is-scrolled' : ''}${isConnections ? ' is-root-bg' : ''}`}
                  ref={screenRef}
                  data-hover-token={hoverToken ?? undefined}
                >
                <div className="phone-top-scrim" aria-hidden="true" />

                <div className="phone-navbar">
                  <div className="nav-side nav-side-left">
                    {isConnections ? (
                      <button
                        type="button"
                        className="nav-circle-btn"
                        aria-label="返回 Analytics"
                        title="返回 Analytics"
                        onClick={onCloseConnections}
                      >
                        <IosIcon name="chevron_left" size={20} />
                      </button>
                    ) : activeTab === 'analytics' ? (
                      <span className="nav-circle-btn" aria-hidden="true">
                        <IosIcon name="square_favorites_alt" size={20} />
                      </span>
                    ) : activeTab === 'settings' ? (
                      <span className="nav-circle-btn" aria-hidden="true">
                        <IosIcon name="chevron_left" size={20} />
                      </span>
                    ) : null}
                  </div>

                  <span
                    className={`nav-center-title${activeTab === 'tools' ? ' is-always-visible' : ''}`}
                    aria-hidden={!scrolled && activeTab !== 'tools'}
                  >
                    {isConnections ? 'Connections' : PAGE_TITLE[activeTab]}
                  </span>

                  <div className="nav-side nav-side-right">
                    {isConnections ? (
                      <span className="nav-circle-btn" role="img" aria-label="更多选项">
                        <IosIcon name="ellipsis_circle" size={21} />
                      </span>
                    ) : activeTab === 'analytics' ? (
                      <button
                        type="button"
                        className="stop-pill"
                        data-token="accent"
                        aria-pressed={stopped}
                        onClick={() => setStopped((previous) => !previous)}
                      >
                        <span>{stopped ? 'Start' : 'Stop'}</span>
                      </button>
                    ) : activeTab === 'policies' ? (
                      <span className="nav-circle-btn" role="img" aria-label="更多选项">
                        <IosIcon name="ellipsis_circle" size={21} />
                      </span>
                    ) : null}
                  </div>
                </div>

                <div
                  className={`phone-scroll${isConnections ? ' phone-scroll--root-bg' : ''}`}
                  ref={scrollRef}
                  onScroll={handleScroll}
                  data-token={isConnections ? 'background' : 'groupedBackground'}
                >
                  {page}
                </div>

                {activeTab === 'analytics' && !isConnections ? (
                  <button
                    type="button"
                    className="phone-fab"
                    data-token="accent"
                    aria-label="添加"
                  >
                    <IosIcon name="plus" size={25} />
                  </button>
                ) : null}

                <nav
                  className="phone-tabbar"
                  data-token="tabBarBackground"
                  aria-label="主导航"
                >
                  {INTERACTIVE_TABS.map((tab) => {
                    const active = tab.id === activeTab;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        className={`tab-item${active ? ' is-active' : ''}`}
                        data-token={active ? 'accent' : undefined}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => selectTab(tab.id)}
                      >
                        <IosIcon name={tab.icon} size={25} />
                        <span className="tab-label">{tab.label}</span>
                      </button>
                    );
                  })}
                </nav>
                </div>
              </div>
            </div>
          </div>
          </div>
        </TransformComponent>
      </TransformWrapper>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            className={`canvas-zoom-hud tabular${zoomHudVisible ? ' is-visible' : ''}`}
            tabIndex={zoomHudVisible ? 0 : -1}
            aria-hidden={!zoomHudVisible}
            aria-label="复位画布缩放"
            onClick={() => {
              resetZoom();
              revealZoomHud();
            }}
          >
            <span ref={hudLabelRef}>{Math.round(fitScale * 100)}%</span>
            {!isAtFit ? <RotateCcw size={11} aria-hidden="true" /> : null}
          </Button>
        </TooltipTrigger>
        <TooltipContent>点击复位画布缩放</TooltipContent>
      </Tooltip>
    </div>
  );

  if (!isMobileDock) {
    return stageCanvas;
  }

  return (
    <div className="phone-preview-with-dock">
      {stageCanvas}
      <div className="mobile-bottom-dock">{mobileDock}</div>
    </div>
  );
}
