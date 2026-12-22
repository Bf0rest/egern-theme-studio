import { useEffect, useState } from 'react';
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
import { cn } from '../lib/utils';
import { ColorPickerPopover } from './ColorPickerPopover';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { ScrollArea } from './ui/scroll-area';
import { Separator } from './ui/separator';
import { Switch } from './ui/switch';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from './ui/tooltip';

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
  tabBarBackground: '标签栏',
  accent: '按钮与标签栏图标',
  blue: 'blue',
  green: 'green',
  orange: 'orange',
  purple: 'purple',
  red: 'red',
  cyan: 'cyan',
  indigo: 'indigo',
  teal: 'teal',
  yellow: 'yellow',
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

function supportsFineHover(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
  );
}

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
  const [tabBarHintOpen, setTabBarHintOpen] = useState(false);
  const accentSynced = syncs.accent;
  const allCategorySynced = CATEGORY_KEYS.every((key) => syncs[key]);
  const fallback = colors.secondaryGroupedBackground[mode] ?? '#000000';
  const tabBarIsNull = colors.tabBarBackground[mode] === null;

  useEffect(() => {
    return () => {
      onHoverToken(null);
    };
  }, [onHoverToken]);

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
        onMouseEnter={() => {
          if (!compact && supportsFineHover()) enterRow(key);
        }}
        onMouseLeave={() => {
          if (!compact) onHoverToken(null);
        }}
        onFocusCapture={(event) => {
          if (
            !compact &&
            event.target instanceof HTMLElement &&
            event.target.matches(':focus-visible')
          ) {
            enterRow(key);
          }
        }}
        onBlurCapture={() => {
          if (!compact) onHoverToken(null);
        }}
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
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant={synced ? 'secondary' : 'ghost'}
                size="icon"
                className={cn(
                  'size-6 shrink-0 border',
                  synced
                    ? 'border-primary/50 bg-primary/12 text-primary hover:bg-primary/20'
                    : 'border-border text-muted-foreground',
                )}
                aria-pressed={synced}
                aria-label={`${synced ? '关闭' : '开启'} ${cnTitle} 深浅同步`}
                onClick={() => onToggleSync(key)}
              >
                <Link2 className="size-3.5" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {synced
                ? '深浅同步已开启（修改同时写入浅色与深色）'
                : '开启深浅同步修改'}
            </TooltipContent>
          </Tooltip>
        ) : null}
      </div>
    );
  };

  return (
    <section className="side-panel inspector-panel" aria-label="调色器面板">
      {!compact ? (
        <header className="panel-head">
          <div className="panel-head-left">
            <h2 className="panel-title">调色器</h2>
            <Badge variant="secondary">{MODE_LABEL[mode]}</Badge>
          </div>
        </header>
      ) : null}

      <ScrollArea className="min-h-0 flex-1" type="hover">
        <div className="inspector-scroll-content pb-4">
          {GROUPS.map((group, index) => (
            <section
              className="token-group"
              key={group.id}
              aria-label={group.label}
            >
              {index > 0 ? <Separator className="mb-1" /> : null}
              <header className="token-group-head">
                <span className="group-name">{group.label}</span>
                {group.id === 'control' ? (
                  <div
                    className="group-sync-toggle"
                    title={
                      accentSynced
                        ? '关闭按钮与标签栏图标的深浅同步'
                        : '开启按钮与标签栏图标的深浅同步'
                    }
                  >
                    <span>深浅同步</span>
                    <Switch
                      checked={accentSynced}
                      aria-label="按钮与标签栏图标深浅同步"
                      onCheckedChange={() => onToggleSync('accent')}
                    />
                  </div>
                ) : group.id === 'category' ? (
                  <div
                    className="group-sync-toggle"
                    title={
                      allCategorySynced
                        ? '取消 9 个分类色的深浅同步'
                        : '开启 9 个分类色的深浅全同步'
                    }
                  >
                    <span>深浅同步</span>
                    <Switch
                      checked={allCategorySynced}
                      aria-label="9 个分类色深浅同步"
                      onCheckedChange={() => onToggleAllCategorySync()}
                    />
                  </div>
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
                      <Tabs
                        value={backgroundMode}
                        onValueChange={(value) =>
                          onChangeBackgroundMode(value as BackgroundMode)
                        }
                        className="token-mode-bar gap-0"
                      >
                        <TabsList className="grid h-full w-full grid-cols-4 rounded-md bg-muted">
                          {BACKGROUND_MODE_OPTIONS.map((option) => (
                            <TabsTrigger
                              key={option.value}
                              value={option.value}
                              className="px-1 text-[11px]"
                            >
                              {option.label}
                            </TabsTrigger>
                          ))}
                        </TabsList>
                      </Tabs>
                    </div>

                    <div className="structure-divider" aria-hidden="true" />

                    <div className="structure-mode-block">
                      {renderRow('tabBarBackground', false, true)}
                      <Tabs
                        value={tabBarIsNull ? 'system' : 'custom'}
                        onValueChange={(value) => {
                          if (value === 'system' && !tabBarIsNull) {
                            onUpdateColor('tabBarBackground', null);
                          } else if (value === 'custom' && tabBarIsNull) {
                            onUpdateColor('tabBarBackground', fallback);
                            setTabBarHintOpen(true);
                          }
                        }}
                        className="token-mode-bar gap-0"
                      >
                        <TabsList className="grid h-full w-full grid-cols-2 rounded-md bg-muted">
                          <TabsTrigger
                            value="system"
                            className="text-[11px]"
                          >
                            跟随系统
                          </TabsTrigger>
                          <TabsTrigger
                            value="custom"
                            className="text-[11px]"
                          >
                            自定义
                          </TabsTrigger>
                        </TabsList>
                      </Tabs>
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
        </div>
      </ScrollArea>

      <AlertDialog open={tabBarHintOpen} onOpenChange={setTabBarHintOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>此项仅在旧版 iOS 上有效</AlertDialogTitle>
            <AlertDialogDescription>
              iOS 26 起标签栏采用系统液态玻璃样式，自定义颜色会被忽略，因此不会发生变化。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setTabBarHintOpen(false)}>
              知道了
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
