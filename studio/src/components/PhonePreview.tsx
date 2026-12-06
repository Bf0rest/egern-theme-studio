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

const LOGICAL_WIDTH = 402;
const LOGICAL_HEIGHT = 874;

function computeFitScale(availWidth: number, availHeight: number): number {
  const compact = availWidth < 600;
  const usableW = Math.max(120, availWidth - (compact ? 24 : 44));
  const usableH = Math.max(120, availHeight - (compact ? 24 : 64));
  const raw = Math.min(1, usableW / LOGICAL_WIDTH, usableH / LOGICAL_HEIGHT);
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
  const animatingFitRef = useRef<number | null>(null);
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

  const syncScaleUi = (
    nextScale: number,
    targetFit = fitScaleRef.current,
    forceAtFitSync = false,
  ) => {
    scaleRef.current = nextScale;
    if (hudLabelRef.current) {
      hudLabelRef.current.textContent = `${Math.round(nextScale * 100)}%`;
    }
    // 抽屉开关的 GPU 补间进行中跳过 isAtFit 切换，保证整个 320ms 动画零 React 重渲染。
    if (!forceAtFitSync && animatingFitRef.current !== null) return;
    const nextAtFit = Math.abs(nextScale - targetFit) <= 0.04;
    if (nextAtFit !== isAtFitRef.current) {
      isAtFitRef.current = nextAtFit;
      setIsAtFit(nextAtFit);
    }
  };

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nextFit = computeFitScale(rect.width, rect.height);
      // 抽屉开关的 GPU 补间动画已锁定同一目标比例，跳过同帧 ResizeObserver 重复复位以免打断动画。
      if (
        animatingFitRef.current !== null &&
        Math.abs(nextFit - animatingFitRef.current) <= 0.002
      ) {
        return;
      }
      const zoom = zoomRef.current;
      const activeScale =
        zoom && Number.isFinite(zoom.state?.scale)
          ? zoom.state.scale
          : scaleRef.current;
      const wasAtFit = Math.abs(activeScale - fitScaleRef.current) <= 0.04;
      const isFirstMeasure = !hasMeasuredRef.current;

      fitScaleRef.current = nextFit;
      setFitScale((prev) => (prev === nextFit ? prev : nextFit));

      // 仅在首次测量或用户仍停在适配比例时重置视图；手动缩放时保留当前状态。
      if (!zoom || (!isFirstMeasure && !wasAtFit)) return;

      hasMeasuredRef.current = true;
      suppressHudRef.current = true;
      zoom.centerView(nextFit, 0);
      const rendered =
        Number.isFinite(zoom.state?.scale) && zoom.state.scale > 0
          ? zoom.state.scale
          : nextFit;
      syncScaleUi(rendered, nextFit);
      window.requestAnimationFrame(() => {
        suppressHudRef.current = false;
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (lastAutoResetKeyRef.current === autoResetKey) return;
    lastAutoResetKeyRef.current = autoResetKey;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nextFit = computeFitScale(rect.width, rect.height);
    const duration = prefersReducedMotion() ? 0 : 320;
    fitScaleRef.current = nextFit;
    animatingFitRef.current = nextFit;
    setFitScale((prev) => (prev === nextFit ? prev : nextFit));
    suppressHudRef.current = true;

    let raf2 = 0;
    let settleTimer: number | null = null;
    // 双帧延迟：第 1 帧让 react-zoom-pan-pinch 自身的 ResizeObserver 完成测量与对界（避免同帧
    // handleResizeAlignment 取消我们的动画），第 2 帧再启动不受打断的 320ms GPU 补间。
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        const zoom = zoomRef.current;
        if (!zoom) return;
        zoom.centerView(nextFit, duration, 'easeOut');
        settleTimer = window.setTimeout(() => {
          animatingFitRef.current = null;
          suppressHudRef.current = false;
          const rendered =
            Number.isFinite(zoom.state?.scale) && zoom.state.scale > 0
              ? zoom.state.scale
              : nextFit;
          syncScaleUi(rendered, nextFit, true);
        }, duration + 60);
      });
    });

    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      animatingFitRef.current = null;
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

  const readRenderedScale = (fallback: number): number => {
    const rendered = zoomRef.current?.state?.scale;
    return typeof rendered === 'number' && Number.isFinite(rendered) && rendered > 0
      ? rendered
      : fallback;
  };

  const resetZoom = () => {
    const nextFit = fitScaleRef.current;
    const instance = zoomRef.current;
    if (!instance) return;
    const duration = prefersReducedMotion() ? 0 : 200;
    instance.centerView(nextFit, duration, 'easeOut');
    window.setTimeout(() => {
      const rendered = readRenderedScale(nextFit);
      syncScaleUi(rendered, nextFit);
    }, duration + 40);
  };

  const panningConfig = useMemo(
    () => ({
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
    [isAtFit],
  );
  const wheelConfig = useMemo(
    () => ({ step: 0.0007, excluded: ['phone-scroll'] }),
    [],
  );
  const pinchConfig = useMemo(() => ({ allowPanning: true }), []);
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
    if (!useTouchDoubleTap || event.changedTouches.length !== 1) return;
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
        if (useTouchDoubleTap || isInteractiveTarget(event.target)) return;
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
          suppressHudRef.current = true;
          ctx.centerView(fitScaleRef.current, 0);
          const rendered =
            Number.isFinite(ctx.state?.scale) && ctx.state.scale > 0
              ? ctx.state.scale
              : fitScaleRef.current;
          hasMeasuredRef.current = true;
          syncScaleUi(rendered, fitScaleRef.current);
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
          <div className="phone-shell-frame">
            <div
              className="phone-viewport"
              style={phoneStyle}
              role="region"
              aria-label="Egern iPhone 实机预览"
            >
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
