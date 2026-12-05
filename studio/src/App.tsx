import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SegmentedControl, Theme } from '@radix-ui/themes';
import { ChevronRight, Moon, Palette, Redo2, Sun, Undo2, X } from 'lucide-react';
import type { InteractiveTabId, ScrollRequest } from './components/PhonePreview';
import { PhonePreview } from './components/PhonePreview';
import { TokenInspector } from './components/TokenInspector';
import { GeneratorPanel } from './components/GeneratorPanel';
import { TopBar } from './components/TopBar';
import type {
  CategoryKey,
  Mode,
  NonStructureKey,
  StructurePairOption,
  StructurePairs,
  ThemeLocks,
  ThemeState,
  ThemeSyncs,
  TokenKey,
} from './theme/model';
import {
  CATEGORY_KEYS,
  createPresetLocks,
  createPresetStructurePairs,
  createPresetSyncs,
  createPresetTheme,
  isNonStructureKey,
  loadStoredTheme,
  serializeTheme,
  THEME_STORAGE_KEY,
  themeEquals,
  withBackgroundFollow,
  withKeysSyncedToMode,
  withModeColor,
  withSyncedColor,
  applyCategoryUpdates,
} from './theme/model';
import type { GeneratedPalette } from './theme/generator';

interface HistoryState {
  present: ThemeState;
  past: ThemeState[];
  future: ThemeState[];
}

type HistoryAction =
  | { type: 'commit'; next: ThemeState }
  | { type: 'undo' }
  | { type: 'redo' };

const HISTORY_LIMIT = 80;

function historyReducer(
  state: HistoryState,
  action: HistoryAction,
): HistoryState {
  if (action.type === 'commit') {
    if (themeEquals(state.present, action.next)) return state;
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
  return {
    present: loadStoredTheme(),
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

type ViewportTier = 'wide' | 'tablet' | 'mobile';

function readViewportTier(): ViewportTier {
  if (window.matchMedia('(max-width: 899.98px)').matches) return 'mobile';
  if (window.matchMedia('(max-width: 1179.98px)').matches) return 'tablet';
  return 'wide';
}

function useViewportTier(): ViewportTier {
  const [tier, setTier] = useState<ViewportTier>(readViewportTier);

  useEffect(() => {
    const mobileQuery = window.matchMedia('(max-width: 899.98px)');
    const tabletQuery = window.matchMedia('(max-width: 1179.98px)');
    const handleChange = () => setTier(readViewportTier());
    mobileQuery.addEventListener('change', handleChange);
    tabletQuery.addEventListener('change', handleChange);
    return () => {
      mobileQuery.removeEventListener('change', handleChange);
      tabletQuery.removeEventListener('change', handleChange);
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
  const [syncs, setSyncs] = useState<ThemeSyncs>(() => createPresetSyncs(false));
  const [structurePairs, setStructurePairs] = useState<StructurePairs>(() =>
    createPresetStructurePairs(),
  );
  const [hoverToken, setHoverToken] = useState<TokenKey | null>(null);
  const [editingToken, setEditingToken] = useState<TokenKey | null>(null);
  const [scrollRequest, setScrollRequest] = useState<ScrollRequest | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [previewOverride, setPreviewOverride] = useState<{
    key: TokenKey;
    mode: Mode;
    value: string;
  } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const tier = useViewportTier();
  const [leftOpen, setLeftOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<InteractiveTabId>('analytics');
  const [mobileTab, setMobileTab] = useState<'colors' | 'generator'>('colors');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  useEffect(() => {
    setLeftOpen(false);
    setMobileSheetOpen(false);
    setEditingToken(null);
  }, [tier]);

  const handleToggleLeft = useCallback(() => {
    setLeftOpen((prev) => !prev);
  }, []);

  const hasDrawerOpen = tier === 'tablet' && leftOpen;

  useEffect(() => {
    if (!hasDrawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.querySelector('[role="dialog"]')) return;
      setLeftOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasDrawerOpen]);

  const theme = history.present;

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current !== null) {
      window.clearTimeout(toastTimer.current);
    }
    toastTimer.current = window.setTimeout(() => {
      setToast(null);
      toastTimer.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) {
        window.clearTimeout(toastTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, serializeTheme(theme));
      } catch {
        // 离线单文件在隐私模式下可能禁用 localStorage，预览仍可继续。
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [theme]);

  const commit = useCallback(
    (next: ThemeState) => {
      setPreviewOverride(null);
      dispatch({ type: 'commit', next });
    },
    [dispatch],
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
      const pairTarget = structurePairs[mode];
      if (
        pairTarget !== 'none' &&
        (key === 'background' || key === pairTarget)
      ) {
        commit(
          withModeColor(
            withModeColor(theme, 'background', mode, value),
            pairTarget,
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
    [commit, mode, structurePairs, syncs, theme],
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
      if (key === 'tertiaryGroupedBackground') {
        if (activeTab === 'policies') return;
        if (activeTab !== 'analytics') setActiveTab('analytics');
        setScrollRequest({ section: 'hostname', nonce: Date.now() });
        return;
      }
      if (key === 'secondaryGroupedBackground') {
        if (activeTab === 'settings') {
          setScrollRequest({ section: 'top', nonce: Date.now() });
          return;
        }
        if (activeTab !== 'analytics') setActiveTab('analytics');
        setScrollRequest({ section: 'top', nonce: Date.now() });
        return;
      }
      if (activeTab !== 'analytics') setActiveTab('analytics');
      setScrollRequest({ section: 'top', nonce: Date.now() });
    },
    [activeTab],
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
      setSyncs((previous) => ({ ...previous, [key]: nextSynced }));
      if (nextSynced) {
        const currentVal = theme.colors[key][mode];
        const hadDiff = theme.colors[key].light !== theme.colors[key].dark;
        commit(withSyncedColor(theme, key, currentVal));
        showToast(
          hadDiff
            ? `${key} 已开启深浅同步（另一档已同步）`
            : `${key} 已开启深浅同步`,
        );
      }
    },
    [commit, mode, showToast, syncs, theme],
  );

  const handleToggleStructurePair = useCallback(
    (target: StructurePairOption) => {
      const next = structurePairs[mode] === target ? 'none' : target;
      setStructurePairs((previous) => ({ ...previous, [mode]: next }));
      if (next === 'none') {
        showToast('已关闭结构层配对同步');
        return;
      }
      commit(
        withModeColor(theme, 'background', mode, theme.colors[target][mode]),
      );
      showToast(
        target === 'groupedBackground'
          ? '已开启配对同步：页面底色 ↔ 连接页底色'
          : '已开启配对同步：连接页底色 ↔ 卡片底色',
      );
    },
    [commit, mode, showToast, structurePairs, theme],
  );

  const handleToggleAllCategorySync = useCallback(() => {
    const next = !CATEGORY_KEYS.every((key) => syncs[key]);
    setSyncs((previous) => {
      const updated = { ...previous };
      for (const key of CATEGORY_KEYS) updated[key] = next;
      return updated;
    });
    if (next) {
      commit(withKeysSyncedToMode(theme, CATEGORY_KEYS, mode));
      showToast(
        mode === 'dark'
          ? '已全同步：9 个分类色的浅色已同步为当前深色'
          : '已全同步：9 个分类色的深色已同步为当前浅色',
      );
    } else {
      showToast('已取消 9 个分类色的深浅同步');
    }
  }, [commit, mode, showToast, syncs, theme]);

  const handleApplyGenerated = useCallback(
    (updates: GeneratedPalette) => {
      const modes = new Set<Mode>();
      for (const update of Object.values(updates)) {
        if (!update) continue;
        if (update.light !== undefined) modes.add('light');
        if (update.dark !== undefined) modes.add('dark');
      }
      const syncedUpdate = CATEGORY_KEYS.some(
        (key) => syncs[key] && updates[key] !== undefined,
      );
      if (syncedUpdate) {
        modes.add('light');
        modes.add('dark');
      }
      const next = applyCategoryUpdates(theme, updates, { syncs, mode });
      commit(withBackgroundFollow(next, structurePairs, [...modes]));
    },
    [commit, mode, structurePairs, syncs, theme],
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
        colors = { ...colors, [key]: { ...defaults.colors[key] } };
      }
    }
    commit({ ...theme, colors });
  }, [commit, locks, mode, syncs, theme]);

  const handleReset = useCallback(() => {
    setSyncs(createPresetSyncs(false));
    setStructurePairs(createPresetStructurePairs());
    commit(createPresetTheme());
    showToast('已还原默认主题');
  }, [commit, showToast]);

  const handleImport = useCallback(
    (imported: ThemeState) => {
      setSyncs(createPresetSyncs(false));
      setStructurePairs(createPresetStructurePairs());
      commit(imported);
      showToast(`已导入「${imported.name}」`);
    },
    [commit, showToast],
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
    if (!previewOverride) return theme;
    const { key, mode: previewMode, value } = previewOverride;
    let next = withModeColor(theme, key, previewMode, value);
    const target = structurePairs[previewMode];
    if (target !== 'none' && (key === 'background' || key === target)) {
      next = withModeColor(next, target, previewMode, value);
      next = withModeColor(next, 'background', previewMode, value);
    }
    return next;
  }, [previewOverride, structurePairs, theme]);

  const effectiveHoverToken = editingToken ?? hoverToken;

  const renderInspector = (asDrawer: boolean, compact = false) => (
    <TokenInspector
      colors={theme.colors}
      mode={mode}
      syncs={syncs}
      structurePair={structurePairs[mode]}
      compact={compact}
      onHoverToken={setHoverToken}
      onFocusToken={handleFocusToken}
      onBlurToken={handleBlurToken}
      onPreviewColor={handlePreviewColor}
      onUpdateColor={handleUpdateColor}
      onToggleSync={handleToggleSync}
      onToggleStructurePair={handleToggleStructurePair}
      onToggleAllCategorySync={handleToggleAllCategorySync}
      onClose={asDrawer ? () => setLeftOpen(false) : undefined}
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
        scrollRequest={scrollRequest}
        onToggleMode={handleTogglePreviewMode}
      />
    </>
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
                  scrollRequest={scrollRequest}
                  zoomBarRaised={mobileSheetOpen}
                  onToggleMode={handleTogglePreviewMode}
                />

                {!mobileSheetOpen ? (
                  <button
                    type="button"
                    className="mobile-palette-fab"
                    aria-label="打开调色与生成工具"
                    title="打开调色与生成工具"
                    onClick={() => setMobileSheetOpen(true)}
                  >
                    <Palette size={22} strokeWidth={2.1} aria-hidden="true" />
                  </button>
                ) : null}
              </section>

              {mobileSheetOpen ? (
                <section
                  className="mobile-overlay-sheet"
                  aria-label="移动端调色与生成浮层"
                >
                  <div className="mobile-sheet-header">
                    <div className="mobile-sheet-top">
                      <div
                        className="mobile-tab-segment"
                        role="tablist"
                        aria-label="工具页面切换"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={mobileTab === 'colors'}
                          className={`grid-bar-btn${mobileTab === 'colors' ? ' is-active' : ''}`}
                          onClick={() => setMobileTab('colors')}
                        >
                          调色
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={mobileTab === 'generator'}
                          className={`grid-bar-btn${mobileTab === 'generator' ? ' is-active' : ''}`}
                          onClick={() => setMobileTab('generator')}
                        >
                          生成器
                        </button>
                      </div>

                      <button
                        type="button"
                        className="grid-bar-btn mobile-close-btn"
                        onClick={() => {
                          setEditingToken(null);
                          setMobileSheetOpen(false);
                        }}
                        title="收起工具面板"
                        aria-label="收起工具面板"
                      >
                        <X size={18} aria-hidden="true" />
                      </button>
                    </div>

                    <div
                      className="grid-action-bar mobile-tool-bar"
                      role="group"
                      aria-label="页面快捷操作"
                    >
                      <button
                        type="button"
                        className="grid-bar-btn"
                        disabled={history.past.length === 0}
                        onClick={handleUndo}
                        title="撤销"
                        aria-label="撤销"
                      >
                        <Undo2 size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="grid-bar-btn"
                        disabled={history.future.length === 0}
                        onClick={handleRedo}
                        title="重做"
                        aria-label="重做"
                      >
                        <Redo2 size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="grid-bar-btn"
                        onClick={handleTogglePreviewMode}
                        title={mode === 'dark' ? '当前深色，点击切换浅色模式' : '当前浅色，点击切换深色模式'}
                        aria-label={mode === 'dark' ? '当前深色模式，切换浅色模式' : '当前浅色模式，切换深色模式'}
                      >
                        {mode === 'dark' ? (
                          <Moon size={16} aria-hidden="true" />
                        ) : (
                          <Sun size={16} aria-hidden="true" />
                        )}
                        <span>{mode === 'dark' ? '深色' : '浅色'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="mobile-sheet-body">
                    {mobileTab === 'colors'
                      ? renderInspector(false, true)
                      : renderGenerator(true)}
                  </div>
                </section>
              ) : null}
            </div>
          ) : (
            <div className="studio-layout">
              {tier === 'wide' ? (
                <aside className="left-panel" aria-label="颜色侧边栏">
                  {renderInspector(false)}
                </aside>
              ) : null}

              <section className="stage-panel" aria-label="iPhone 预览舞台">
                {tier !== 'wide' && !leftOpen ? (
                  <button
                    type="button"
                    className="edge-tab edge-tab-left"
                    onClick={handleToggleLeft}
                    title="展开颜色栏"
                    aria-label="展开颜色栏"
                  >
                    <ChevronRight size={15} aria-hidden="true" />
                    <span className="edge-tab-label">颜色</span>
                  </button>
                ) : null}

                {stageContent}

                <div className="stage-history-pill" role="group" aria-label="历史操作">
                  <button
                    type="button"
                    className="history-btn"
                    disabled={history.past.length === 0}
                    onClick={handleUndo}
                    title="撤销 · Ctrl/Cmd + Z"
                    aria-label="撤销"
                  >
                    <Undo2 size={17} />
                  </button>
                  <span className="history-divider" aria-hidden="true" />
                  <button
                    type="button"
                    className="history-btn"
                    disabled={history.future.length === 0}
                    onClick={handleRedo}
                    title="重做 · Ctrl/Cmd + Shift + Z"
                    aria-label="重做"
                  >
                    <Redo2 size={17} />
                  </button>
                </div>
              </section>

              <aside className="right-panel" aria-label="配色生成器栏">
                {renderGenerator(false)}
              </aside>

              {tier === 'tablet' && leftOpen ? (
                <aside className="drawer-panel" aria-label="颜色侧边栏">
                  {renderInspector(true)}
                </aside>
              ) : null}
            </div>
          )}
        </main>

        {toast ? (
          <div className="studio-toast" role="status" aria-live="polite">
            {toast}
          </div>
        ) : null}
      </div>
    </Theme>
  );
}
