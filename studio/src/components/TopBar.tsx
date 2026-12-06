import { ClipboardPaste, Copy, Github, RotateCcw } from 'lucide-react';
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
  'h-[34px] w-full min-w-0 px-2 text-xs max-[720px]:gap-1 max-[720px]:rounded-full max-[720px]:px-2';

export function TopBar({ onReset, onImport, onCopy }: TopBarProps) {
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
                  variant="secondary"
                  className={`${actionButtonClass} max-[720px]:bg-transparent max-[720px]:hover:bg-white/[0.07]`}
                  onClick={onReset}
                  aria-label="还原默认主题"
                >
                  <RotateCcw aria-hidden="true" />
                  <span>还原</span>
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
                      className={`${actionButtonClass} max-[720px]:border-transparent max-[720px]:bg-transparent max-[720px]:hover:bg-white/[0.07]`}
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
                  className={actionButtonClass}
                  onClick={onCopy}
                  aria-label="一键复制主题 JSON"
                >
                  <Copy aria-hidden="true" />
                  <span>复制 JSON</span>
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
                className="h-[34px] gap-1.5 px-3 text-xs max-[720px]:size-[34px] max-[720px]:gap-0 max-[720px]:rounded-full max-[720px]:border-transparent max-[720px]:bg-transparent max-[720px]:px-0 max-[720px]:hover:bg-white/[0.07]"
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
