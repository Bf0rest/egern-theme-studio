import { IconButton, Switch } from '@radix-ui/themes';
import { Link2, X } from 'lucide-react';
import type {
  Mode,
  NonStructureKey,
  StructurePairOption,
  StructurePairTarget,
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
  structurePair: StructurePairTarget;
  compact?: boolean;
  onHoverToken: (key: TokenKey | null) => void;
  onFocusToken?: (key: TokenKey, highlight?: boolean) => void;
  onBlurToken?: (key: TokenKey) => void;
  onPreviewColor?: (key: TokenKey, value: string | null) => void;
  onUpdateColor: (key: TokenKey, value: string | null) => void;
  onToggleSync: (key: NonStructureKey) => void;
  onToggleStructurePair: (target: StructurePairOption) => void;
  onToggleAllCategorySync: () => void;
  onClose?: () => void;
}

type GroupId = 'structure' | 'control' | 'category';

interface TokenGroup {
  id: GroupId;
  label: string;
  notes?: string;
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
    notes: '图表 / 策略 / 工具',
    keys: CATEGORY_KEYS,
  },
];

const MODE_LABEL: Record<Mode, string> = {
  dark: '深色值',
  light: '浅色值',
};

const TOKEN_LABELS: Record<TokenKey, string> = {
  groupedBackground: '页面底色',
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

export function TokenInspector({
  colors,
  mode,
  syncs,
  structurePair,
  compact = false,
  onHoverToken,
  onFocusToken,
  onBlurToken,
  onPreviewColor,
  onUpdateColor,
  onToggleSync,
  onToggleStructurePair,
  onToggleAllCategorySync,
  onClose,
}: TokenInspectorProps) {
  const accentSynced = syncs.accent;
  const allCategorySynced = CATEGORY_KEYS.every((key) => syncs[key]);
  const fallback = colors.secondaryGroupedBackground[mode] ?? '#000000';
  const upperPairActive = structurePair === 'groupedBackground';
  const lowerPairActive = structurePair === 'secondaryGroupedBackground';

  const enterRow = (key: TokenKey) => {
    onHoverToken(key);
  };

  const renderRow = (key: TokenKey, showSync: boolean) => {
    const value = colors[key][mode];
    const isNull = key === 'tabBarBackground' && value === null;
    const synced = showSync && isNonStructureKey(key) ? syncs[key] : false;
    const cnTitle = TOKEN_LABELS[key];
    const label = synced
      ? `${cnTitle} · 深浅同步`
      : `${cnTitle} · ${MODE_LABEL[mode]}`;

    return (
      <div
        className={`token-row${synced ? ' is-synced' : ''}`}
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
          disabled={isNull}
          onOpen={() => onFocusToken?.(key)}
          onClose={() => onBlurToken?.(key)}
          onPreview={(hex) => onPreviewColor?.(key, hex)}
          onChange={(hex) => onUpdateColor(key, hex)}
        />
        <span
          className="token-title"
          title={key === 'indigo' ? '靛蓝 · 规则环/被选策略' : cnTitle}
        >
          {cnTitle}
          {key === 'indigo' ? (
            <span className="token-inline-note">规则环/被选策略</span>
          ) : null}
        </span>
        {key === 'tabBarBackground' ? (
          <div className="token-null-cell">
            {!isNull ? (
              <span className="token-hex tabular" title={value ?? undefined}>
                {value}
              </span>
            ) : null}
            <div className="null-toggle" title="开启后底栏跟随系统默认半透明效果">
              <span>{isNull ? '跟随系统' : '默认'}</span>
              <Switch
                size="1"
                checked={isNull}
                aria-label="底栏背景跟随系统默认"
                onCheckedChange={(checked) => {
                  onFocusToken?.(key, false);
                  onUpdateColor(key, checked ? null : fallback);
                }}
              />
            </div>
          </div>
        ) : (
          <span className="token-hex tabular" title={value ?? undefined}>
            {value}
          </span>
        )}
        {showSync && isNonStructureKey(key) ? (
          <IconButton
            className="sync-button"
            variant="ghost"
            color={synced ? 'indigo' : 'gray'}
            size="1"
            aria-pressed={synced}
            aria-label={`${synced ? '关闭' : '开启'} ${cnTitle} 深浅同步`}
            title={
              synced
                ? '深浅同步已开启（修改同时写入浅色与深色）'
                : '开启深浅同步修改'
            }
            onClick={() => onToggleSync(key)}
          >
            <Link2 size={14} />
          </IconButton>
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
                <IconButton
                  className={`group-sync-button${accentSynced ? ' is-synced' : ''}`}
                  size="1"
                  variant="soft"
                  color={accentSynced ? 'indigo' : 'gray'}
                  onClick={() => onToggleSync('accent')}
                  title={
                    accentSynced
                      ? '关闭按钮与导航栏图标的深浅同步'
                      : '开启按钮与导航栏图标的深浅同步'
                  }
                  aria-pressed={accentSynced}
                  aria-label={
                    accentSynced
                      ? '关闭按钮与导航栏图标的深浅同步'
                      : '开启按钮与导航栏图标的深浅同步'
                  }
                >
                  <Link2 size={13} />
                </IconButton>
              ) : group.id === 'category' ? (
                <IconButton
                  className={`group-sync-button${allCategorySynced ? ' is-synced' : ''}`}
                  size="1"
                  variant="soft"
                  color={allCategorySynced ? 'indigo' : 'gray'}
                  onClick={onToggleAllCategorySync}
                  title={
                    allCategorySynced
                      ? '取消 9 个分类色的深浅同步'
                      : '开启 9 个分类色的深浅全同步'
                  }
                  aria-pressed={allCategorySynced}
                  aria-label={
                    allCategorySynced
                      ? '取消 9 个分类色的深浅同步'
                      : '开启 9 个分类色的深浅全同步'
                  }
                >
                  <Link2 size={13} />
                </IconButton>
              ) : null}
              {group.notes ? (
                <span className="group-note">{group.notes}</span>
              ) : null}
            </header>
            <div className="token-list">
              {group.id === 'structure' ? (
                <>
                  <div className="structure-pair-block">
                    <div className="structure-pair-rows">
                      {group.keys.slice(0, 3).map((key) => renderRow(key, false))}
                    </div>
                    <div
                      className="structure-pair-rail"
                      role="group"
                      aria-label="结构层配对同步"
                    >
                      <button
                        type="button"
                        className={`structure-pair-link structure-pair-link--upper${upperPairActive ? ' is-active' : ''}`}
                        aria-pressed={upperPairActive}
                        aria-label={`${upperPairActive ? '关闭' : '开启'}页面底色与连接页底色的配对同步`}
                        title="同步页面底色与连接页底色"
                        onClick={() => onToggleStructurePair('groupedBackground')}
                      >
                        <Link2 size={12} />
                      </button>
                      <button
                        type="button"
                        className={`structure-pair-link structure-pair-link--lower${lowerPairActive ? ' is-active' : ''}`}
                        aria-pressed={lowerPairActive}
                        aria-label={`${lowerPairActive ? '关闭' : '开启'}连接页底色与卡片底色的配对同步`}
                        title="同步连接页底色与卡片底色"
                        onClick={() =>
                          onToggleStructurePair('secondaryGroupedBackground')
                        }
                      >
                        <Link2 size={12} />
                      </button>
                    </div>
                  </div>
                  {group.keys.slice(3).map((key) => renderRow(key, false))}
                </>
              ) : (
                group.keys.map((key) => renderRow(key, group.id === 'category'))
              )}
            </div>
          </section>
        ))}
        <div className="panel-bottom-space" />
      </div>
    </section>
  );
}
