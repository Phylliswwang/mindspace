import { useShallow } from 'zustand/react/shallow';
import {
  Image as ImageIcon,
  Layers,
  Settings2,
  Spline,
  Type as TypeIcon,
  Box,
  MousePointer2,
} from 'lucide-react';
import { useDocStore } from '../../store/documentStore';
import { CanvasInspector } from './CanvasInspector';
import { TextInspector } from './TextInspector';
import { ImageInspector } from './ImageInspector';
import { EdgeInspector } from './EdgeInspector';
import { MultiInspector } from './MultiInspector';
import { GroupInspector } from './GroupInspector';

export function Inspector() {
  const selectedNodes = useDocStore(useShallow((s) => s.nodes.filter((n) => n.selected)));
  const selectedEdges = useDocStore(useShallow((s) => s.edges.filter((e) => e.selected)));
  const allNodes = useDocStore((s) => s.nodes);

  let headerIcon = <Settings2 size={16} />;
  let headerTitle = '画布设置';
  let headerSub = '未选中对象';
  let body = <CanvasInspector />;

  if (selectedNodes.length === 1 && selectedEdges.length === 0) {
    const node = selectedNodes[0];
    if (node.type === 'text') {
      headerIcon = <TypeIcon size={16} />;
      headerTitle = '文本卡片';
      headerSub = node.data.title.trim() || '卡片设置';
      body = <TextInspector node={node} />;
    } else if (node.type === 'image') {
      headerIcon = <ImageIcon size={16} />;
      headerTitle = '图片';
      headerSub = node.data.name || '图片设置';
      body = <ImageInspector node={node} />;
    } else {
      headerIcon = <Box size={16} />;
      headerTitle = '分组';
      headerSub = node.data.label || '分组设置';
      body = <GroupInspector node={node} />;
    }
  } else if (selectedEdges.length === 1 && selectedNodes.length === 0) {
    headerIcon = <Spline size={16} />;
    headerTitle = '连接线';
    headerSub = selectedEdges[0].data.relation.name;
    body = <EdgeInspector edge={selectedEdges[0]} nodes={allNodes} />;
  } else if (selectedNodes.length > 1 || selectedEdges.length > 1 || (selectedNodes.length > 0 && selectedEdges.length > 0)) {
    headerIcon = <Layers size={16} />;
    headerTitle = '多选';
    headerSub = `${selectedNodes.length} 个节点 · ${selectedEdges.length} 条连接线`;
    body = <MultiInspector nodes={selectedNodes} edges={selectedEdges} />;
  } else if (selectedEdges.length === 0 && selectedNodes.length === 0) {
    headerIcon = <MousePointer2 size={16} />;
    headerTitle = '画布设置';
    headerSub = '未选中对象';
  }

  return (
    <aside className="inspector" aria-label="属性面板">
      <div className="inspector-head">
        <div className="inspector-head-icon">{headerIcon}</div>
        <div className="inspector-head-text">
          <div className="inspector-title">{headerTitle}</div>
          <div className="inspector-sub" title={headerSub}>
            {headerSub}
          </div>
        </div>
      </div>
      <div className="inspector-body">{body}</div>
    </aside>
  );
}
