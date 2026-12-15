import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './ui/button';

/**
 * 临时验收工具：只用于在本地逐套查看 9 个大师原型。
 * 不进入「配色算法」列表，也不改变正式「一键配色」的随机池。
 */
export interface MasterPreviewMood {
  id: string;
  label: string;
}

export const MASTER_PREVIEW_MOODS: ReadonlyArray<MasterPreviewMood> = [
  { id: 'vanGoghStarryNight', label: '梵高《星月夜》' },
  { id: 'monetWaterLilies', label: '莫奈《睡莲》' },
  { id: 'hokusaiUkiyoe', label: '葛饰北斋《神奈川冲浪里》' },
  { id: 'vermeerPearl', label: '维米尔《戴珍珠耳环的少女》' },
  { id: 'morandiStillLife', label: '莫兰迪静物' },
  { id: 'mondrianDeStijl', label: '蒙德里安《红黄蓝的构成》' },
  { id: 'hopperNighthawks', label: '霍珀《夜鹰》' },
  { id: 'matisseCutouts', label: '马蒂斯剪纸' },
  { id: 'rothkoColorField', label: '罗斯科色域' },
];

interface MasterPreviewDockProps {
  index: number | null;
  onOpen: () => void;
  onStep: (delta: number) => void;
  onClose: () => void;
}

export function MasterPreviewDock({
  index,
  onOpen,
  onStep,
  onClose,
}: MasterPreviewDockProps) {
  if (index === null) {
    return (
      <div className="master-preview-dock">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpen}
          aria-label="打开大师风格预览"
        >
          大师预览
        </Button>
      </div>
    );
  }

  const safeIndex = ((index % MASTER_PREVIEW_MOODS.length) + MASTER_PREVIEW_MOODS.length) % MASTER_PREVIEW_MOODS.length;
  const current = MASTER_PREVIEW_MOODS[safeIndex];
  return (
    <div className="master-preview-dock is-open" role="group" aria-label="大师风格临时预览">
      <span className="master-preview-label">大师预览</span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => onStep(-1)}
        aria-label="上一套大师风格"
      >
        <ChevronLeft aria-hidden="true" />
        <span>上一套</span>
      </Button>
      <span className="master-preview-current" aria-live="polite">
        {safeIndex + 1}/{MASTER_PREVIEW_MOODS.length} {current.label}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => onStep(1)}
        aria-label="下一套大师风格"
      >
        <span>下一套</span>
        <ChevronRight aria-hidden="true" />
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={onClose}>
        退出并还原
      </Button>
    </div>
  );
}
