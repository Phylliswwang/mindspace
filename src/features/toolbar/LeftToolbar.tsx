import { BoxSelect, Hand, ImagePlus, MousePointer2, Spline, Type } from 'lucide-react';
import type { ToolId } from '../../shared/types';
import { useDocStore } from '../../store/documentStore';
import { useUiStore } from '../../store/uiStore';
import { MOD_KEY } from '../../lib/platform';
import { importImagesAt } from '../images/importImages';

interface ToolDef {
  id: ToolId;
  label: string;
  shortcut: string;
  icon: React.ReactNode;
}

const TOOLS: ToolDef[] = [
  { id: 'select', label: '选择', shortcut: 'V', icon: <MousePointer2 size={18} /> },
  { id: 'pan', label: '移动画布', shortcut: 'H', icon: <Hand size={18} /> },
  { id: 'text', label: '新建文本卡片', shortcut: 'T', icon: <Type size={18} /> },
  { id: 'image', label: '插入图片', shortcut: 'I', icon: <ImagePlus size={18} /> },
  { id: 'connect', label: '创建连接线', shortcut: 'C', icon: <Spline size={18} /> },
  { id: 'group', label: '创建分组', shortcut: 'G', icon: <BoxSelect size={18} /> },
];

export function LeftToolbar() {
  const tool = useUiStore((s) => s.tool);
  const setTool = useUiStore((s) => s.setTool);
  const notify = useUiStore((s) => s.notify);
  const groupSelection = useDocStore((s) => s.groupSelection);

  const handleTool = (id: ToolId) => {
    if (id === 'image') {
      void importImagesAt(null);
      return;
    }
    if (id === 'group') {
      const groupId = groupSelection();
      if (groupId) {
        notify('success', '已创建分组，拖动分组可整体移动成员');
        setTool('select');
      } else {
        notify('info', `请先选择要编组的节点（框选或按住 ${MOD_KEY} 多选）`);
      }
      return;
    }
    setTool(id);
  };

  return (
    <div className="left-toolbar" role="toolbar" aria-label="画布工具">
      {TOOLS.map((item, index) => (
        <div key={item.id} className="left-toolbar-item">
          {index === 2 || index === 5 ? <span className="left-toolbar-sep" /> : null}
          <button
            type="button"
            className={`left-tool-btn${tool === item.id && item.id !== 'image' && item.id !== 'group' ? ' is-active' : ''}`}
            onClick={() => handleTool(item.id)}
            title={`${item.label} (${item.shortcut})`}
            aria-label={item.label}
            aria-pressed={tool === item.id}
            data-tool={item.id}
          >
            {item.icon}
            <span className="left-tool-shortcut">{item.shortcut}</span>
          </button>
        </div>
      ))}
    </div>
  );
}
