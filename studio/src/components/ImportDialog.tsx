import { useState } from 'react';
import {
  Button,
  Dialog,
  Text,
  TextArea,
} from '@radix-ui/themes';
import { ClipboardPaste } from 'lucide-react';
import type { ThemeState } from '../theme/model';
import {
  createPresetTheme,
  parseImportedTheme,
  serializeTheme,
} from '../theme/model';

interface ImportDialogProps {
  onImport: (theme: ThemeState) => void;
  triggerClassName?: string;
}

export function ImportDialog({
  onImport,
  triggerClassName,
}: ImportDialogProps) {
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
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger>
        <button
          type="button"
          className={triggerClassName ?? 'grid-bar-btn'}
          title="粘贴导入 Egern 主题 JSON"
          aria-label="粘贴导入主题 JSON"
        >
          <ClipboardPaste size={14} aria-hidden="true" />
          <span>粘贴导入</span>
        </button>
      </Dialog.Trigger>
      <Dialog.Content
        className="paste-dialog"
        style={{ maxWidth: 560 }}
        aria-label="粘贴导入主题 JSON"
      >
        <Dialog.Title className="dialog-title">粘贴导入</Dialog.Title>
        <Dialog.Description size="2" className="dialog-description">
          粘贴从 Egern 导出的完整主题 JSON。
        </Dialog.Description>
        <div className="import-toolbar">
          <Text size="2" className="dialog-hint">
            可先填入一份完整模板再修改
          </Text>
          <Button
            size="2"
            variant="ghost"
            color="gray"
            onClick={() => {
              setValue(serializeTheme(createPresetTheme()));
              setError(null);
            }}
          >
            填入默认模板
          </Button>
        </div>
        <TextArea
          className="import-textarea"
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
          <div className="form-error" role="alert">
            <Text size="2">{error}</Text>
          </div>
        ) : (
          <Text size="2" className="dialog-hint">
            导入后可在工作台实时预览并继续微调。
          </Text>
        )}
        <div className="dialog-actions">
          <Dialog.Close>
            <Button size="2" variant="soft" color="gray">
              取消
            </Button>
          </Dialog.Close>
          <Button
            size="2"
            variant="solid"
            disabled={value.trim().length === 0}
            onClick={handleImport}
          >
            导入主题
          </Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}
