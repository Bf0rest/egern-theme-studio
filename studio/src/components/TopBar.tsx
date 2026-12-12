import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Github,
  Moon,
  RotateCcw,
  Sun,
} from 'lucide-react';
import type { Mode, ThemeState } from '../theme/model';
import { ImportDialog } from './ImportDialog';
import { Button } from './ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from './ui/tooltip';

const REPO_URL = 'https://github.com/Bf0rest/egern-theme-studio';

export type ResetScope = 'current' | 'all';

interface TopBarProps {
  mode: Mode;
  onReset: (scope: ResetScope) => void;
  onImport: (theme: ThemeState) => void;
  onCopy: () => void;
  justCopied: boolean;
  mobileModeMenu?: ReactNode;
}

const actionButtonClass =
  'h-[34px] w-full min-w-0 px-2 text-xs active:scale-[0.96] max-[1023.98px]:h-10 max-[1023.98px]:border-0 max-[1023.98px]:bg-transparent max-[1023.98px]:shadow-none max-[1023.98px]:hover:bg-transparent max-[1023.98px]:active:bg-transparent max-[1023.98px]:active:opacity-55 max-[720px]:gap-1 max-[720px]:px-1.5';

const neutralActionClass =
  'max-[1023.98px]:text-foreground/85 max-[1023.98px]:hover:text-foreground max-[1023.98px]:active:text-foreground/85 min-[1024px]:border-border min-[1024px]:bg-foreground/[0.05] min-[1024px]:text-foreground min-[1024px]:hover:bg-foreground/[0.09] min-[1024px]:active:bg-foreground/[0.14]';

const copyActionClass =
  'max-[1023.98px]:text-foreground/85 max-[1023.98px]:hover:text-foreground max-[1023.98px]:active:text-foreground/85 min-[1024px]:border-indigo-500/35 min-[1024px]:bg-indigo-500/12 min-[1024px]:text-indigo-700 min-[1024px]:hover:bg-indigo-500/20 min-[1024px]:active:bg-indigo-500/28 dark:min-[1024px]:border-indigo-400/35 dark:min-[1024px]:bg-indigo-500/18 dark:min-[1024px]:text-indigo-100 dark:min-[1024px]:hover:bg-indigo-500/28 dark:min-[1024px]:active:bg-indigo-500/38';

const confirmedActionClass =
  'max-[1023.98px]:text-emerald-600 dark:max-[1023.98px]:text-emerald-400 max-[1023.98px]:hover:text-emerald-500 dark:max-[1023.98px]:hover:text-emerald-300 min-[1024px]:border-emerald-500/40 min-[1024px]:bg-emerald-500/14 min-[1024px]:text-emerald-700 min-[1024px]:hover:bg-emerald-500/22 min-[1024px]:active:bg-emerald-500/28 dark:min-[1024px]:border-emerald-400/40 dark:min-[1024px]:bg-emerald-500/18 dark:min-[1024px]:text-emerald-100 dark:min-[1024px]:hover:bg-emerald-500/24 dark:min-[1024px]:active:bg-emerald-500/30';

export function TopBar({
  mode,
  onReset,
  onImport,
  onCopy,
  justCopied,
  mobileModeMenu,
}: TopBarProps) {
  const [justReset, setJustReset] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    };
  }, []);

  const handleResetClick = (scope: ResetScope) => {
    onReset(scope);
    setJustReset(true);
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    resetTimerRef.current = window.setTimeout(() => {
      setJustReset(false);
      resetTimerRef.current = null;
    }, 1000);
  };

  return (
    <header className="topbar">
      <div className="topbar-left">
        {mobileModeMenu}
        <span className="app-name">Egern Theme Studio</span>
      </div>

      <div className="topbar-mobile-shell">
        <div className="topbar-center">
          <div
            className="grid w-[336px] max-w-full grid-cols-3 gap-1.5 max-[720px]:w-full max-[720px]:gap-1"
            role="group"
            aria-label="主题操作"
          >
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className={`group ${actionButtonClass} ${justReset ? confirmedActionClass : neutralActionClass} gap-1.5 active:scale-100 min-[1024px]:data-[state=open]:border-foreground/20 min-[1024px]:data-[state=open]:bg-foreground/[0.12]`}
                  aria-label="还原默认主题"
                >
                  {justReset ? (
                    <Check aria-hidden="true" />
                  ) : (
                    <RotateCcw aria-hidden="true" />
                  )}
                  <span>{justReset ? '已还原' : '还原'}</span>
                  {!justReset ? (
                    <ChevronDown
                      className="-mr-0.5 size-3.5 text-muted-foreground transition-transform duration-150 group-data-[state=open]:rotate-180 max-[720px]:hidden"
                      aria-hidden="true"
                    />
                  ) : null}
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent
                side="bottom"
                align="start"
                sideOffset={6}
                className="min-w-[172px]"
                onCloseAutoFocus={(event) => event.preventDefault()}
              >
                <DropdownMenuItem
                  onSelect={() => handleResetClick('current')}
                >
                  {mode === 'dark' ? (
                    <Moon
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                  ) : (
                    <Sun
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                  )}
                  <span className="flex-1">当前配色</span>
                  <span className="text-xs text-muted-foreground">
                    {mode === 'dark' ? '深色' : '浅色'}
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => handleResetClick('all')}>
                  <RotateCcw
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="flex-1">全部配色</span>
                  <span className="text-xs text-muted-foreground">
                    深浅双模
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <ImportDialog
              onImport={onImport}
              trigger={({ onClick }) => (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className={`${actionButtonClass} ${neutralActionClass}`}
                      onClick={onClick}
                      aria-label="粘贴导入主题 JSON"
                    >
                      <ClipboardPaste aria-hidden="true" />
                      <span className="max-[720px]:hidden">粘贴导入</span>
                      <span className="hidden max-[720px]:inline">导入</span>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>粘贴导入 Egern 主题 JSON</TooltipContent>
                </Tooltip>
              )}
            />

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className={`${actionButtonClass} ${justCopied ? confirmedActionClass : copyActionClass}`}
                  onClick={onCopy}
                  aria-label="导出主题 JSON"
                >
                  {justCopied ? (
                    <Check aria-hidden="true" />
                  ) : (
                    <Copy aria-hidden="true" />
                  )}
                  <span className="max-[720px]:hidden">
                    {justCopied ? '已复制' : '复制 JSON'}
                  </span>
                  <span className="hidden max-[720px]:inline">
                    {justCopied ? '已导出' : '导出'}
                  </span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>一键复制主题 JSON</TooltipContent>
            </Tooltip>
          </div>
        </div>

        <div className="topbar-right">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                asChild
                variant="outline"
                className="h-[34px] gap-1.5 border-border bg-foreground/[0.04] px-3 text-xs text-foreground/85 hover:bg-foreground/[0.09] active:scale-[0.96] active:bg-foreground/[0.14] max-[1023.98px]:h-10 max-[1023.98px]:border-0 max-[1023.98px]:bg-transparent max-[1023.98px]:text-foreground/85 max-[1023.98px]:shadow-none max-[1023.98px]:hover:bg-transparent max-[1023.98px]:hover:text-foreground max-[1023.98px]:active:bg-transparent max-[1023.98px]:active:opacity-55 max-[720px]:size-10 max-[720px]:gap-0 max-[720px]:px-0"
              >
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="查看 GitHub 仓库"
                >
                  <Github className="size-4 shrink-0" aria-hidden="true" />
                  <span className="topbar-repo-label max-[720px]:hidden">
                    GitHub
                  </span>
                </a>
              </Button>
            </TooltipTrigger>
            <TooltipContent>查看 GitHub 仓库</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </header>
  );
}
