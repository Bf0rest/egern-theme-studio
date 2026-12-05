import { IconButton, Switch } from '@radix-ui/themes';
import { Link2, X } from 'lucide-react';
import type {
  BackgroundMode,
  Mode,
  NonStructureKey,
  ThemeColors,
  ThemeSyncs,
  TokenKey,
} from '../theme/model';
import {
  CATEGORY_KEYS,
  CONTROL_KEYS,
  STRUCTURE_KEYS,
  isNonStructureKey,
} from '../theme/model';
import { ColorPickerPopover } from './ColorPickerPopover';

interface TokenInspectorProps {
  colors: ThemeColors;
  mode: Mode;
  syncs: ThemeSyncs;
  backgroundMode: BackgroundMode;
  compact?: boolean;
  onHoverToken: (key: TokenKey | null) => void;
  onFocusToken?: (key: TokenKey, highlight?: boolean) => void;
  onBlurToken?: (key: TokenKey) => void;
  onPreviewColor?: (key: TokenKey, value: string | null) => void;
  onUpdateColor: (key: TokenKey, value: string | null) => void;
  onToggleSync: (key: NonStructureKey) => void;
  onChangeBackgroundMode: (mode: BackgroundMode) => void;
  onToggleAllCategorySync: () => void;
  onClose?: () => void;
}

type GroupId = 'structure' | 'control' | 'category';

interface TokenGroup {
  id: GroupId;
  label: string;
  keys: readonly TokenKey[];
}

const GROUPS: readonly TokenGroup[] = [
  {
    id: 'structure',
    label: '结构层',
    keys: STRUCTURE_KEYS,
  },
  {
    id: 'control',
    label: '控件层',
    keys: CONTROL_KEYS,
  },
  {
    id: 'category',
    label: '分类层',
    keys: CATEGORY_KEYS,
  },
];

const MODE_LABEL: Record<Mode, string> = {
  dark: '深色值',
  light: '浅色值',
};

const TOKEN_LABELS: Record<TokenKey, string> = {
  groupedBackground: '背景颜色',
  background: '连接页底色',
  secondaryGroupedBackground: '卡片底色',
  tertiaryGroupedBackground: '轨道与策略组内格',
  tabBarBackground: '底部导航栏',
  accent: '按钮与导航栏图标',
  blue: '蓝色',
  green: '绿色',
  orange: '橙色',
  purple: '紫色',
  red: '红色',
  cyan: '青色',
  indigo: '靛蓝',
  teal: '青绿',
  yellow: '黄色',
};

const STRUCTURE_PRIMARY_KEYS: readonly TokenKey[] = [
  'groupedBackground',
  'secondaryGroupedBackground',
  'tertiaryGroupedBackground',
];

const BACKGROUND_MODE_OPTIONS: ReadonlyArray<{
  value: BackgroundMode;
  label: string;
}> = [
  { value: 'default', label: '默认' },
  { value: 'groupedBackground', label: '同背景' },
  { value: 'secondaryGroupedBackground', label: '同卡片' },
  { value: 'custom', label: '自定义' },
];

export function TokenInspector({
  colors,
  mode,
  syncs,
  backgroundMode,
  compact = false,
  onHoverToken,
  onFocusToken,
  onBlurToken,
  onPreviewColor,
  onUpdateColor,
  onToggleSync,
  onChangeBackgroundMode,
  onToggleAllCategorySync,
  onClose,
}: TokenInspectorProps) {
  const accentSynced = syncs.accent;
  const allCategorySynced = CATEGORY_KEYS.every((key) => syncs[key]);
  const fallback = colors.secondaryGroupedBackground[mode] ?? '#000000';
  const tabBarIsNull = colors.tabBarBackground[mode] === null;

  const enterRow = (key: TokenKey) => {
    onHoverToken(key);
  };

  const renderRow = (
    key: TokenKey,
    showSync: boolean,
    reserveActionSlot = false,
  ) => {
    const value = colors[key][mode];
    const isNull = key === 'tabBarBackground' && value === null;
    const isLockedByMode =
      (key === 'background' && backgroundMode !== 'custom') || isNull;
    const synced = showSync && isNonStructureKey(key) ? syncs[key] : false;
    const cnTitle = TOKEN_LABELS[key];
    const label = synced
      ? `${cnTitle} · 深浅同步`
      : `${cnTitle} · ${MODE_LABEL[mode]}`;

    return (
      <div
        className={`token-row${synced ? ' is-synced' : ''}${reserveActionSlot ? ' token-row--reserve-slot' : ''}`}
        key={key}
        data-token={key}
        onMouseEnter={() => enterRow(key)}
        onMouseLeave={() => onHoverToken(null)}
        onFocusCapture={() => enterRow(key)}
        onBlurCapture={() => onHoverToken(null)}
      >
        <ColorPickerPopover
          value={value}
          fallback={fallback}
          label={label}
          disabled={isLockedByMode}
          onOpen={() => onFocusToken?.(key)}
          onClose={() => onBlurToken?.(key)}
          onPreview={(hex) => onPreviewColor?.(key, hex)}
          onChange={(hex) => onUpdateColor(key, hex)}
        />
        <span
          className="token-title"
          title={key}
        >
          {cnTitle}
          {key === 'indigo' ? (
            <span className="token-inline-note">规则环/被选策略</span>
          ) : null}
        </span>
        {isNull ? (
          <span className="token-hex token-hex--muted">跟随系统</span>
        ) : (
          <span className="token-hex tabular" title={value ?? undefined}>
            {value}
          </span>
        )}
        {showSync && isNonStructureKey(key) ? (
          <button
            type="button"
            className={`sync-icon-btn${synced ? ' is-synced' : ''}`}
            aria-pressed={synced}
            aria-label={`${synced ? '关闭' : '开启'} ${cnTitle} 深浅同步`}
            title={
              synced
                ? '深浅同步已开启（修改同时写入浅色与深色）'
                : '开启深浅同步修改'
            }
            onClick={() => onToggleSync(key)}
          >
            <Link2 size={13} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    );
  };

  return (
    <section className="side-panel inspector-panel" aria-label="颜色配置面板">
      <header className={`panel-head${compact ? ' panel-head--compact' : ''}`}>
        <div className="panel-head-left">
          {!compact ? <h2 className="panel-title">颜色</h2> : null}
          <span className="mode-chip">{MODE_LABEL[mode]}</span>
        </div>
        <div className="panel-head-right">
          {onClose ? (
            <IconButton
              size="1"
              variant="ghost"
              color="gray"
              onClick={onClose}
              aria-label="关闭颜色面板"
              title="关闭"
            >
              <X size={16} />
            </IconButton>
          ) : null}
        </div>
      </header>

      <div className="inspector-scroll">
        {GROUPS.map((group) => (
          <section className="token-group" key={group.id} aria-label={group.label}>
            <header className="token-group-head">
              <span className="group-name">{group.label}</span>
              {group.id === 'control' ? (
                <label
                  className="group-sync-toggle"
                  title={
                    accentSynced
                      ? '关闭按钮与导航栏图标的深浅同步'
                      : '开启按钮与导航栏图标的深浅同步'
                  }
                >
                  <span>深浅同步</span>
                  <Switch
                    size="1"
                    checked={accentSynced}
                    aria-label="按钮与导航栏图标深浅同步"
                    onCheckedChange={() => onToggleSync('accent')}
                  />
                </label>
              ) : group.id === 'category' ? (
                <label
                  className="group-sync-toggle"
                  title={
                    allCategorySynced
                      ? '取消 9 个分类色的深浅同步'
                      : '开启 9 个分类色的深浅全同步'
                  }
                >
                  <span>深浅同步</span>
                  <Switch
                    size="1"
                    checked={allCategorySynced}
                    aria-label="9 个分类色深浅同步"
                    onCheckedChange={() => onToggleAllCategorySync()}
                  />
                </label>
              ) : null}
            </header>
            <div className="token-list">
              {group.id === 'structure' ? (
                <>
                  {STRUCTURE_PRIMARY_KEYS.map((key) =>
                    renderRow(key, false, true),
                  )}

                  <div className="structure-divider" aria-hidden="true" />

                  <div className="structure-mode-block">
                    {renderRow('background', false, true)}
                    <div
                      className="grid-action-bar token-mode-bar"
                      role="radiogroup"
                      aria-label="连接页底色模式"
                    >
                      {BACKGROUND_MODE_OPTIONS.map((option) => {
                        const active = backgroundMode === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            className={`grid-bar-btn${active ? ' is-active' : ''}`}
                            onClick={() => onChangeBackgroundMode(option.value)}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="structure-divider" aria-hidden="true" />

                  <div className="structure-mode-block">
                    {renderRow('tabBarBackground', false, true)}
                    <div
                      className="grid-action-bar token-mode-bar"
                      role="radiogroup"
                      aria-label="底部导航栏模式"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={tabBarIsNull}
                        className={`grid-bar-btn${tabBarIsNull ? ' is-active' : ''}`}
                        onClick={() => {
                          onFocusToken?.('tabBarBackground', false);
                          if (!tabBarIsNull) {
                            onUpdateColor('tabBarBackground', null);
                          }
                        }}
                      >
                        跟随系统
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={!tabBarIsNull}
                        className={`grid-bar-btn${!tabBarIsNull ? ' is-active' : ''}`}
                        onClick={() => {
                          onFocusToken?.('tabBarBackground', false);
                          if (tabBarIsNull) {
                            onUpdateColor('tabBarBackground', fallback);
                          }
                        }}
                      >
                        自定义
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                group.keys.map((key) =>
                  renderRow(
                    key,
                    group.id === 'category',
                    group.id === 'control',
                  ),
                )
              )}
            </div>
          </section>
        ))}
        <div className="panel-bottom-space" />
      </div>
    </section>
  );
}
