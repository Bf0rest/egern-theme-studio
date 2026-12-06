import { useState } from 'react';
import {
  Button,
  Callout,
  Dialog,
  Flex,
  Text,
  TextArea,
} from '@radix-ui/themes';
import { ClipboardPaste, TriangleAlert } from 'lucide-react';
import type { ThemeState } from '../theme/model';
import {
  createPresetTheme,
  parseImportedTheme,
  serializeTheme,
} from '../theme/model';

interface ImportDialogProps {
  onImport: (theme: ThemeState) => void;
}

export function ImportDialog({ onImport }: ImportDialogProps) {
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
        <Button
          variant="soft"
          color="gray"
          size="2"
          title="粘贴导入 Egern 主题 JSON"
          aria-label="粘贴导入主题 JSON"
        >
          <ClipboardPaste size={14} aria-hidden="true" />
          <span>粘贴导入</span>
        </Button>
      </Dialog.Trigger>
      <Dialog.Content style={{ maxWidth: 560 }}>
        <Dialog.Title className="dialog-title">粘贴导入</Dialog.Title>
        <Dialog.Description size="2" className="dialog-description">
          粘贴从 Egern 导出的完整主题 JSON。
        </Dialog.Description>
        <Flex align="center" justify="between" gap="2" className="import-toolbar">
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
        </Flex>
        <TextArea
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError(null);
          }}
          rows={11}
          variant="surface"
          size="2"
          placeholder={'{\n  "name": "Untitled",\n  "colors": { ... }\n}'}
          aria-label="主题 JSON"
          spellCheck={false}
        />
        {error ? (
          <Callout.Root color="red" size="1" role="alert" className="import-error">
            <Callout.Icon>
              <TriangleAlert size={16} aria-hidden="true" />
            </Callout.Icon>
            <Callout.Text>{error}</Callout.Text>
          </Callout.Root>
        ) : (
          <Text size="2" className="dialog-hint">
            导入后可在工作台实时预览并继续微调。
          </Text>
        )}
        <Flex justify="end" gap="2" className="dialog-actions">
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
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  );
}
