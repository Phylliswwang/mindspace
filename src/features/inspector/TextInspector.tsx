import { AlignCenter, AlignLeft, AlignRight, Bold, Italic } from 'lucide-react';
import {
  CARD_BACKGROUND_SWATCHES,
  CARD_TYPE_PRESETS,
  FONT_SIZE_OPTIONS,
  TEXT_COLOR_SWATCHES,
} from '../../shared/constants';
import type { TextAlign, TextNode } from '../../shared/types';
import { useDocStore } from '../../store/documentStore';
import {
  ColorField,
  NumberInput,
  Section,
  SelectField,
  SliderField,
  Toggle,
} from './controls';
import { ArrangeActions } from './NodeActions';

export function TextInspector({ node }: { node: TextNode }) {
  const patchTextNode = useDocStore((s) => s.patchTextNode);
  const patchTextStyle = useDocStore((s) => s.patchTextStyle);
  const applyCardType = useDocStore((s) => s.applyCardType);
  const setNodeRect = useDocStore((s) => s.setNodeRect);
  const { style, cardType, title, body } = node.data;

  const styleChange = (key: string, patch: Parameters<typeof patchTextStyle>[1]) =>
    patchTextStyle(node.id, patch, { label: '修改卡片样式', coalesce: `style-${node.id}-${key}` });

  return (
    <>
      <Section title="内容">
        <label className="stack-field">
          <span className="field-label">标题</span>
          <input
            type="text"
            className="text-input"
            value={title}
            placeholder="输入标题"
            onChange={(e) =>
              patchTextNode(node.id, { title: e.target.value }, { label: '修改文字', coalesce: `title-${node.id}` })
            }
          />
        </label>
        <label className="stack-field">
          <span className="field-label">正文</span>
          <textarea
            className="text-area"
            value={body}
            rows={4}
            placeholder="输入正文内容，支持多行"
            onChange={(e) =>
              patchTextNode(node.id, { body: e.target.value }, { label: '修改文字', coalesce: `body-${node.id}` })
            }
          />
        </label>
        <SelectField
          label="卡片类型"
          value={cardType}
          options={CARD_TYPE_PRESETS.map((p) => ({ value: p.type, label: p.label }))}
          onChange={(value) => applyCardType(node.id, value)}
        />
        <p className="field-hint">切换卡片类型会应用该类型的预设样式，之后仍可自由调整。</p>
      </Section>

      <Section title="外观">
        <ColorField
          label="背景颜色"
          value={style.background}
          swatches={CARD_BACKGROUND_SWATCHES}
          onChange={(hex) => styleChange('bg', { background: hex })}
        />
        <ColorField
          label="字体颜色"
          value={style.color}
          swatches={TEXT_COLOR_SWATCHES}
          onChange={(hex) => styleChange('color', { color: hex })}
        />
        <SelectField
          label="字体大小"
          value={String(style.fontSize)}
          options={FONT_SIZE_OPTIONS.map((n) => ({ value: String(n), label: `${n} px` }))}
          onChange={(value) => styleChange('fontSize', { fontSize: Number(value) })}
        />
        <div className="field-row">
          <span className="field-label">文字样式</span>
          <div className="field-control inline-controls">
            <button
              type="button"
              className={`icon-toggle${style.bold ? ' is-active' : ''}`}
              onClick={() => styleChange('bold', { bold: !style.bold })}
              title="粗体"
              aria-pressed={style.bold}
            >
              <Bold size={15} />
            </button>
            <button
              type="button"
              className={`icon-toggle${style.italic ? ' is-active' : ''}`}
              onClick={() => styleChange('italic', { italic: !style.italic })}
              title="斜体"
              aria-pressed={style.italic}
            >
              <Italic size={15} />
            </button>
            <span className="inline-sep" />
            {(
              [
                { value: 'left', icon: <AlignLeft size={15} />, title: '左对齐' },
                { value: 'center', icon: <AlignCenter size={15} />, title: '居中' },
                { value: 'right', icon: <AlignRight size={15} />, title: '右对齐' },
              ] as { value: TextAlign; icon: React.ReactNode; title: string }[]
            ).map((item) => (
              <button
                key={item.value}
                type="button"
                className={`icon-toggle${style.align === item.value ? ' is-active' : ''}`}
                onClick={() => styleChange('align', { align: item.value })}
                title={item.title}
                aria-pressed={style.align === item.value}
              >
                {item.icon}
              </button>
            ))}
          </div>
        </div>
        <ColorField
          label="边框颜色"
          value={style.borderColor}
          swatches={TEXT_COLOR_SWATCHES}
          onChange={(hex) => styleChange('borderColor', { borderColor: hex })}
        />
        <SliderField
          label="边框粗细"
          value={style.borderWidth}
          min={0}
          max={8}
          step={1}
          onChange={(value) => styleChange('borderWidth', { borderWidth: value })}
          format={(v) => `${v} px`}
        />
        <SliderField
          label="圆角大小"
          value={style.borderRadius}
          min={0}
          max={40}
          step={1}
          onChange={(value) => styleChange('borderRadius', { borderRadius: value })}
          format={(v) => `${v} px`}
        />
        <Toggle
          label="阴影"
          checked={style.shadow}
          onChange={(checked) => styleChange('shadow', { shadow: checked })}
        />
      </Section>

      <Section title="尺寸">
        <div className="field-grid-2">
          <NumberInput
            label="宽度"
            value={node.width}
            min={120}
            max={4000}
            suffix="px"
            onChange={(value) =>
              setNodeRect(node.id, { width: value }, { label: '调整卡片大小', coalesce: `size-${node.id}-w` })
            }
          />
          <NumberInput
            label="高度"
            value={node.height}
            min={64}
            max={4000}
            suffix="px"
            onChange={(value) =>
              setNodeRect(node.id, { height: value }, { label: '调整卡片大小', coalesce: `size-${node.id}-h` })
            }
          />
        </div>
        <p className="field-hint">也可以选中卡片后拖动四周的蓝色控制点调整大小。</p>
      </Section>

      <ArrangeActions />
    </>
  );
}
