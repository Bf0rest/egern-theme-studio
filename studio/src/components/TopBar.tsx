import {
  Button,
  Flex,
  Link,
  Tooltip,
} from '@radix-ui/themes';
import { Copy, RotateCcw } from 'lucide-react';
import type { ThemeState } from '../theme/model';
import { ImportDialog } from './ImportDialog';

const REPO_URL = 'https://github.com/Bf0rest/egern-theme-studio';

interface TopBarProps {
  onReset: () => void;
  onImport: (theme: ThemeState) => void;
  onCopy: () => void;
}

export function TopBar({ onReset, onImport, onCopy }: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <span className="app-name">Egern Theme Studio</span>
      </div>

      <div className="topbar-center">
        <Flex
          className="topbar-action-bar"
          align="center"
          gap="2"
          role="group"
          aria-label="主题操作"
        >
          <Tooltip content="还原默认主题">
            <Button
              variant="soft"
              color="gray"
              size="2"
              onClick={onReset}
              aria-label="还原默认主题"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>还原</span>
            </Button>
          </Tooltip>

          <ImportDialog onImport={onImport} />

          <Tooltip content="一键复制主题 JSON">
            <Button
              variant="solid"
              size="2"
              onClick={onCopy}
              aria-label="一键复制主题 JSON"
            >
              <Copy size={14} aria-hidden="true" />
              <span>复制 JSON</span>
            </Button>
          </Tooltip>
        </Flex>
      </div>

      <div className="topbar-right">
        <Tooltip content="查看 GitHub 仓库">
          <Button asChild variant="soft" color="gray" size="2">
            <Link
              className="topbar-repo"
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              title="查看 GitHub 仓库"
              aria-label="查看 GitHub 仓库"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M12 .5C5.649.5.5 5.649.5 12c0 5.084 3.292 9.397 7.865 10.919.575.106.785-.25.785-.555 0-.274-.01-1-.015-1.963-3.199.695-3.874-1.542-3.874-1.542-.523-1.329-1.277-1.682-1.277-1.682-1.044-.714.079-.7.079-.7 1.154.081 1.762 1.185 1.762 1.185 1.026 1.758 2.692 1.25 3.348.956.104-.743.402-1.25.731-1.538-2.553-.29-5.238-1.277-5.238-5.683 0-1.255.448-2.281 1.184-3.085-.119-.29-.513-1.459.112-3.042 0 0 .966-.309 3.163 1.178a11.01 11.01 0 0 1 2.88-.387c.977.005 1.961.132 2.88.387 2.195-1.487 3.159-1.178 3.159-1.178.627 1.583.233 2.752.114 3.042.737.804 1.182 1.83 1.182 3.085 0 4.417-2.689 5.39-5.25 5.675.413.356.781 1.058.781 2.132 0 1.54-.014 2.782-.014 3.16 0 .308.207.667.791.554C20.212 21.393 23.5 17.082 23.5 12 23.5 5.649 18.351.5 12 .5Z" />
              </svg>
              <span className="topbar-repo-label">GitHub</span>
            </Link>
          </Button>
        </Tooltip>
      </div>
    </header>
  );
}
