import { Trash2 } from 'lucide-react';
import {
  DEFAULT_EDGE_STYLE,
  LINE_COLOR_SWATCHES,
  RELATION_CATEGORY_LABEL,
  RELATION_MAP,
  RELATION_PRESETS,
  TEXT_COLOR_SWATCHES,
} from '../../shared/constants';
import type {
  ArrowType,
  CanvasNode,
  EdgePath,
  LineStyle,
  MindEdge,
  RelationType,
} from '../../shared/types';
import { useDocStore } from '../../store/documentStore';
import { ColorField, Section, Segmented, SliderField, Toggle } from './controls';

function nodeLabel(node: CanvasNode | undefined): string {
  if (!node) return '（已删除）';
  if (node.type === 'text') return node.data.title.trim() || node.data.body.trim().slice(0, 18) || '未命名卡片';
  if (node.type === 'image') return node.data.name || '图片';
  return node.data.label || '分组';
}

export function EdgeInspector({ edge, nodes }: { edge: MindEdge; nodes: CanvasNode[] }) {
  const patchEdge = useDocStore((s) => s.patchEdge);
  const removeElements = useDocStore((s) => s.removeElements);
  const { relation, style } = edge.data;
  const source = nodes.find((n) => n.id === edge.source);
  const target = nodes.find((n) => n.id === edge.target);

  const styleChange = (key: string, patch: Parameters<typeof patchEdge>[1]['style']) =>
    patchEdge(edge.id, { style: patch }, { label: '修改连接线样式', coalesce: `edge-style-${edge.id}-${key}` });

  const logical = RELATION_PRESETS.filter((p) => p.category === 'logical');
  const supplementary = RELATION_PRESETS.filter((p) => p.category === 'supplementary');

  return (
    <>
      <Section title="关系语义">
        <div className="edge-endpoints">
          <span className="endpoint-chip" title={nodeLabel(source)}>
            {nodeLabel(source)}
          </span>
          <span className="endpoint-arrow">→</span>
          <span className="endpoint-chip" title={nodeLabel(target)}>
            {nodeLabel(target)}
          </span>
        </div>
        <label className="stack-field">
          <span className="field-label">关系类型</span>
          <select
            className="select-input"
            value={relation.type}
            onChange={(e) => {
              const type = e.target.value as RelationType;
              patchEdge(
                edge.id,
                { relation: { type, name: RELATION_MAP[type].label } },
                { label: '修改关系类型' },
              );
            }}
            aria-label="关系类型"
          >
            <optgroup label={RELATION_CATEGORY_LABEL.logical}>
              {logical.map((p) => (
                <option key={p.type} value={p.type}>
                  {p.label}
                </option>
              ))}
            </optgroup>
            <optgroup label={RELATION_CATEGORY_LABEL.supplementary}>
              {supplementary.map((p) => (
                <option key={p.type} value={p.type}>
                  {p.label}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <p className="field-hint">{RELATION_MAP[relation.type].description}。关系名称可直接修改，例如“因为…所以…”。</p>
        <label className="stack-field">
          <span className="field-label">关系名称（标签文字）</span>
          <input
            type="text"
            className="text-input"
            value={relation.name}
            placeholder={RELATION_MAP[relation.type].label}
            onChange={(e) =>
              patchEdge(
                edge.id,
                { relation: { name: e.target.value } },
                { label: '修改关系名称', coalesce: `edge-name-${edge.id}` },
              )
            }
            onBlur={(e) => {
              if (e.target.value.trim().length === 0) {
                patchEdge(edge.id, { relation: { name: RELATION_MAP[relation.type].label } }, { label: '修改关系名称' });
              }
            }}
          />
        </label>
        <Toggle
          label="显示关系名称"
          checked={relation.showLabel}
          onChange={(checked) =>
            patchEdge(edge.id, { relation: { showLabel: checked } }, { label: '切换关系名称显示' })
          }
        />
      </Section>

      <Section
        title="线条外观"
        action={
          <button
            type="button"
            className="link-btn"
            onClick={() => patchEdge(edge.id, { style: { ...DEFAULT_EDGE_STYLE } }, { label: '重置连接线样式' })}
            title="恢复默认线条样式（不影响关系语义）"
          >
            重置样式
          </button>
        }
      >
        <div className="stack-field">
          <span className="field-label">线条路径</span>
          <Segmented<EdgePath>
            ariaLabel="线条路径"
            value={style.path}
            options={[
              { value: 'straight', label: '直线' },
              { value: 'step', label: '折线' },
              { value: 'bezier', label: '曲线' },
            ]}
            onChange={(value) => styleChange('path', { path: value })}
          />
        </div>
        <div className="stack-field">
          <span className="field-label">线条类型</span>
          <Segmented<LineStyle>
            ariaLabel="线条类型"
            value={style.lineStyle}
            options={[
              { value: 'solid', label: '实线' },
              { value: 'dashed', label: '虚线' },
              { value: 'dotted', label: '点线' },
            ]}
            onChange={(value) => styleChange('lineStyle', { lineStyle: value })}
          />
        </div>
        <div className="stack-field">
          <span className="field-label">箭头</span>
          <Segmented<ArrowType>
            ariaLabel="箭头类型"
            value={style.arrow}
            options={[
              { value: 'none', label: '无箭头' },
              { value: 'end', label: '单向' },
              { value: 'both', label: '双向' },
            ]}
            onChange={(value) => styleChange('arrow', { arrow: value })}
          />
        </div>
        <ColorField
          label="线条颜色"
          value={style.color}
          swatches={LINE_COLOR_SWATCHES}
          onChange={(hex) => styleChange('color', { color: hex })}
        />
        <SliderField
          label="线条粗细"
          value={style.width}
          min={1}
          max={10}
          step={0.5}
          onChange={(value) => styleChange('width', { width: value })}
          format={(v) => `${v} px`}
        />
        <ColorField
          label="标签背景颜色"
          value={style.labelBg}
          swatches={['#FFFFFF', '#F8FAFC', '#F1F5F9', '#EEF2FF', '#FEF3C7', '#DCFCE7', '#FEE2E2', '#1F2937']}
          onChange={(hex) => styleChange('labelBg', { labelBg: hex })}
        />
        <ColorField
          label="标签文字颜色"
          value={style.labelColor}
          swatches={TEXT_COLOR_SWATCHES}
          onChange={(hex) => styleChange('labelColor', { labelColor: hex })}
        />
        <p className="field-hint">
          关系的语义与线条样式相互独立存储：修改关系类型不会改变线条外观，反之亦然。
        </p>
      </Section>

      <Section title="操作">
        <p className="field-hint">
          拖动已选中连接线两端的圆形端点可以修改起点或终点；双击连接线或标签可以快速修改关系名称。
        </p>
        <button
          type="button"
          className="btn btn-danger-ghost btn-block"
          onClick={() => removeElements([], [edge.id], '删除连接线')}
        >
          <Trash2 size={14} /> 删除这条连接线
        </button>
      </Section>
    </>
  );
}
