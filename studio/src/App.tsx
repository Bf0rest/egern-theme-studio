import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Dialog,
  Flex,
  IconButton,
  SegmentedControl,
  Separator,
  Theme,
  Tooltip,
  VisuallyHidden,
} from '@radix-ui/themes';
import * as Toast from '@radix-ui/react-toast';
import { Dices, Moon, Palette, Redo2, Sun, Undo2, X } from 'lucide-react';
import type { InteractiveTabId, ScrollRequest } from './components/PhonePreview';
import { PhonePreview } from './components/PhonePreview';
import type { ConnectionFilter } from './components/phone/ConnectionsPage';
import { TokenInspector } from './components/TokenInspector';
import { GeneratorPanel } from './components/GeneratorPanel';
import { TopBar } from './components/TopBar';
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
  serializeTheme,
  THEME_STORAGE_KEY,
  themeEquals,
  withKeysSyncedToMode,
  withModeColor,
  withSyncedColor,
  applyCategoryUpdates,
} from './theme/model';
import type { GeneratedPalette } from './theme/generator';
import { rollFullTheme } from './theme/generator';

interface HistorySnapshot {
  theme: ThemeState;
  syncs: ThemeSyncs;
  backgroundModes: BackgroundModes;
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

interface ToastMessage {
  id: number;
  message: string;
}

const HISTORY_LIMIT = 80;

function snapshotEquals(a: HistorySnapshot, b: HistorySnapshot): boolean {
  if (!themeEquals(a.theme, b.theme)) return false;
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
  const [mode, setMode] = useState<Mode>('dark');
  const [locks, setLocks] = useState<ThemeLocks>(() => createPresetLocks(false));
  const [hoverToken, setHoverToken] = useState<TokenKey | null>(null);
  const [editingToken, setEditingToken] = useState<TokenKey | null>(null);
  const [scrollRequest, setScrollRequest] = useState<ScrollRequest | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [previewOverride, setPreviewOverride] = useState<{
    key: TokenKey;
    mode: Mode;
    value: string;
  } | null>(null);
  const tier = useViewportTier();
  const [activeTab, setActiveTab] = useState<InteractiveTabId>('analytics');
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [connectionsFilter, setConnectionsFilter] =
    useState<ConnectionFilter | null>(null);
  const [mobileTab, setMobileTab] = useState<'colors' | 'generator'>('colors');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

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
    setEditingToken(null);
  }, [tier]);

  const { theme, syncs, backgroundModes } = history.present;

  const showToast = useCallback((message: string) => {
    setToast({ id: Date.now(), message });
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
      dispatch({
        type: 'commit',
        next: {
          theme: patch.theme ?? theme,
          syncs: patch.syncs ?? syncs,
          backgroundModes: patch.backgroundModes ?? backgroundModes,
        },
      });
    },
    [backgroundModes, dispatch, syncs, theme],
  );

  const commit = useCallback(
    (next: ThemeState) => {
      commitSnapshot({ theme: next });
    },
    [commitSnapshot],
  );

  const handleUndo = useCallback(() => {
    setPreviewOverride(null);
    dispatch({ type: 'undo' });
  }, [dispatch]);

  const handleRedo = useCallback(() => {
    setPreviewOverride(null);
    dispatch({ type: 'redo' });
  }, [dispatch]);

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
      if (isNonStructureKey(key) && syncs[key]) {
        commit(withSyncedColor(theme, key, value));
        return;
      }
      commit(withModeColor(theme, key, mode, value));
    },
    [backgroundModes, commit, mode, syncs, theme],
  );

  const handleModeChange = useCallback((nextMode: Mode) => {
    setMode(nextMode);
    setHoverToken(null);
    setEditingToken(null);
    setPreviewOverride(null);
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
      if (connectionsOpen && (key === 'indigo' || key === 'teal' || key === 'blue' || key === 'purple' || key === 'green' || key === 'red')) {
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
        const hadDiff = theme.colors[key].light !== theme.colors[key].dark;
        commitSnapshot({
          theme: withSyncedColor(theme, key, currentVal),
          syncs: nextSyncs,
        });
        showToast(
          hadDiff
            ? `${key} 已开启深浅同步（另一档已同步）`
            : `${key} 已开启深浅同步`,
        );
      } else {
        commitSnapshot({ syncs: nextSyncs });
      }
    },
    [commitSnapshot, mode, showToast, syncs, theme],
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
      commitSnapshot({
        theme: withKeysSyncedToMode(theme, CATEGORY_KEYS, mode),
        syncs: nextSyncs,
      });
      showToast(
        mode === 'dark'
          ? '已全同步：9 个分类色的浅色已同步为当前深色'
          : '已全同步：9 个分类色的深色已同步为当前浅色',
      );
    } else {
      commitSnapshot({ syncs: nextSyncs });
      showToast('已取消 9 个分类色的深浅同步');
    }
  }, [commitSnapshot, mode, showToast, syncs, theme]);

  const handleApplyGenerated = useCallback(
    (updates: GeneratedPalette) => {
      commit(applyCategoryUpdates(theme, updates, { syncs, mode }));
    },
    [commit, mode, syncs, theme],
  );

  const handleRestoreDefaults = useCallback(() => {
    const defaults = createPresetTheme();
    let colors = theme.colors;
    for (const key of CATEGORY_KEYS) {
      if (locks[key]) continue;
      if (syncs[key]) {
        const synced = defaults.colors[key][mode];
        colors = { ...colors, [key]: { light: synced, dark: synced } };
      } else {
        colors = {
          ...colors,
          [key]: { ...colors[key], [mode]: defaults.colors[key][mode] },
        };
      }
    }
    commit({ ...theme, colors });
  }, [commit, locks, mode, syncs, theme]);

  const handleReset = useCallback(() => {
    commitSnapshot({
      theme: createPresetTheme(),
      syncs: createPresetSyncs(false),
      backgroundModes: createPresetBackgroundModes(),
    });
    showToast('已还原默认主题');
  }, [commitSnapshot, showToast]);

  const handleImport = useCallback(
    (imported: ThemeState) => {
      commitSnapshot({
        theme: imported,
        syncs: createPresetSyncs(false),
        backgroundModes: inferBackgroundModes(imported),
      });
      showToast(`已导入「${imported.name}」`);
    },
    [commitSnapshot, showToast],
  );

  const handleCopy = useCallback(() => {
    const text = serializeTheme(theme);
    const done = (success: boolean) => {
      showToast(
        success
          ? '已复制主题 JSON（可在 name 字段或 Egern 内改名）'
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
  }, [showToast, theme]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      const isUndo = key === 'z' && !event.shiftKey;
      const isRedo = (key === 'z' && event.shiftKey) || key === 'y';
      if (!isUndo && !isRedo) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest('input, textarea, select, [contenteditable]')
      ) {
        return;
      }
      // 对话框（导入弹窗、移动端抽屉、取色 Popover）打开时不劫持全局撤销。
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      if (isRedo) {
        handleRedo();
      } else {
        handleUndo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleRedo, handleUndo]);

  const displayTheme = useMemo(() => {
    if (!previewOverride) return theme;
    const { key, mode: previewMode, value } = previewOverride;
    let next = withModeColor(theme, key, previewMode, value);
    const bgMode = backgroundModes[previewMode];
    if (
      (key === 'groupedBackground' && bgMode === 'groupedBackground') ||
      (key === 'secondaryGroupedBackground' &&
        bgMode === 'secondaryGroupedBackground')
    ) {
      next = withModeColor(next, 'background', previewMode, value);
    }
    return next;
  }, [backgroundModes, previewOverride, theme]);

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
      mode={mode}
      locks={locks}
      hideHeader={hideHeader}
      onApply={handleApplyGenerated}
      onToggleLock={handleToggleLock}
      onRestoreDefaults={handleRestoreDefaults}
      onToast={showToast}
    />
  );

  const handleTogglePreviewMode = useCallback(() => {
    handleModeChange(mode === 'dark' ? 'light' : 'dark');
  }, [handleModeChange, mode]);

  const handleRollFullTheme = useCallback(() => {
    const nextTheme = rollFullTheme(theme, locks, backgroundModes);
    // rollFullTheme 会同时重写深浅两档；把已开启同步的分类键重新钳制到当前模式，
    // 使随机配色严格遵守深浅同步开关。
    const syncedCategoryKeys = CATEGORY_KEYS.filter((key) => syncs[key]);
    const syncedTheme =
      syncedCategoryKeys.length > 0
        ? withKeysSyncedToMode(nextTheme, syncedCategoryKeys, mode)
        : nextTheme;
    commitSnapshot({ theme: syncedTheme });
  }, [backgroundModes, commitSnapshot, locks, mode, syncs, theme]);

  const stageContent = (
    <>
      <div className="stage-mode-bar">
        <SegmentedControl.Root
          className="mode-segments"
          size="2"
          value={mode}
          onValueChange={(value) => {
            if (value === 'dark' || value === 'light') handleModeChange(value);
          }}
          aria-label="预览与编辑同步模式"
        >
          <SegmentedControl.Item value="dark">深色</SegmentedControl.Item>
          <SegmentedControl.Item value="light">浅色</SegmentedControl.Item>
        </SegmentedControl.Root>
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

  const mobileDock = (
    <Flex
      className="mobile-app-dock"
      role="toolbar"
      aria-label="快捷工具栏"
      align="center"
      gap="1"
    >
      <Tooltip content="一键生成整套可读配色">
        <Button
          variant="ghost"
          color="gray"
          radius="full"
          className="mobile-dock-item"
          onClick={handleRollFullTheme}
          aria-label="一键生成整套可读配色"
        >
          <Dices size={20} strokeWidth={1.9} aria-hidden="true" />
          <span>随机</span>
        </Button>
      </Tooltip>
      <Tooltip content="撤销上一步修改">
        <Button
          variant="ghost"
          color="gray"
          radius="full"
          className="mobile-dock-item"
          disabled={history.past.length === 0}
          onClick={handleUndo}
          aria-label="撤销"
        >
          <Undo2 size={20} strokeWidth={1.9} aria-hidden="true" />
          <span>撤销</span>
        </Button>
      </Tooltip>
      <Tooltip content="重做下一步修改">
        <Button
          variant="ghost"
          color="gray"
          radius="full"
          className="mobile-dock-item"
          disabled={history.future.length === 0}
          onClick={handleRedo}
          aria-label="重做"
        >
          <Redo2 size={20} strokeWidth={1.9} aria-hidden="true" />
          <span>重做</span>
        </Button>
      </Tooltip>
      <Tooltip content="打开调色与生成工具">
        <Button
          variant="solid"
          radius="full"
          className="mobile-dock-item"
          onClick={() => setMobileSheetOpen(true)}
          aria-label="打开调色与生成工具"
        >
          <Palette size={20} strokeWidth={2} aria-hidden="true" />
          <span>画板</span>
        </Button>
      </Tooltip>
    </Flex>
  );

  return (
    <Theme
      appearance="dark"
      grayColor="gray"
      accentColor="indigo"
      radius="medium"
      scaling="100%"
    >
      <div className="studio-shell">
        <TopBar
          onReset={handleReset}
          onImport={handleImport}
          onCopy={handleCopy}
        />

        <main className="studio-main">
          {tier === 'mobile' ? (
            <div className="mobile-layout">
              <section
                className="mobile-preview-stage"
                aria-label="移动端可缩放画布预览"
              >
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
                  mobileDock={!mobileSheetOpen ? mobileDock : null}
                  onToggleMode={handleTogglePreviewMode}
                />
              </section>

              <Dialog.Root
                open={mobileSheetOpen}
                onOpenChange={(open) => {
                  setMobileSheetOpen(open);
                  if (!open) setEditingToken(null);
                }}
              >
                <Dialog.Content className="mobile-sheet-dialog">
                  <VisuallyHidden>
                    <Dialog.Title>移动端调色与生成浮层</Dialog.Title>
                    <Dialog.Description>
                      调整主题颜色或生成配色，按 Esc 收起面板。
                    </Dialog.Description>
                  </VisuallyHidden>

                  <div className="mobile-sheet-header">
                    <Flex
                      align="center"
                      gap="2"
                      className="mobile-sheet-top"
                    >
                      <SegmentedControl.Root
                        className="mobile-tab-segment"
                        size="2"
                        value={mobileTab}
                        onValueChange={(value) => {
                          if (value === 'colors' || value === 'generator') {
                            setMobileTab(value);
                          }
                        }}
                        aria-label="工具页面切换"
                      >
                        <SegmentedControl.Item value="colors">
                          调色
                        </SegmentedControl.Item>
                        <SegmentedControl.Item value="generator">
                          生成器
                        </SegmentedControl.Item>
                      </SegmentedControl.Root>

                      <Tooltip content="收起工具面板">
                        <Dialog.Close>
                          <IconButton
                            variant="ghost"
                            color="gray"
                            size="2"
                            aria-label="收起工具面板"
                          >
                            <X size={18} aria-hidden="true" />
                          </IconButton>
                        </Dialog.Close>
                      </Tooltip>
                    </Flex>

                    <Flex
                      align="center"
                      gap="2"
                      className="mobile-tool-bar"
                      role="group"
                      aria-label="页面快捷操作"
                    >
                      <Tooltip content="撤销">
                        <IconButton
                          variant="ghost"
                          color="gray"
                          size="2"
                          disabled={history.past.length === 0}
                          onClick={handleUndo}
                          aria-label="撤销"
                        >
                          <Undo2 size={16} aria-hidden="true" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip content="重做">
                        <IconButton
                          variant="ghost"
                          color="gray"
                          size="2"
                          disabled={history.future.length === 0}
                          onClick={handleRedo}
                          aria-label="重做"
                        >
                          <Redo2 size={16} aria-hidden="true" />
                        </IconButton>
                      </Tooltip>
                      <span className="mobile-tool-spacer" />
                      <SegmentedControl.Root
                        size="1"
                        value={mode}
                        onValueChange={(value) => {
                          if (value === 'dark' || value === 'light') {
                            handleModeChange(value);
                          }
                        }}
                        aria-label="预览深浅模式"
                      >
                        <SegmentedControl.Item value="dark">
                          <Flex align="center" gap="1">
                            <Moon size={13} aria-hidden="true" />
                            <span>深色</span>
                          </Flex>
                        </SegmentedControl.Item>
                        <SegmentedControl.Item value="light">
                          <Flex align="center" gap="1">
                            <Sun size={13} aria-hidden="true" />
                            <span>浅色</span>
                          </Flex>
                        </SegmentedControl.Item>
                      </SegmentedControl.Root>
                    </Flex>
                  </div>

                  <div className="mobile-sheet-body">
                    {mobileTab === 'colors'
                      ? renderInspector(true)
                      : renderGenerator(true)}
                  </div>
                </Dialog.Content>
              </Dialog.Root>
            </div>
          ) : (
            <div className="studio-layout">
              <aside className="left-panel" aria-label="颜色侧边栏">
                {renderInspector(false)}
              </aside>

              <section className="stage-panel" aria-label="iPhone 预览舞台">
                {stageContent}

                <Flex
                  className="stage-bottom-bar"
                  align="center"
                  gap="3"
                >
                  <Flex
                    className="stage-history-pill"
                    role="group"
                    aria-label="历史操作"
                    align="center"
                    gap="1"
                  >
                    <Tooltip content="撤销 · Ctrl/Cmd + Z">
                      <IconButton
                        variant="ghost"
                        color="gray"
                        radius="full"
                        className="history-btn"
                        disabled={history.past.length === 0}
                        onClick={handleUndo}
                        aria-label="撤销"
                      >
                        <Undo2 size={17} aria-hidden="true" />
                      </IconButton>
                    </Tooltip>
                    <Separator
                      orientation="vertical"
                      size="1"
                      className="history-divider"
                    />
                    <Tooltip content="重做 · Ctrl/Cmd + Shift + Z 或 Ctrl + Y">
                      <IconButton
                        variant="ghost"
                        color="gray"
                        radius="full"
                        className="history-btn"
                        disabled={history.future.length === 0}
                        onClick={handleRedo}
                        aria-label="重做"
                      >
                        <Redo2 size={17} aria-hidden="true" />
                      </IconButton>
                    </Tooltip>
                  </Flex>

                  <Tooltip content="一键生成整套可读配色">
                    <IconButton
                      variant="ghost"
                      color="gray"
                      radius="full"
                      className="stage-roll-btn"
                      aria-label="一键生成整套配色"
                      onClick={handleRollFullTheme}
                    >
                      <Dices size={17} strokeWidth={2} aria-hidden="true" />
                    </IconButton>
                  </Tooltip>
                </Flex>
              </section>

              <aside className="right-panel" aria-label="配色生成器栏">
                {renderGenerator(false)}
              </aside>
            </div>
          )}
        </main>
      </div>

      <Toast.Provider duration={2600} swipeDirection="down">
        {toast ? (
          <Toast.Root
            key={toast.id}
            className="studio-toast"
            type="foreground"
            open
            onOpenChange={(open) => {
              if (!open) setToast(null);
            }}
          >
            <Toast.Title className="studio-toast-title">
              {toast.message}
            </Toast.Title>
          </Toast.Root>
        ) : null}
        <Toast.Viewport className="studio-toast-viewport" label="操作通知" />
      </Toast.Provider>
    </Theme>
  );
}
