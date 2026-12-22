import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Info,
  Menu,
  Moon,
  Palette,
  Redo2,
  Sparkles,
  Sun,
  Undo2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { RollSparkleIcon } from './components/RollSparkleIcon';
import type { InteractiveTabId, ScrollRequest } from './components/PhonePreview';
import {
  PHONE_LOGICAL_HEIGHT,
  PhonePreview,
  computeFitScale,
} from './components/PhonePreview';
import type { ConnectionFilter } from './components/phone/ConnectionsPage';
import { TokenInspector } from './components/TokenInspector';
import {
  createDefaultGeneratorControls,
  GeneratorPanel,
  type GeneratorControlsState,
} from './components/GeneratorPanel';
import { OnboardingTour } from './components/OnboardingTour';
import { TopBar, type ResetScope } from './components/TopBar';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './components/ui/alert-dialog';
import { Button } from './components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from './components/ui/dropdown-menu';
import { Tabs, TabsList, TabsTrigger } from './components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from './components/ui/tooltip';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerPortal,
  DrawerTitle,
} from './components/ui/drawer';
import { Toaster } from './components/ui/sonner';
import type {
  BackgroundMode,
  BackgroundModes,
  CategoryKey,
  Mode,
  NonStructureKey,
  ThemeLocks,
  ThemeState,
  ThemeSyncs,
  TokenKey,
} from './theme/model';
import {
  ALL_KEYS,
  BACKGROUND_MODES_STORAGE_KEY,
  CATEGORY_KEYS,
  DEFAULT_BACKGROUND,
  NON_STRUCTURE_KEYS,
  createPresetBackgroundModes,
  createPresetLocks,
  createPresetSyncs,
  createPresetTheme,
  inferBackgroundModes,
  isNonStructureKey,
  loadStoredBackgroundModes,
  loadStoredTheme,
  modeColorsEqual,
  serializeTheme,
  THEME_STORAGE_KEY,
  themeEquals,
  withKeysSyncedToMode,
  withModeColor,
  withSyncedColor,
  applyCategoryUpdates,
} from './theme/model';
import type {
  CategoryColorSnapshot,
  CategoryPalette,
  GeneratedPalette,
  RollScope,
  SlotAnchors,
} from './theme/generator';
import { inferSeedHex } from './theme/solverContext';
import {
  resolveExportThemeName,
  rollFullThemeWithRecipe,
} from './theme/generator';

type RollMode = 'dual' | 'single';
type GeneratorControlsByMode = Record<Mode, GeneratorControlsState>;
type CategoryAdjustBaseByMode = Record<Mode, CategoryColorSnapshot | null>;

function createDefaultGeneratorControlsByMode(): GeneratorControlsByMode {
  return {
    light: createDefaultGeneratorControls(),
    dark: createDefaultGeneratorControls(),
  };
}

function createEmptyCategoryAdjustBaseByMode(): CategoryAdjustBaseByMode {
  return {
    light: null,
    dark: null,
  };
}

function isCategoryKey(key: TokenKey): key is CategoryKey {
  return (CATEGORY_KEYS as readonly string[]).includes(key);
}

interface HistorySnapshot {
  theme: ThemeState;
  syncs: ThemeSyncs;
  backgroundModes: BackgroundModes;
  baselineTheme: ThemeState;
  generatorControls: GeneratorControlsByMode;
  categoryAdjustBase: CategoryAdjustBaseByMode;
  lastRollMoodId: string | null;
  slotAnchors: SlotAnchors | null;
}

interface HistoryState {
  present: HistorySnapshot;
  past: HistorySnapshot[];
  future: HistorySnapshot[];
}

type HistoryAction =
  | { type: 'commit'; next: HistorySnapshot }
  | { type: 'undo' }
  | { type: 'redo' };

const HISTORY_LIMIT = 80;

function snapshotEquals(a: HistorySnapshot, b: HistorySnapshot): boolean {
  if (!themeEquals(a.theme, b.theme)) return false;
  if (!themeEquals(a.baselineTheme, b.baselineTheme)) return false;
  if (
    a.backgroundModes.light !== b.backgroundModes.light ||
    a.backgroundModes.dark !== b.backgroundModes.dark
  ) {
    return false;
  }
  return NON_STRUCTURE_KEYS.every((key) => a.syncs[key] === b.syncs[key]);
}

function historyReducer(
  state: HistoryState,
  action: HistoryAction,
): HistoryState {
  if (action.type === 'commit') {
    if (snapshotEquals(state.present, action.next)) return state;
    return {
      present: action.next,
      past: [...state.past, state.present].slice(-HISTORY_LIMIT),
      future: [],
    };
  }
  if (action.type === 'undo') {
    const previous = state.past[state.past.length - 1];
    if (!previous) return state;
    return {
      present: previous,
      past: state.past.slice(0, -1),
      future: [state.present, ...state.future].slice(0, HISTORY_LIMIT),
    };
  }
  const next = state.future[0];
  if (!next) return state;
  return {
    present: next,
    past: [...state.past, state.present].slice(-HISTORY_LIMIT),
    future: state.future.slice(1),
  };
}

function createInitialHistory(): HistoryState {
  const theme = loadStoredTheme();
  return {
    present: {
      theme,
      syncs: createPresetSyncs(false),
      backgroundModes: loadStoredBackgroundModes(theme),
      baselineTheme: theme,
      generatorControls: createDefaultGeneratorControlsByMode(),
      categoryAdjustBase: createEmptyCategoryAdjustBaseByMode(),
      lastRollMoodId: null,
      slotAnchors: null,
    },
    past: [],
    future: [],
  };
}

function copyFallback(text: string): boolean {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  textarea.style.pointerEvents = 'none';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, text.length);
  let success = false;
  try {
    success = document.execCommand('copy');
  } catch {
    success = false;
  }
  textarea.remove();
  return success;
}

type ViewportTier = 'wide' | 'mobile';

const COMPACT_MEDIA = '(max-width: 1023.98px)';

function readSystemMode(): Mode {
  return window.matchMedia('(prefers-color-scheme: light)').matches
    ? 'light'
    : 'dark';
}

function readViewportTier(): ViewportTier {
  return window.matchMedia(COMPACT_MEDIA).matches ? 'mobile' : 'wide';
}

function useViewportTier(): ViewportTier {
  const [tier, setTier] = useState<ViewportTier>(readViewportTier);

  useEffect(() => {
    const compactQuery = window.matchMedia(COMPACT_MEDIA);
    const handleChange = () => setTier(readViewportTier());
    compactQuery.addEventListener('change', handleChange);
    return () => {
      compactQuery.removeEventListener('change', handleChange);
    };
  }, []);

  return tier;
}

export default function App() {
  const [history, setHistory] = useState<HistoryState>(createInitialHistory);
  const dispatch = useCallback((action: HistoryAction) => {
    setHistory((previous) => historyReducer(previous, action));
  }, []);
  const [mode, setMode] = useState<Mode>(readSystemMode);
  const [locks, setLocks] = useState<ThemeLocks>(() => createPresetLocks(false));
  const [hoverToken, setHoverToken] = useState<TokenKey | null>(null);
  const [editingToken, setEditingToken] = useState<TokenKey | null>(null);
  const [scrollRequest, setScrollRequest] = useState<ScrollRequest | null>(null);
  const [previewOverride, setPreviewOverride] = useState<{
    key: TokenKey;
    mode: Mode;
    value: string;
  } | null>(null);
  const [palettePreviewOverride, setPalettePreviewOverride] =
    useState<GeneratedPalette | null>(null);
  const tier = useViewportTier();
  const [activeTab, setActiveTab] = useState<InteractiveTabId>('analytics');
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [connectionsFilter, setConnectionsFilter] =
    useState<ConnectionFilter | null>(null);
  const [mobileTab, setMobileTab] = useState<'colors' | 'generator'>('colors');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileSheetClosing, setMobileSheetClosing] = useState(false);
  const prevMobileSheetOpenRef = useRef(false);
  const [rollMode, setRollMode] = useState<RollMode>('single');
  const [mobileCustom, setMobileCustom] = useState(false);
  const [generatorControls, setGeneratorControls] =
    useState<GeneratorControlsByMode>(() => history.present.generatorControls);
  const [categoryAdjustBase, setCategoryAdjustBase] =
    useState<CategoryAdjustBaseByMode>(() => history.present.categoryAdjustBase);
  const [lastRollMoodId, setLastRollMoodId] = useState<string | null>(
    () => history.present.lastRollMoodId,
  );
  const generatorControlsRef = useRef<GeneratorControlsByMode>(
    history.present.generatorControls,
  );
  const categoryAdjustBaseRef = useRef<CategoryAdjustBaseByMode>(
    history.present.categoryAdjustBase,
  );
  const lastRollAnchorsRef = useRef<SlotAnchors | null>(
    history.present.slotAnchors,
  );
  const lastRollMoodIdRef = useRef<string | null>(
    history.present.lastRollMoodId,
  );
  const [exportWarningOpen, setExportWarningOpen] = useState(false);
  const [exportWarningMissingMode, setExportWarningMissingMode] =
    useState<Mode>('light');
  const [justCopied, setJustCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const mobileLayoutRef = useRef<HTMLDivElement>(null);
  const mobileStageRef = useRef<HTMLElement>(null);
  const mobileCanvasRef = useRef<HTMLDivElement>(null);
  const mobileDockRef = useRef<HTMLDivElement>(null);

  const computeMobileSheetTransform = useCallback((openProgress: number) => {
    const p = Math.max(0, Math.min(1, openProgress));
    if (p <= 0.001) return 'translate3d(0px, 0px, 0px) scale(1)';
    const layout = mobileLayoutRef.current;
    const canvas = mobileCanvasRef.current;
    if (!layout || !canvas) return 'translate3d(0px, 0px, 0px) scale(1)';
    const layoutHeight = layout.clientHeight;
    const canvasWidth = canvas.clientWidth;
    const canvasHeight = canvas.clientHeight;
    if (layoutHeight <= 0 || canvasWidth <= 0 || canvasHeight <= 0) {
      return 'translate3d(0px, 0px, 0px) scale(1)';
    }
    const viewportHeight =
      window.visualViewport?.height || window.innerHeight || layoutHeight;
    const drawerHeight = viewportHeight * 0.58;
    const availHeight = Math.max(64, layoutHeight - drawerHeight);
    const closedPhoneHeight =
      computeFitScale(canvasWidth, canvasHeight) * PHONE_LOGICAL_HEIGHT;
    const openScale = Math.min(
      1,
      Math.max(
        0.18,
        (availHeight - Math.min(24, availHeight * 0.2)) / closedPhoneHeight,
      ),
    );
    const openTy =
      availHeight / 2 - canvas.offsetTop - (canvasHeight / 2) * openScale;
    const scale = 1 - (1 - openScale) * p;
    const ty = openTy * p;
    return `translate3d(0px, ${ty.toFixed(2)}px, 0px) scale(${scale.toFixed(4)})`;
  }, []);

  const applyMobileSheetTransform = useCallback(
    (openProgress: number, immediate = false) => {
      const canvas = mobileCanvasRef.current;
      if (!canvas) return;
      canvas.style.transition = immediate ? 'none' : '';
      canvas.style.transform = computeMobileSheetTransform(openProgress);
    },
    [computeMobileSheetTransform],
  );

  useLayoutEffect(() => {
    if (tier !== 'mobile') return;
    applyMobileSheetTransform(mobileSheetOpen ? 1 : 0, false);
    const dock = mobileDockRef.current;
    if (dock) {
      dock.style.transition = '';
      dock.style.opacity = '';
      dock.style.transform = '';
    }
  }, [tier, mobileSheetOpen, applyMobileSheetTransform]);

  useEffect(() => {
    const wasOpen = prevMobileSheetOpenRef.current;
    prevMobileSheetOpenRef.current = mobileSheetOpen;
    if (tier !== 'mobile' || mobileSheetOpen) {
      setMobileSheetClosing(false);
      return;
    }
    if (!wasOpen) return;
    setMobileSheetClosing(true);
    const canvas = mobileCanvasRef.current;
    const finishClosing = () => setMobileSheetClosing(false);
    const handleTransitionEnd = (event: TransitionEvent) => {
      if (event.target === canvas && event.propertyName === 'transform') {
        finishClosing();
      }
    };
    canvas?.addEventListener('transitionend', handleTransitionEnd);
    const timer = window.setTimeout(finishClosing, 520);
    return () => {
      canvas?.removeEventListener('transitionend', handleTransitionEnd);
      window.clearTimeout(timer);
    };
  }, [tier, mobileSheetOpen]);

  useEffect(() => {
    if (tier !== 'mobile' || !mobileSheetOpen) return;
    let rafId: number | null = null;
    let orientationTimer: number | null = null;
    const syncTransform = () => {
      applyMobileSheetTransform(1, true);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        applyMobileSheetTransform(1, true);
      });
    };
    const handleOrientationChange = () => {
      syncTransform();
      if (orientationTimer !== null) window.clearTimeout(orientationTimer);
      orientationTimer = window.setTimeout(() => {
        orientationTimer = null;
        applyMobileSheetTransform(1, true);
      }, 160);
    };
    window.addEventListener('resize', syncTransform);
    window.addEventListener('orientationchange', handleOrientationChange);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncTransform);
    const layout = mobileLayoutRef.current;
    const observer = layout ? new ResizeObserver(syncTransform) : null;
    if (layout && observer) observer.observe(layout);
    return () => {
      window.removeEventListener('resize', syncTransform);
      window.removeEventListener('orientationchange', handleOrientationChange);
      vv?.removeEventListener('resize', syncTransform);
      observer?.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (orientationTimer !== null) window.clearTimeout(orientationTimer);
    };
  }, [tier, mobileSheetOpen, applyMobileSheetTransform]);

  const handleMobileDrawerDrag = useCallback(
    (_event: unknown, percentageDragged: number) => {
      const drag = Math.max(0, Math.min(1, percentageDragged));
      // 复用 Vaul 原生跟手机制：拖拽期关闭 transition 直接写 DOM transform，零 React 重渲染。
      applyMobileSheetTransform(1 - drag, true);
      const dock = mobileDockRef.current;
      if (dock) {
        dock.style.transition = 'none';
        dock.style.opacity = drag.toFixed(3);
        dock.style.transform = `translate3d(0px, ${((1 - drag) * 28).toFixed(2)}px, 0px)`;
      }
    },
    [applyMobileSheetTransform],
  );

  const handleMobileDrawerRelease = useCallback(
    (_event: unknown, open: boolean) => {
      applyMobileSheetTransform(open ? 1 : 0, false);
      const dock = mobileDockRef.current;
      if (dock) {
        dock.style.transition = '';
        dock.style.opacity = '';
        dock.style.transform = '';
      }
    },
    [applyMobileSheetTransform],
  );

  const handleOpenConnections = useCallback((filter?: ConnectionFilter) => {
    setActiveTab('analytics');
    setConnectionsFilter(filter ?? null);
    setConnectionsOpen(true);
  }, []);

  const handleCloseConnections = useCallback(() => {
    setConnectionsOpen(false);
    setConnectionsFilter(null);
  }, []);

  useEffect(() => {
    setMobileSheetOpen(false);
    setHoverToken(null);
    setEditingToken(null);
  }, [tier]);

  // Vaul keeps the Radix-dialog modal plumbing, which sets `pointer-events: none`
  // on <body>. Re-enable it while the non-modal drawer is open so the upper
  // iPhone preview stays fully interactive behind the sheet.
  useEffect(() => {
    if (!mobileSheetOpen) return;
    const restorePointerEvents = () => {
      document.body.style.pointerEvents = 'auto';
    };
    const frame = window.requestAnimationFrame(restorePointerEvents);
    const timer = window.setTimeout(restorePointerEvents, 80);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [mobileSheetOpen]);

  const { theme, syncs, backgroundModes, baselineTheme } = history.present;

  const showToast = useCallback((message: string) => {
    toast(message, { id: 'studio-toast', duration: 1600 });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, serializeTheme(theme));
        window.localStorage.setItem(
          BACKGROUND_MODES_STORAGE_KEY,
          JSON.stringify(backgroundModes),
        );
      } catch {
        // 离线单文件在隐私模式下可能禁用 localStorage，预览仍可继续。
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [backgroundModes, theme]);

  const commitSnapshot = useCallback(
    (patch: Partial<HistorySnapshot>) => {
      setPreviewOverride(null);
      setPalettePreviewOverride(null);
      dispatch({
        type: 'commit',
        next: {
          theme: patch.theme ?? theme,
          syncs: patch.syncs ?? syncs,
          backgroundModes: patch.backgroundModes ?? backgroundModes,
          baselineTheme: patch.baselineTheme ?? baselineTheme,
          generatorControls:
            patch.generatorControls ?? generatorControlsRef.current,
          categoryAdjustBase:
            patch.categoryAdjustBase !== undefined
              ? patch.categoryAdjustBase
              : categoryAdjustBaseRef.current,
          lastRollMoodId:
            patch.lastRollMoodId !== undefined
              ? patch.lastRollMoodId
              : lastRollMoodIdRef.current,
          slotAnchors:
            patch.slotAnchors !== undefined
              ? patch.slotAnchors
              : lastRollAnchorsRef.current,
        },
      });
    },
    [backgroundModes, baselineTheme, dispatch, syncs, theme],
  );

  const commit = useCallback(
    (next: ThemeState) => {
      commitSnapshot({ theme: next });
    },
    [commitSnapshot],
  );

  const resetAdjustmentForModes = useCallback((modes: readonly Mode[]) => {
    const prevControls = generatorControlsRef.current;
    const prevBases = categoryAdjustBaseRef.current;
    const nextControls: GeneratorControlsByMode = { ...prevControls };
    const nextBases: CategoryAdjustBaseByMode = { ...prevBases };
    let controlsChanged = false;
    let basesChanged = false;
    for (const targetMode of modes) {
      const current = prevControls[targetMode];
      if (current.lightnessShift !== 0 || current.chromaShift !== 0) {
        nextControls[targetMode] = {
          ...current,
          lightnessShift: 0,
          chromaShift: 0,
        };
        controlsChanged = true;
      }
      if (prevBases[targetMode] !== null) {
        nextBases[targetMode] = null;
        basesChanged = true;
      }
    }
    if (controlsChanged) {
      generatorControlsRef.current = nextControls;
      setGeneratorControls(nextControls);
    }
    if (basesChanged) {
      categoryAdjustBaseRef.current = nextBases;
      setCategoryAdjustBase(nextBases);
    }
    return {
      generatorControls: controlsChanged ? nextControls : prevControls,
      categoryAdjustBase: basesChanged ? nextBases : prevBases,
    };
  }, []);

  const handleUndo = useCallback(() => {
    setPreviewOverride(null);
    setPalettePreviewOverride(null);
    const previous = history.past[history.past.length - 1];
    if (previous) {
      generatorControlsRef.current = previous.generatorControls;
      setGeneratorControls(previous.generatorControls);
      categoryAdjustBaseRef.current = previous.categoryAdjustBase;
      setCategoryAdjustBase(previous.categoryAdjustBase);
      lastRollMoodIdRef.current = previous.lastRollMoodId;
      setLastRollMoodId(previous.lastRollMoodId);
      lastRollAnchorsRef.current = previous.slotAnchors;
    }
    dispatch({ type: 'undo' });
  }, [dispatch, history.past]);

  const handleRedo = useCallback(() => {
    setPreviewOverride(null);
    setPalettePreviewOverride(null);
    const next = history.future[0];
    if (next) {
      generatorControlsRef.current = next.generatorControls;
      setGeneratorControls(next.generatorControls);
      categoryAdjustBaseRef.current = next.categoryAdjustBase;
      setCategoryAdjustBase(next.categoryAdjustBase);
      lastRollMoodIdRef.current = next.lastRollMoodId;
      setLastRollMoodId(next.lastRollMoodId);
      lastRollAnchorsRef.current = next.slotAnchors;
    }
    dispatch({ type: 'redo' });
  }, [dispatch, history.future]);

  const handlePreviewColor = useCallback(
    (key: TokenKey, value: string | null) => {
      if (value === null) {
        setPreviewOverride((prev) => (prev?.key === key ? null : prev));
      } else {
        setPreviewOverride({ key, mode, value });
      }
    },
    [mode],
  );

  const handleUpdateColor = useCallback(
    (key: TokenKey, value: string | null) => {
      setPreviewOverride(null);
      const bgMode = backgroundModes[mode];
      if (
        (key === 'groupedBackground' && bgMode === 'groupedBackground') ||
        (key === 'secondaryGroupedBackground' &&
          bgMode === 'secondaryGroupedBackground')
      ) {
        commit(
          withModeColor(
            withModeColor(theme, key, mode, value),
            'background',
            mode,
            value,
          ),
        );
        return;
      }
      if (isCategoryKey(key)) {
        const nextTheme = syncs[key]
          ? withSyncedColor(theme, key, value)
          : withModeColor(theme, key, mode, value);
        const affectedModes: Mode[] = syncs[key] ? ['light', 'dark'] : [mode];
        const resetPatch = resetAdjustmentForModes(affectedModes);
        commitSnapshot({ theme: nextTheme, ...resetPatch });
        return;
      }
      if (isNonStructureKey(key) && syncs[key]) {
        commit(withSyncedColor(theme, key, value));
        return;
      }
      commit(withModeColor(theme, key, mode, value));
    },
    [backgroundModes, commit, commitSnapshot, mode, resetAdjustmentForModes, syncs, theme],
  );

  const handleModeChange = useCallback((nextMode: Mode) => {
    setMode(nextMode);
    setHoverToken(null);
    setEditingToken(null);
    setPreviewOverride(null);
    setPalettePreviewOverride(null);
  }, []);

  const handleFocusToken = useCallback(
    (key: TokenKey, highlight = true) => {
      if (highlight) setEditingToken(key);
      if (key === 'background') {
        if (activeTab !== 'analytics') setActiveTab('analytics');
        setConnectionsFilter(null);
        setConnectionsOpen(true);
        setScrollRequest({ section: 'top', nonce: Date.now() });
        return;
      }
      if (key === 'tertiaryGroupedBackground') {
        setConnectionsOpen(false);
        if (activeTab === 'policies') return;
        if (activeTab !== 'analytics') setActiveTab('analytics');
        setScrollRequest({ section: 'hostname', nonce: Date.now() });
        return;
      }
      if (key === 'secondaryGroupedBackground') {
        setConnectionsOpen(false);
        if (activeTab === 'settings') {
          setScrollRequest({ section: 'top', nonce: Date.now() });
          return;
        }
        if (activeTab !== 'analytics') setActiveTab('analytics');
        setScrollRequest({ section: 'top', nonce: Date.now() });
        return;
      }
      if (key === 'groupedBackground') {
        setConnectionsOpen(false);
        if (activeTab !== 'analytics') setActiveTab('analytics');
        setScrollRequest({ section: 'top', nonce: Date.now() });
        return;
      }
      if (
        connectionsOpen &&
        (key === 'indigo' ||
          key === 'teal' ||
          key === 'blue' ||
          key === 'purple' ||
          key === 'green' ||
          key === 'red')
      ) {
        return;
      }
      setConnectionsOpen(false);
      if (activeTab !== 'analytics') setActiveTab('analytics');
      setScrollRequest({ section: 'top', nonce: Date.now() });
    },
    [activeTab, connectionsOpen],
  );

  const handleBlurToken = useCallback((key: TokenKey) => {
    setEditingToken((prev) => (prev === key ? null : prev));
  }, []);

  const handleToggleLock = useCallback((key: CategoryKey) => {
    setLocks((previous) => ({ ...previous, [key]: !previous[key] }));
  }, []);

  const handleToggleSync = useCallback(
    (key: NonStructureKey) => {
      const nextSynced = !syncs[key];
      const nextSyncs: ThemeSyncs = { ...syncs, [key]: nextSynced };
      if (nextSynced) {
        const currentVal = theme.colors[key][mode];
        const resetPatch = isCategoryKey(key)
          ? resetAdjustmentForModes([mode === 'dark' ? 'light' : 'dark'])
          : undefined;
        commitSnapshot({
          theme: withSyncedColor(theme, key, currentVal),
          syncs: nextSyncs,
          ...(resetPatch ?? {}),
        });
      } else {
        commitSnapshot({ syncs: nextSyncs });
      }
    },
    [commitSnapshot, mode, resetAdjustmentForModes, syncs, theme],
  );

  const handleChangeBackgroundMode = useCallback(
    (nextMode: BackgroundMode) => {
      if (activeTab !== 'analytics') setActiveTab('analytics');
      setConnectionsFilter(null);
      setConnectionsOpen(true);
      const nextModes: BackgroundModes = {
        ...backgroundModes,
        [mode]: nextMode,
      };
      if (nextMode === 'default') {
        commitSnapshot({
          theme: withModeColor(theme, 'background', mode, DEFAULT_BACKGROUND[mode]),
          backgroundModes: nextModes,
        });
        return;
      }
      if (nextMode === 'groupedBackground') {
        commitSnapshot({
          theme: withModeColor(
            theme,
            'background',
            mode,
            theme.colors.groupedBackground[mode],
          ),
          backgroundModes: nextModes,
        });
        return;
      }
      if (nextMode === 'secondaryGroupedBackground') {
        commitSnapshot({
          theme: withModeColor(
            theme,
            'background',
            mode,
            theme.colors.secondaryGroupedBackground[mode],
          ),
          backgroundModes: nextModes,
        });
        return;
      }
      commitSnapshot({ backgroundModes: nextModes });
    },
    [activeTab, backgroundModes, commitSnapshot, mode, theme],
  );

  const handleToggleAllCategorySync = useCallback(() => {
    const next = !CATEGORY_KEYS.every((key) => syncs[key]);
    const nextSyncs: ThemeSyncs = { ...syncs };
    for (const key of CATEGORY_KEYS) nextSyncs[key] = next;
    if (next) {
      const resetPatch = resetAdjustmentForModes([
        mode === 'dark' ? 'light' : 'dark',
      ]);
      commitSnapshot({
        theme: withKeysSyncedToMode(theme, CATEGORY_KEYS, mode),
        syncs: nextSyncs,
        ...resetPatch,
      });
    } else {
      commitSnapshot({ syncs: nextSyncs });
    }
  }, [commitSnapshot, mode, resetAdjustmentForModes, syncs, theme]);

  const handleApplyGenerated = useCallback(
    (updates: GeneratedPalette) => {
      // 面板一旦真的改了色，roll 的锚点就失效，避免以后再用旧锚点覆盖
      lastRollAnchorsRef.current = null;
      const nextTheme = applyCategoryUpdates(theme, updates, { syncs, mode });
      const hasCategoryUpdate = CATEGORY_KEYS.some((key) => key in updates);
      const resetPatch = hasCategoryUpdate
        ? resetAdjustmentForModes(
            CATEGORY_KEYS.some((key) => key in updates && syncs[key])
              ? ['light', 'dark']
              : [mode],
          )
        : undefined;
      if (updates.background?.[mode]) {
        commitSnapshot({
          theme: nextTheme,
          backgroundModes: {
            ...backgroundModes,
            [mode]: 'secondaryGroupedBackground',
          },
          slotAnchors: null,
          ...(resetPatch ?? {}),
        });
        return;
      }
      commitSnapshot({
        theme: nextTheme,
        slotAnchors: null,
        ...(resetPatch ?? {}),
      });
    },
    [backgroundModes, commitSnapshot, mode, resetAdjustmentForModes, syncs, theme],
  );

  const handleApplyCategoryAdjustment = useCallback(
    (
      updates: CategoryPalette,
      nextBase: CategoryColorSnapshot | null,
      nextShift: { lightnessShift: number; chromaShift: number },
    ) => {
      lastRollAnchorsRef.current = null;
      const nextTheme = applyCategoryUpdates(theme, updates, { syncs, mode });
      const touchedSynced = CATEGORY_KEYS.some(
        (key) => key in updates && syncs[key],
      );
      const otherMode: Mode = mode === 'dark' ? 'light' : 'dark';
      const prevControls = generatorControlsRef.current;
      const prevBases = categoryAdjustBaseRef.current;
      const nextControls: GeneratorControlsByMode = {
        ...prevControls,
        [mode]: {
          ...prevControls[mode],
          lightnessShift: nextShift.lightnessShift,
          chromaShift: nextShift.chromaShift,
        },
        ...(touchedSynced
          ? {
              [otherMode]: {
                ...prevControls[otherMode],
                lightnessShift: 0,
                chromaShift: 0,
              },
            }
          : {}),
      };
      const nextBases: CategoryAdjustBaseByMode = {
        ...prevBases,
        [mode]: nextBase,
        ...(touchedSynced ? { [otherMode]: null } : {}),
      };
      generatorControlsRef.current = nextControls;
      setGeneratorControls(nextControls);
      categoryAdjustBaseRef.current = nextBases;
      setCategoryAdjustBase(nextBases);
      commitSnapshot({
        theme: nextTheme,
        generatorControls: nextControls,
        categoryAdjustBase: nextBases,
        slotAnchors: null,
      });
    },
    [commitSnapshot, mode, syncs, theme],
  );

  const handleUnlockAll = useCallback(() => {
    setLocks(createPresetLocks(false));
  }, []);

  const handleChangeGeneratorControls = useCallback(
    (patch: Partial<GeneratorControlsState>) => {
      const prev = generatorControlsRef.current;
      const next: GeneratorControlsByMode = {
        ...prev,
        [mode]: { ...prev[mode], ...patch },
      };
      generatorControlsRef.current = next;
      setGeneratorControls(next);
    },
    [mode],
  );

  const handleReset = useCallback(
    (scope: ResetScope) => {
      const preset = createPresetTheme();
      const presetBgModes = createPresetBackgroundModes();

      if (scope === 'all') {
        const defaultControls = createDefaultGeneratorControlsByMode();
        const emptyBases = createEmptyCategoryAdjustBaseByMode();
        setLocks(createPresetLocks(false));
        lastRollMoodIdRef.current = null;
        setLastRollMoodId(null);
        lastRollAnchorsRef.current = null;
        generatorControlsRef.current = defaultControls;
        setGeneratorControls(defaultControls);
        categoryAdjustBaseRef.current = emptyBases;
        setCategoryAdjustBase(emptyBases);
        commitSnapshot({
          theme: preset,
          syncs: createPresetSyncs(false),
          backgroundModes: presetBgModes,
          baselineTheme: preset,
          generatorControls: defaultControls,
          categoryAdjustBase: emptyBases,
          lastRollMoodId: null,
          slotAnchors: null,
        });
        showToast('已还原全部默认配色');
        return;
      }

      const nextColors = { ...theme.colors };
      const nextBaselineColors = { ...baselineTheme.colors };
      for (const key of ALL_KEYS) {
        nextColors[key] = {
          ...theme.colors[key],
          [mode]: preset.colors[key][mode],
        };
        nextBaselineColors[key] = {
          ...baselineTheme.colors[key],
          [mode]: preset.colors[key][mode],
        };
      }

      const isNowDefaultPreset = ALL_KEYS.every(
        (key) =>
          nextColors[key].light === preset.colors[key].light &&
          nextColors[key].dark === preset.colors[key].dark,
      );
      const nextControls: GeneratorControlsByMode = isNowDefaultPreset
        ? createDefaultGeneratorControlsByMode()
        : {
            ...generatorControlsRef.current,
            [mode]: createDefaultGeneratorControls(),
          };
      let nextMoodId = lastRollMoodIdRef.current;
      if (isNowDefaultPreset) {
        nextMoodId = null;
        lastRollMoodIdRef.current = null;
        setLastRollMoodId(null);
      }
      const nextBases: CategoryAdjustBaseByMode = isNowDefaultPreset
        ? createEmptyCategoryAdjustBaseByMode()
        : {
            ...categoryAdjustBaseRef.current,
            [mode]: null,
          };
      lastRollAnchorsRef.current = null;
      generatorControlsRef.current = nextControls;
      setGeneratorControls(nextControls);
      categoryAdjustBaseRef.current = nextBases;
      setCategoryAdjustBase(nextBases);

      commitSnapshot({
        theme: {
          ...theme,
          name: isNowDefaultPreset ? preset.name : theme.name,
          colors: nextColors,
        },
        syncs: createPresetSyncs(false),
        backgroundModes: {
          ...backgroundModes,
          [mode]: presetBgModes[mode],
        },
        baselineTheme: {
          ...baselineTheme,
          name: isNowDefaultPreset ? preset.name : baselineTheme.name,
          colors: nextBaselineColors,
        },
        generatorControls: nextControls,
        categoryAdjustBase: nextBases,
        lastRollMoodId: nextMoodId,
        slotAnchors: null,
      });
      showToast(mode === 'dark' ? '已还原深色默认配色' : '已还原浅色默认配色');
    },
    [backgroundModes, baselineTheme, commitSnapshot, mode, showToast, theme],
  );

  const handleImport = useCallback(
    (imported: ThemeState) => {
      // 导入的主题没有配方：用它自己的 accent 当主色相，而不是工作台默认色
      const defaultControls: GeneratorControlsByMode = {
        light: {
          ...createDefaultGeneratorControls(),
          customSeed: inferSeedHex(imported.colors, 'light'),
        },
        dark: {
          ...createDefaultGeneratorControls(),
          customSeed: inferSeedHex(imported.colors, 'dark'),
        },
      };
      const emptyBases = createEmptyCategoryAdjustBaseByMode();
      setLocks(createPresetLocks(false));
      lastRollMoodIdRef.current = null;
      setLastRollMoodId(null);
      lastRollAnchorsRef.current = null;
      generatorControlsRef.current = defaultControls;
      setGeneratorControls(defaultControls);
      categoryAdjustBaseRef.current = emptyBases;
      setCategoryAdjustBase(emptyBases);
      if (tier === 'mobile') {
        setMobileCustom(true);
      }
      commitSnapshot({
        theme: imported,
        syncs: createPresetSyncs(false),
        backgroundModes: inferBackgroundModes(imported),
        baselineTheme: imported,
        generatorControls: defaultControls,
        categoryAdjustBase: emptyBases,
        lastRollMoodId: null,
        slotAnchors: null,
      });
      showToast(`已导入「${imported.name}」`);
    },
    [commitSnapshot, showToast, tier],
  );

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const executeCopy = useCallback(() => {
    const exportName = resolveExportThemeName(theme, mode, lastRollMoodId);
    const text = serializeTheme({ ...theme, name: exportName });
    const done = (success: boolean) => {
      if (success) {
        setJustCopied(true);
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
          setJustCopied(false);
          copyTimerRef.current = null;
        }, 1000);
      }
      showToast(
        success
          ? '已复制主题 JSON'
          : '复制失败，请检查浏览器剪贴板权限',
      );
    };
    if (navigator.clipboard?.writeText) {
      try {
        navigator.clipboard
          .writeText(text)
          .then(() => done(true))
          .catch(() => done(copyFallback(text)));
        return;
      } catch {
        done(copyFallback(text));
        return;
      }
    }
    done(copyFallback(text));
  }, [lastRollMoodId, mode, showToast, theme]);

  const handleCopy = useCallback(() => {
    const darkChanged = !modeColorsEqual(theme, baselineTheme, 'dark');
    const lightChanged = !modeColorsEqual(theme, baselineTheme, 'light');
    if (darkChanged !== lightChanged) {
      setExportWarningMissingMode(darkChanged ? 'light' : 'dark');
      setExportWarningOpen(true);
      return;
    }
    executeCopy();
  }, [baselineTheme, executeCopy, theme]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('[data-tour-dialog="true"]')) return;
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() !== 'z') return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest('input, textarea, select, [contenteditable]')
      ) {
        return;
      }
      event.preventDefault();
      if (event.shiftKey) {
        handleRedo();
      } else {
        handleUndo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleRedo, handleUndo]);

  const displayTheme = useMemo(() => {
    let next = palettePreviewOverride
      ? applyCategoryUpdates(theme, palettePreviewOverride, { syncs, mode })
      : theme;
    if (!previewOverride) return next;
    const { key, mode: previewMode, value } = previewOverride;
    next = withModeColor(next, key, previewMode, value);
    const bgMode = backgroundModes[previewMode];
    if (
      (key === 'groupedBackground' && bgMode === 'groupedBackground') ||
      (key === 'secondaryGroupedBackground' &&
        bgMode === 'secondaryGroupedBackground')
    ) {
      next = withModeColor(next, 'background', previewMode, value);
    }
    return next;
  }, [backgroundModes, mode, palettePreviewOverride, previewOverride, syncs, theme]);

  const effectiveHoverToken = editingToken ?? hoverToken;

  const renderInspector = (compact = false) => (
    <TokenInspector
      colors={theme.colors}
      mode={mode}
      syncs={syncs}
      backgroundMode={backgroundModes[mode]}
      compact={compact}
      onHoverToken={setHoverToken}
      onFocusToken={handleFocusToken}
      onBlurToken={handleBlurToken}
      onPreviewColor={handlePreviewColor}
      onUpdateColor={handleUpdateColor}
      onToggleSync={handleToggleSync}
      onChangeBackgroundMode={handleChangeBackgroundMode}
      onToggleAllCategorySync={handleToggleAllCategorySync}
    />
  );

  const renderGenerator = (hideHeader = false) => (
    <GeneratorPanel
      theme={theme}
      previewTheme={displayTheme}
      mode={mode}
      locks={locks}
      controls={generatorControls[mode]}
      adjustBase={categoryAdjustBase[mode]}
      canUndo={history.past.length > 0}
      canRedo={history.future.length > 0}
      slotAnchors={lastRollAnchorsRef.current}
      hideHeader={hideHeader}
      onChangeControls={handleChangeGeneratorControls}
      onPreview={setPalettePreviewOverride}
      onApply={handleApplyGenerated}
      onApplyAdjustment={handleApplyCategoryAdjustment}
      onToggleLock={handleToggleLock}
      onUnlockAll={handleUnlockAll}
      onUndo={handleUndo}
      onRedo={handleRedo}
      onToast={showToast}
    />
  );

  const handleTogglePreviewMode = useCallback(() => {
    handleModeChange(mode === 'dark' ? 'light' : 'dark');
  }, [handleModeChange, mode]);

  const handleRollFullTheme = useCallback(() => {
    const rollScope: RollScope = rollMode === 'dual' ? 'both' : mode;
    const nextBackgroundModes: BackgroundModes =
      rollScope === 'both'
        ? {
            light: 'secondaryGroupedBackground',
            dark: 'secondaryGroupedBackground',
          }
        : {
            ...backgroundModes,
            [rollScope]: 'secondaryGroupedBackground',
          };
    const unlockedLocks = createPresetLocks(false);
    const clearedSyncs = createPresetSyncs(false);
    setLocks(unlockedLocks);
    const { theme: nextTheme, recipe, moodId } = rollFullThemeWithRecipe(
      theme,
      unlockedLocks,
      nextBackgroundModes,
      clearedSyncs,
      mode,
      rollScope,
    );
    const rolledControls: GeneratorControlsState = {
      ...createDefaultGeneratorControls(),
      seedSource: recipe.seedSource,
      customSeed: recipe.seedHex,
      surfaceStyle: recipe.surfaceStyle,
      paletteStrategy: recipe.paletteStrategy,
      intensity: recipe.intensity,
      // accent 与红绿锁默认归属用户手动开关
      syncAccent: false,
      lockRedSemantic: false,
      lockGreenSemantic: false,
      lightnessShift: 0,
      chromaShift: 0,
      variation: 0,
    };
    const nextControls: GeneratorControlsByMode =
      rollScope === 'both'
        ? { light: rolledControls, dark: rolledControls }
        : { ...generatorControlsRef.current, [rollScope]: rolledControls };
    const nextBases: CategoryAdjustBaseByMode =
      rollScope === 'both'
        ? createEmptyCategoryAdjustBaseByMode()
        : { ...categoryAdjustBaseRef.current, [rollScope]: null };
    const nextAnchors = recipe.slotAnchors ?? null;
    lastRollAnchorsRef.current = nextAnchors;
    lastRollMoodIdRef.current = moodId;
    setLastRollMoodId(moodId);
    generatorControlsRef.current = nextControls;
    setGeneratorControls(nextControls);
    categoryAdjustBaseRef.current = nextBases;
    setCategoryAdjustBase(nextBases);
    commitSnapshot({
      theme: nextTheme,
      syncs: clearedSyncs,
      backgroundModes: nextBackgroundModes,
      generatorControls: nextControls,
      categoryAdjustBase: nextBases,
      lastRollMoodId: moodId,
      slotAnchors: nextAnchors,
    });
  }, [backgroundModes, commitSnapshot, mode, rollMode, theme]);

  const rollModeHintText =
    rollMode === 'single'
      ? `当前为单模配色，仅修改${mode === 'dark' ? '深色' : '浅色'}模式下的UI配色`
      : '当前为双模配色，深/浅模式下的UI配色会被同时修改';

  const rollModeHint = (
    <div className="stage-roll-hint" role="status" aria-live="polite">
      <p className="stage-roll-hint-text">
        <Info className="stage-roll-hint-icon" aria-hidden="true" />
        <span>{rollModeHintText}</span>
      </p>
    </div>
  );

  const mobileModeMenu =
    tier === 'mobile' ? (
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-tour="mobile-mode-menu"
            className="size-10 rounded-lg text-foreground/85 hover:bg-transparent hover:text-foreground active:scale-100 active:opacity-55"
            aria-label="切换工作模式"
          >
            <Menu className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="bottom"
          align="start"
          sideOffset={8}
          className="min-w-[144px]"
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <DropdownMenuRadioGroup
            value={mobileCustom ? 'custom' : rollMode}
            onValueChange={(value) => {
              if (value === 'dual' || value === 'single') {
                setRollMode(value);
                setMobileCustom(false);
                setMobileSheetOpen(false);
                setHoverToken(null);
                setEditingToken(null);
              } else if (value === 'custom') {
                setMobileCustom(true);
              }
            }}
          >
            <DropdownMenuRadioItem value="single">
              <RollSparkleIcon
                variant="single"
                size={16}
                className="size-4 text-muted-foreground"
              />
              <span>单模配色</span>
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dual">
              <RollSparkleIcon
                variant="dual"
                size={16}
                className="size-4 text-muted-foreground"
              />
              <span>双模配色</span>
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="custom">
              <Palette className="size-4 text-muted-foreground" aria-hidden="true" />
              <span>自定义</span>
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    ) : undefined;

  const stageContent = (
    <>
      <div className="stage-mode-bar">
        <Tabs
          value={mode}
          onValueChange={(value) => {
            if (value === 'dark' || value === 'light') handleModeChange(value);
          }}
          className="gap-0"
          aria-label="预览与编辑同步模式"
        >
          <TabsList
            data-tour="pc-mode-tabs"
            className="grid h-8 w-[148px] grid-cols-2"
          >
            <TabsTrigger value="dark">深色</TabsTrigger>
            <TabsTrigger value="light">浅色</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <PhonePreview
        theme={displayTheme}
        mode={mode}
        hoverToken={effectiveHoverToken}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        connectionsOpen={connectionsOpen}
        connectionsFilter={connectionsFilter}
        onOpenConnections={handleOpenConnections}
        onCloseConnections={handleCloseConnections}
        scrollRequest={scrollRequest}
        onToggleMode={handleTogglePreviewMode}
      />
    </>
  );

  return (
    <TooltipProvider delayDuration={300}>
      <div className="studio-shell">
        <TopBar
          mode={mode}
          onReset={handleReset}
          onImport={handleImport}
          onCopy={handleCopy}
          justCopied={justCopied}
          mobileModeMenu={mobileModeMenu}
        />

        <main className="studio-main">
          {tier === 'mobile' ? (
            <div className="mobile-layout" ref={mobileLayoutRef}>
              <section
                ref={mobileStageRef}
                className="mobile-preview-stage"
                aria-label="移动端可缩放画布预览"
              >
                <div className="mobile-preview-canvas" ref={mobileCanvasRef}>
                  <PhonePreview
                    theme={displayTheme}
                    mode={mode}
                    hoverToken={effectiveHoverToken}
                    activeTab={activeTab}
                    onTabChange={setActiveTab}
                    connectionsOpen={connectionsOpen}
                    connectionsFilter={connectionsFilter}
                    onOpenConnections={handleOpenConnections}
                    onCloseConnections={handleCloseConnections}
                    scrollRequest={scrollRequest}
                    autoResetKey={mobileSheetOpen}
                    zoomDisabled={mobileSheetOpen || mobileSheetClosing}
                    enableTouchDoubleTap
                    onToggleMode={handleTogglePreviewMode}
                  />
                </div>

                {!mobileCustom ? rollModeHint : null}

                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  data-tour="mobile-mode-fab"
                  className="mobile-mode-fab rounded-full bg-popover/95 shadow-md"
                  onClick={handleTogglePreviewMode}
                  aria-label={
                    mode === 'dark'
                      ? '当前深色模式，切换浅色模式'
                      : '当前浅色模式，切换深色模式'
                  }
                >
                  {mode === 'dark' ? (
                    <Moon className="size-4" aria-hidden="true" />
                  ) : (
                    <Sun className="size-4" aria-hidden="true" />
                  )}
                </Button>
              </section>

              <div
                ref={mobileDockRef}
                className={`mobile-bottom-dock${mobileSheetOpen ? ' is-hidden' : ''}`}
                aria-hidden={mobileSheetOpen}
              >
                {mobileCustom ? (
                  <nav
                    className="mobile-dock-bar mobile-dock-bar--2"
                    aria-label="自定义工具栏"
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      className="mobile-dock-btn text-foreground/85 hover:bg-transparent hover:text-foreground active:scale-[0.95] active:opacity-55"
                      tabIndex={mobileSheetOpen ? -1 : 0}
                      onClick={() => {
                        setMobileTab('colors');
                        setMobileSheetOpen(true);
                      }}
                      aria-label="打开调色器"
                    >
                      <Palette size={20} strokeWidth={2} aria-hidden="true" />
                      <span>调色器</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="mobile-dock-btn text-foreground/85 hover:bg-transparent hover:text-foreground active:scale-[0.95] active:opacity-55"
                      tabIndex={mobileSheetOpen ? -1 : 0}
                      onClick={() => {
                        setMobileTab('generator');
                        setMobileSheetOpen(true);
                      }}
                      aria-label="打开配色生成"
                    >
                      <Sparkles size={20} strokeWidth={2} aria-hidden="true" />
                      <span>配色生成</span>
                    </Button>
                  </nav>
                ) : (
                  <nav
                    className="mobile-dock-bar mobile-dock-bar--3"
                    aria-label="快捷工具栏"
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      className="mobile-dock-btn text-foreground/85 hover:bg-transparent hover:text-foreground active:scale-[0.95] active:opacity-55"
                      tabIndex={mobileSheetOpen ? -1 : 0}
                      disabled={history.past.length === 0}
                      onClick={handleUndo}
                      aria-label="撤销"
                    >
                      <Undo2 size={20} strokeWidth={1.9} aria-hidden="true" />
                      <span>撤销</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      data-tour="mobile-roll"
                      className="mobile-dock-btn text-foreground/85 hover:bg-transparent hover:text-foreground active:scale-[0.95] active:opacity-55"
                      tabIndex={mobileSheetOpen ? -1 : 0}
                      onClick={handleRollFullTheme}
                      aria-label="一键配色"
                    >
                      <RollSparkleIcon variant={rollMode} size={20} />
                      <span>一键配色</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="mobile-dock-btn text-foreground/85 hover:bg-transparent hover:text-foreground active:scale-[0.95] active:opacity-55"
                      tabIndex={mobileSheetOpen ? -1 : 0}
                      disabled={history.future.length === 0}
                      onClick={handleRedo}
                      aria-label="重做"
                    >
                      <Redo2 size={20} strokeWidth={1.9} aria-hidden="true" />
                      <span>重做</span>
                    </Button>
                  </nav>
                )}
              </div>

              <Drawer
                open={mobileSheetOpen}
                onOpenChange={(open) => {
                  setMobileSheetOpen(open);
                  if (!open) {
                    setHoverToken(null);
                    setEditingToken(null);
                  }
                }}
                onDrag={handleMobileDrawerDrag}
                onRelease={handleMobileDrawerRelease}
                repositionInputs={false}
                modal={false}
              >
                <DrawerPortal>
                  <DrawerContent className="mobile-tool-drawer">
                    <DrawerTitle className="sr-only">
                      调色与生成工具
                    </DrawerTitle>
                    <DrawerDescription className="sr-only">
                      半屏无遮罩工具抽屉，上半屏 iPhone 预览仍可查看与交互。
                    </DrawerDescription>

                    <div className="mobile-sheet-header">
                      <div className="flex items-stretch gap-2">
                        <Tabs
                          value={mobileTab}
                          onValueChange={(value) => {
                            const nextTab = value as 'colors' | 'generator';
                            setMobileTab(nextTab);
                            if (nextTab !== 'colors') {
                              setHoverToken(null);
                              setEditingToken(null);
                            }
                          }}
                          className="min-w-0 flex-1 gap-0"
                          aria-label="工具页面切换"
                        >
                          <TabsList className="grid h-10 w-full grid-cols-2">
                            <TabsTrigger value="colors">调色器</TabsTrigger>
                            <TabsTrigger value="generator">配色生成</TabsTrigger>
                          </TabsList>
                        </Tabs>
                        <DrawerClose asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="size-10 shrink-0"
                            aria-label="收起工具面板"
                          >
                            <X size={18} aria-hidden="true" />
                          </Button>
                        </DrawerClose>
                      </div>

                      <div
                        className="grid grid-cols-2 gap-2"
                        role="group"
                        aria-label="页面快捷操作"
                      >
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="w-full"
                          disabled={history.past.length === 0}
                          onClick={handleUndo}
                          aria-label="撤销"
                        >
                          <Undo2 size={15} aria-hidden="true" />
                          <span>撤销</span>
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="w-full"
                          disabled={history.future.length === 0}
                          onClick={handleRedo}
                          aria-label="重做"
                        >
                          <Redo2 size={15} aria-hidden="true" />
                          <span>重做</span>
                        </Button>
                      </div>
                    </div>

                    <div className="mobile-sheet-body">
                      {mobileTab === 'colors'
                        ? renderInspector(true)
                        : renderGenerator(true)}
                    </div>
                  </DrawerContent>
                </DrawerPortal>
              </Drawer>
            </div>
          ) : (
            <div className="studio-layout">
              <aside className="left-panel" aria-label="调色器侧边栏">
                {renderInspector(false)}
              </aside>

              <section className="stage-panel" aria-label="iPhone 预览舞台">
                {stageContent}

                {rollModeHint}

                <div className="stage-bottom-bar">
                  <div
                    className="grid w-[396px] max-w-[calc(100vw-32px)] grid-cols-[1fr_1.45fr_1fr] gap-2.5"
                    role="group"
                    aria-label="历史与一键配色操作"
                  >
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          size="lg"
                          className="w-full px-3"
                          disabled={history.past.length === 0}
                          onClick={handleUndo}
                          aria-label="撤销"
                        >
                          <Undo2 size={17} aria-hidden="true" />
                          <span>撤销</span>
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>撤销 · Ctrl/Cmd + Z</TooltipContent>
                    </Tooltip>

                    <div
                      className="inline-flex w-full items-stretch rounded-md shadow-sm"
                      role="group"
                      aria-label="一键配色与模式切换"
                    >
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="default"
                            size="lg"
                            data-tour="pc-roll"
                            className="flex-1 rounded-r-none px-3"
                            onClick={handleRollFullTheme}
                            aria-label="一键配色"
                          >
                            <RollSparkleIcon
                              variant={rollMode}
                              size={18}
                            />
                            <span>一键配色</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {rollMode === 'dual'
                            ? '一键配色（双模）'
                            : '一键配色（单模）'}
                        </TooltipContent>
                      </Tooltip>

                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="default"
                            size="lg"
                            data-tour="pc-roll-menu"
                            className="w-10 shrink-0 rounded-l-none border-l border-primary-foreground/25 px-0"
                            aria-label="切换一键配色模式"
                          >
                            <Menu size={16} aria-hidden="true" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          side="top"
                          align="end"
                          sideOffset={8}
                          className="min-w-[138px]"
                          onCloseAutoFocus={(event) => event.preventDefault()}
                        >
                          <DropdownMenuRadioGroup
                            value={rollMode}
                            onValueChange={(value) => {
                              if (value === 'dual' || value === 'single') {
                                setRollMode(value);
                              }
                            }}
                          >
                            <DropdownMenuRadioItem value="single">
                              <RollSparkleIcon
                                variant="single"
                                size={16}
                                className="size-4 text-muted-foreground"
                              />
                              <span>单模配色</span>
                            </DropdownMenuRadioItem>
                            <DropdownMenuRadioItem value="dual">
                              <RollSparkleIcon
                                variant="dual"
                                size={16}
                                className="size-4 text-muted-foreground"
                              />
                              <span>双模配色</span>
                            </DropdownMenuRadioItem>
                          </DropdownMenuRadioGroup>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          size="lg"
                          className="w-full px-3"
                          disabled={history.future.length === 0}
                          onClick={handleRedo}
                          aria-label="重做"
                        >
                          <Redo2 size={17} aria-hidden="true" />
                          <span>重做</span>
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        重做 · Ctrl/Cmd + Shift + Z
                      </TooltipContent>
                    </Tooltip>
                  </div>
                </div>
              </section>

              <aside className="right-panel" aria-label="配色生成器栏">
                {renderGenerator(false)}
              </aside>
            </div>
          )}
        </main>

        <Toaster
          theme="system"
          position="top-center"
          duration={1600}
          visibleToasts={1}
          offset={{ top: 64 }}
          mobileOffset={{ top: 62 }}
        />

        <AlertDialog
          open={exportWarningOpen}
          onOpenChange={setExportWarningOpen}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {exportWarningMissingMode === 'light'
                  ? '当前只修改了深色配色，确认导出？'
                  : '当前只修改了浅色配色，确认导出？'}
              </AlertDialogTitle>
              <AlertDialogDescription className="sr-only">
                另一模式的配色尚未调整，你可以先切换过去修改或直接导出。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel
                onClick={() => {
                  setExportWarningOpen(false);
                  handleModeChange(exportWarningMissingMode);
                }}
              >
                {exportWarningMissingMode === 'light'
                  ? '修改浅色配色'
                  : '修改深色配色'}
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setExportWarningOpen(false);
                  executeCopy();
                }}
              >
                确定
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <OnboardingTour tier={tier} />
      </div>
    </TooltipProvider>
  );
}
