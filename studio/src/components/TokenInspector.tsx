import {
  Badge,
  Flex,
  Heading,
  IconButton,
  ScrollArea,
  SegmentedControl,
  Separator,
  Switch,
  Text,
  Tooltip,
} from '@radix-ui/themes';
import { Link2 } from 'lucide-react';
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

type TabBarMode = 'system' | 'custom';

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
}: TokenInspectorProps) {
  const accentSynced = syncs.accent;
  const allCategorySynced = CATEGORY_KEYS.every((key) => syncs[key]);
  const fallback = colors.secondaryGroupedBackground[mode] ?? '#000000';
  const tabBarIsNull = colors.tabBarBackground[mode] === null;
  const tabBarMode: TabBarMode = tabBarIsNull ? 'system' : 'custom';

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
        <span className="token-title" title={key}>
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
          <Tooltip
            content={
              synced
                ? '深浅同步已开启（修改同时写入浅色与深色）'
                : '开启深浅同步修改'
            }
          >
            <IconButton
              size="1"
              variant={synced ? 'soft' : 'ghost'}
              color={synced ? 'indigo' : 'gray'}
              className="sync-icon-btn"
              aria-pressed={synced}
              aria-label={`${synced ? '关闭' : '开启'} ${cnTitle} 深浅同步`}
              onClick={() => onToggleSync(key)}
            >
              <Link2 size={13} aria-hidden="true" />
            </IconButton>
          </Tooltip>
        ) : null}
      </div>
    );
  };

  return (
    <section className="side-panel inspector-panel" aria-label="颜色配置面板">
      <header className={`panel-head${compact ? ' panel-head--compact' : ''}`}>
        <div className="panel-head-left">
          {!compact ? (
            <Heading size="3" as="h2" className="panel-title">
              颜色
            </Heading>
          ) : null}
          <Badge
            variant="soft"
            color="gray"
            radius="full"
            size="1"
            className="mode-chip"
          >
            {MODE_LABEL[mode]}
          </Badge>
        </div>
      </header>

      <ScrollArea
        className="inspector-scroll"
        type="hover"
        scrollbars="vertical"
      >
        <div className="inspector-scroll-body">
          {GROUPS.map((group) => (
            <section
              className="token-group"
              key={group.id}
              aria-label={group.label}
            >
              <header className="token-group-head">
                <span className="group-name">{group.label}</span>
                {group.id === 'control' ? (
                  <Flex
                    className="group-sync-toggle"
                    align="center"
                    gap="2"
                    title={
                      accentSynced
                        ? '关闭按钮与导航栏图标的深浅同步'
                        : '开启按钮与导航栏图标的深浅同步'
                    }
                  >
                    <Text as="span" size="1">
                      深浅同步
                    </Text>
                    <Switch
                      size="1"
                      checked={accentSynced}
                      aria-label="按钮与导航栏图标深浅同步"
                      onCheckedChange={() => onToggleSync('accent')}
                    />
                  </Flex>
                ) : group.id === 'category' ? (
                  <Flex
                    className="group-sync-toggle"
                    align="center"
                    gap="2"
                    title={
                      allCategorySynced
                        ? '取消 9 个分类色的深浅同步'
                        : '开启 9 个分类色的深浅全同步'
                    }
                  >
                    <Text as="span" size="1">
                      深浅同步
                    </Text>
                    <Switch
                      size="1"
                      checked={allCategorySynced}
                      aria-label="9 个分类色深浅同步"
                      onCheckedChange={() => onToggleAllCategorySync()}
                    />
                  </Flex>
                ) : null}
              </header>
              <div className="token-list">
                {group.id === 'structure' ? (
                  <>
                    {STRUCTURE_PRIMARY_KEYS.map((key) =>
                      renderRow(key, false, true),
                    )}

                    <Separator size="4" className="structure-divider" />

                    <div className="structure-mode-block">
                      {renderRow('background', false, true)}
                      <SegmentedControl.Root
                        className="token-mode-bar"
                        size="1"
                        value={backgroundMode}
                        onValueChange={(value) => {
                          if (
                            BACKGROUND_MODE_OPTIONS.some(
                              (option) => option.value === value,
                            )
                          ) {
                            onChangeBackgroundMode(value as BackgroundMode);
                          }
                        }}
                        aria-label="连接页底色模式"
                      >
                        {BACKGROUND_MODE_OPTIONS.map((option) => (
                          <SegmentedControl.Item
                            key={option.value}
                            value={option.value}
                          >
                            {option.label}
                          </SegmentedControl.Item>
                        ))}
                      </SegmentedControl.Root>
                    </div>

                    <Separator size="4" className="structure-divider" />

                    <div className="structure-mode-block">
                      {renderRow('tabBarBackground', false, true)}
                      <SegmentedControl.Root
                        className="token-mode-bar"
                        size="1"
                        value={tabBarMode}
                        onValueChange={(value) => {
                          if (value === 'system' && !tabBarIsNull) {
                            onUpdateColor('tabBarBackground', null);
                          } else if (value === 'custom' && tabBarIsNull) {
                            onUpdateColor('tabBarBackground', fallback);
                          }
                        }}
                        aria-label="底部导航栏模式"
                      >
                        <SegmentedControl.Item value="system">
                          跟随系统
                        </SegmentedControl.Item>
                        <SegmentedControl.Item value="custom">
                          自定义
                        </SegmentedControl.Item>
                      </SegmentedControl.Root>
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
      </ScrollArea>
    </section>
  );
}
