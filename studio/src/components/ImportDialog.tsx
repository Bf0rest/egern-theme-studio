import { useState, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { ThemeState } from '../theme/model';
import {
  createPresetTheme,
  parseImportedTheme,
  serializeTheme,
} from '../theme/model';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { Alert, AlertDescription } from './ui/alert';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

interface ImportDialogProps {
  onImport: (theme: ThemeState) => void;
  trigger: (props: { onClick: () => void }) => ReactNode;
}

export function ImportDialog({ onImport, trigger }: ImportDialogProps) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setValue('');
      setError(null);
    }
  };

  const handleImport = () => {
    try {
      const theme = parseImportedTheme(value);
      onImport(theme);
      handleOpenChange(false);
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : '无法解析该主题 JSON';
      setError(message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger({ onClick: () => setOpen(true) })}
      <DialogContent className="max-w-[560px]" aria-label="粘贴导入主题 JSON">
        <DialogHeader>
          <DialogTitle>粘贴导入</DialogTitle>
          <DialogDescription>
            粘贴从 Egern 导出的完整主题 JSON。
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">可先填入一份完整模板再修改</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setValue(serializeTheme(createPresetTheme()));
              setError(null);
            }}
          >
            填入默认模板
          </Button>
        </div>

        <Textarea
          className="h-[212px] resize-y font-mono text-[13px] leading-relaxed"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError(null);
          }}
          rows={11}
          placeholder={'{\n  "name": "Untitled",\n  "colors": { ... }\n}'}
          aria-label="主题 JSON"
          spellCheck={false}
        />

        {error ? (
          <Alert variant="destructive">
            <AlertTriangle />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : (
          <p className="text-xs text-muted-foreground">
            导入后可在工作台实时预览并继续微调。
          </p>
        )}

        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="secondary" size="sm">
              取消
            </Button>
          </DialogClose>
          <Button
            type="button"
            size="sm"
            disabled={value.trim().length === 0}
            onClick={handleImport}
          >
            导入主题
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
