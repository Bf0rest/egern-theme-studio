import { Button, IconButton, Switch } from '@radix-ui/themes';
import { Link2, X } from 'lucide-react';
import type {
  Mode,
  ThemeColors,
  ThemeSyncs,
  TokenKey,
} from '../theme/model';
import {
  ALL_KEYS,
  CATEGORY_KEYS,
  CONTROL_KEYS,
  STRUCTURE_KEYS,
} from '../theme/model';
import { ColorPickerPopover } from './ColorPickerPopover';

interface TokenInspectorProps {
  colors: ThemeColors;
  mode: Mode;
  syncs: ThemeSyncs;
  compact?: boolean;
  onHoverToken: (key: TokenKey | null) => void;
  onFocusToken?: (key: TokenKey, highlight?: boolean) => void;
  onBlurToken?: (key: TokenKey) => void;
  onPreviewColor?: (key: TokenKey, value: string | null) => void;
  onUpdateColor: (key: TokenKey, value: string | null) => void;
  onToggleSync: (key: TokenKey) => void;
  onSetAllSyncs: (synced: boolean) => void;
  onClose?: () => void;
}

type GroupId = 'structure' | 'control' | 'category';

interface TokenGroup {
  id: GroupId;
  label: string;
  count: number;
  notes: string;
  keys: readonly TokenKey[];
}

const GROUPS: readonly TokenGroup[] = [
  {
    id: 'structure',
    label: '结构层',
    count: 5,
    notes: '页面 / 卡片 / 内层 / 底栏',
    keys: STRUCTURE_KEYS,
  },
  {
    id: 'control',
    label: '控件层',
    count: 1,
    notes: '主按钮 / 选中态',
    keys: CONTROL_KEYS,
  },
  {
    id: 'category',
    label: '分类层',
    count: 9,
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
  background: 'background',
  secondaryGroupedBackground: '卡片底色',
  tertiaryGroupedBackground: '轨道与策略组内格',
  tabBarBackground: '底部导航栏',
  accent: '主按钮与选中态',
  blue: '蓝色',
  green: '绿色',
  orange: '橙色',
  purple: '紫色',
  red: '红色',
  cyan: '青色',
  indigo: '规则环与选中节点',
  teal: '青绿',
  yellow: '黄色',
};

export function TokenInspector({
  colors,
  mode,
  syncs,
  compact = false,
  onHoverToken,
  onFocusToken,
  onBlurToken,
  onPreviewColor,
  onUpdateColor,
  onToggleSync,
  onSetAllSyncs,
  onClose,
}: TokenInspectorProps) {
  const allSynced = ALL_KEYS.every((key) => syncs[key]);
  const fallback = colors.secondaryGroupedBackground[mode] ?? '#000000';

  const enterRow = (key: TokenKey) => {
    onHoverToken(key);
  };

  const renderRow = (key: TokenKey) => {
    const value = colors[key][mode];
    const isNull = key === 'tabBarBackground' && value === null;
    const synced = syncs[key];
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
          title={
            key === 'background'
              ? 'background · 作用区域未知（主页面底色请调「页面底色」）'
              : cnTitle
          }
        >
          {key === 'background' ? (
            <>
              <span className="token-key-text">background</span>
              <span className="token-inline-note">作用区域未知</span>
            </>
          ) : (
            cnTitle
          )}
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
          <Button
            size="1"
            variant={allSynced ? 'soft' : 'ghost'}
            color={allSynced ? 'indigo' : 'gray'}
            onClick={() => onSetAllSyncs(!allSynced)}
            title={allSynced ? '取消全部深浅同步' : '开启全部 15 项深浅同步'}
            aria-pressed={allSynced}
            aria-label={allSynced ? '取消全部深浅同步' : '开启全部 15 项深浅同步'}
          >
            <Link2 size={13} />
            <span>{allSynced ? '已全同步' : '全同步'}</span>
          </Button>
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
              <span className="group-name">
                {group.label}
                <span className="group-count">{group.count}</span>
              </span>
              <span className="group-note">{group.notes}</span>
            </header>
            <div className="token-list">
              {group.keys.map((key) => renderRow(key))}
            </div>
          </section>
        ))}
        <div className="panel-bottom-space" />
      </div>
    </section>
  );
}
