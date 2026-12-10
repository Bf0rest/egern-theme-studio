import { useEffect, useRef, useState } from 'react';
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
}

const actionButtonClass =
  'h-[34px] w-full min-w-0 px-2 text-xs active:scale-[0.96] max-[720px]:gap-1 max-[720px]:rounded-full max-[720px]:px-2';

const neutralActionClass =
  'border-white/12 bg-white/[0.06] text-zinc-100 hover:bg-white/[0.11] active:bg-white/[0.18]';

const copyActionClass =
  'border-indigo-400/35 bg-indigo-500/18 text-indigo-100 hover:bg-indigo-500/28 active:bg-indigo-500/38';

const confirmedActionClass =
  'border-emerald-400/40 bg-emerald-500/18 text-emerald-100 hover:bg-emerald-500/24 active:bg-emerald-500/30';

export function TopBar({ onReset, onImport, onCopy }: TopBarProps) {
  const [justReset, setJustReset] = useState(false);
  const [justCopied, setJustCopied] = useState(false);
  const resetTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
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

  const handleCopyClick = () => {
    onCopy();
    setJustCopied(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setJustCopied(false);
      copyTimerRef.current = null;
    }, 1000);
  };

  return (
    <header className="topbar">
      <div className="topbar-left">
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
                      <span>粘贴导入</span>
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
                  onClick={handleCopyClick}
                  aria-label="一键复制主题 JSON"
                >
                  {justCopied ? (
                    <Check aria-hidden="true" />
                  ) : (
                    <Copy aria-hidden="true" />
                  )}
                  <span>{justCopied ? '已复制' : '复制 JSON'}</span>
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
                className="h-[34px] gap-1.5 border-white/12 bg-white/[0.05] px-3 text-xs text-zinc-200 hover:bg-white/[0.11] active:scale-[0.96] active:bg-white/[0.16] max-[720px]:size-[34px] max-[720px]:gap-0 max-[720px]:rounded-full max-[720px]:px-0"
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
