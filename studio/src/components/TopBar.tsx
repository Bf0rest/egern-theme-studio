import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, ClipboardPaste, Copy, Github, RotateCcw } from 'lucide-react';
import type { ThemeState } from '../theme/model';
import { ImportDialog } from './ImportDialog';
import { Button } from './ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from './ui/tooltip';

const REPO_URL = 'https://github.com/Bf0rest/egern-theme-studio';

interface TopBarProps {
  onReset: () => void;
  onImport: (theme: ThemeState) => void;
  onCopy: () => void;
  justCopied: boolean;
  mobileModeMenu?: ReactNode;
}

const actionButtonClass =
  'h-[34px] w-full min-w-0 px-2 text-xs active:scale-[0.96] max-[1023.98px]:h-10 max-[1023.98px]:border-0 max-[1023.98px]:bg-transparent max-[1023.98px]:shadow-none max-[1023.98px]:hover:bg-transparent max-[1023.98px]:active:bg-transparent max-[1023.98px]:active:opacity-55 max-[720px]:gap-1 max-[720px]:px-1.5';

const neutralActionClass =
  'border-white/12 bg-white/[0.06] text-zinc-100 hover:bg-white/[0.11] active:bg-white/[0.18] max-[1023.98px]:text-zinc-200 max-[1023.98px]:hover:text-zinc-100 max-[1023.98px]:active:text-zinc-200';

const copyActionClass =
  'border-indigo-400/35 bg-indigo-500/18 text-indigo-100 hover:bg-indigo-500/28 active:bg-indigo-500/38 max-[1023.98px]:text-zinc-200 max-[1023.98px]:hover:text-zinc-100 max-[1023.98px]:active:text-zinc-200';

const confirmedActionClass =
  'border-emerald-400/40 bg-emerald-500/18 text-emerald-100 hover:bg-emerald-500/24 active:bg-emerald-500/30 max-[1023.98px]:text-emerald-400 max-[1023.98px]:hover:text-emerald-300 max-[1023.98px]:active:text-emerald-300';

export function TopBar({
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

  const handleResetClick = () => {
    onReset();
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
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className={`${actionButtonClass} ${justReset ? confirmedActionClass : neutralActionClass}`}
                  onClick={handleResetClick}
                  aria-label="还原默认主题"
                >
                  {justReset ? (
                    <Check aria-hidden="true" />
                  ) : (
                    <RotateCcw aria-hidden="true" />
                  )}
                  <span>{justReset ? '已还原' : '还原'}</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>还原默认主题</TooltipContent>
            </Tooltip>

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
                className="h-[34px] gap-1.5 border-white/12 bg-white/[0.05] px-3 text-xs text-zinc-200 hover:bg-white/[0.11] active:scale-[0.96] active:bg-white/[0.16] max-[1023.98px]:h-10 max-[1023.98px]:border-0 max-[1023.98px]:bg-transparent max-[1023.98px]:text-zinc-200 max-[1023.98px]:shadow-none max-[1023.98px]:hover:bg-transparent max-[1023.98px]:hover:text-zinc-100 max-[1023.98px]:active:bg-transparent max-[1023.98px]:active:opacity-55 max-[720px]:size-10 max-[720px]:gap-0 max-[720px]:px-0"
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
