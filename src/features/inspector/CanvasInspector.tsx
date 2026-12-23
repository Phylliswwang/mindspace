import { Image as ImageIcon, Layers, Type as TypeIcon, Box } from 'lucide-react';
import {
  CANVAS_BACKGROUNDS,
  CANVAS_COLOR_SWATCHES,
} from '../../shared/constants';
import type { CanvasBackground, CanvasNode } from '../../shared/types';
import { useDocStore } from '../../store/documentStore';
import { IS_MAC, MOD_KEY, REDO_COMBO } from '../../lib/platform';
import { ColorField, Section, Segmented, SliderField, Toggle } from './controls';

function nodeTitle(node: CanvasNode): string {
  if (node.type === 'text') return node.data.title.trim() || node.data.body.trim().slice(0, 20) || '未命名卡片';
  if (node.type === 'image') return node.data.name || '图片';
  return node.data.label || '分组';
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CanvasInspector() {
  const canvas = useDocStore((s) => s.canvas);
  const setCanvas = useDocStore((s) => s.setCanvas);
  const nodes = useDocStore((s) => s.nodes);
  const edges = useDocStore((s) => s.edges);
  const name = useDocStore((s) => s.name);
  const updatedAt = useDocStore((s) => s.updatedAt);
  const filePath = useDocStore((s) => s.filePath);
  const selectNodes = useDocStore((s) => s.selectNodes);

  const layers = [...nodes].sort((a, b) => (b.zIndex ?? 0) - (a.zIndex ?? 0));

  return (
    <>
      <Section title="画布背景">
        <div className="stack-field">
          <span className="field-label">背景样式</span>
          <Segmented<CanvasBackground>
            ariaLabel="背景样式"
            value={canvas.background}
            options={CANVAS_BACKGROUNDS.map((b) => ({ value: b.value, label: b.label }))}
            onChange={(value) => setCanvas({ background: value }, { label: '修改画布背景' })}
          />
        </div>
        <ColorField
          label="画布颜色"
          value={canvas.backgroundColor}
          swatches={CANVAS_COLOR_SWATCHES}
          onChange={(hex) => setCanvas({ backgroundColor: hex }, { label: '修改画布颜色', coalesce: 'canvas-bg' })}
        />
        <SliderField
          label="网格间距"
          value={canvas.gridSize}
          min={10}
          max={60}
          step={2}
          onChange={(value) => setCanvas({ gridSize: value }, { label: '修改网格间距', coalesce: 'canvas-grid' })}
          format={(v) => `${v} px`}
        />
      </Section>

      <Section title="辅助与吸附">
        <Toggle
          label="对齐辅助线"
          checked={canvas.showGuides}
          onChange={(checked) => setCanvas({ showGuides: checked }, { label: '切换对齐辅助线' })}
          hint="拖动节点时显示与其他节点对齐的参考线"
        />
        <Toggle
          label="节点吸附"
          checked={canvas.snapToNodes}
          onChange={(checked) => setCanvas({ snapToNodes: checked }, { label: '切换节点吸附' })}
          hint="节点靠近其他节点的边缘或中心时自动吸附"
        />
        <Toggle
          label="网格吸附"
          checked={canvas.snapToGrid}
          onChange={(checked) => setCanvas({ snapToGrid: checked }, { label: '切换网格吸附' })}
          hint="拖动节点时按网格间距对齐"
        />
      </Section>

      <Section title="项目信息">
        <dl className="info-list">
          <div>
            <dt>项目名称</dt>
            <dd>{name}</dd>
          </div>
          <div>
            <dt>节点 / 连接线</dt>
            <dd>
              {nodes.length} 个节点 · {edges.length} 条连接线
            </dd>
          </div>
          <div>
            <dt>最近修改</dt>
            <dd>{formatTime(updatedAt)}</dd>
          </div>
          <div>
            <dt>保存位置</dt>
            <dd className="info-path" title={filePath ?? undefined}>
              {filePath ?? '尚未保存为项目文件'}
            </dd>
          </div>
        </dl>
      </Section>

      <Section title={`图层顺序（${layers.length}）`}>
        {layers.length === 0 ? (
          <p className="field-hint">画布为空。双击空白处或使用左侧工具开始创作。</p>
        ) : (
          <ul className="layer-list">
            {layers.map((node) => (
              <li key={node.id}>
                <button
                  type="button"
                  className={`layer-item${node.selected ? ' is-selected' : ''}`}
                  onClick={() => selectNodes([node.id])}
                  title={`选择：${nodeTitle(node)}`}
                >
                  <span className="layer-icon">
                    {node.type === 'text' ? (
                      <TypeIcon size={13} />
                    ) : node.type === 'image' ? (
                      <ImageIcon size={13} />
                    ) : (
                      <Box size={13} />
                    )}
                  </span>
                  <span className="layer-name">{nodeTitle(node)}</span>
                  <span className="layer-z">z{node.zIndex ?? 0}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="field-hint">
          <Layers size={12} /> 列表按图层从高到低排列，点击可快速选中节点。选中节点后可在其属性面板中调整置顶 / 置底。
        </p>
      </Section>

      <Section title="快捷操作提示">
        <ul className="tips-list">
          <li>双击画布空白处：新建文本卡片并进入编辑</li>
          <li>双击卡片：编辑标题和正文；Esc 退出编辑</li>
          <li>拖动节点边缘的圆点：连接到其他节点</li>
          <li>空白处拖动：框选；空格 + 拖动 / 鼠标中键：平移</li>
          <li>滚轮或 {MOD_KEY} + 滚轮：缩放画布</li>
          <li>{IS_MAC ? `${MOD_KEY} + Z / ${REDO_COMBO}` : 'Ctrl + Z / Ctrl + Y'}：撤销 / 重做</li>
        </ul>
      </Section>
    </>
  );
}
