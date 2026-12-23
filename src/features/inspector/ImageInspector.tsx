import { Lock, RefreshCw, RotateCcw, Unlock } from 'lucide-react';
import { LINE_COLOR_SWATCHES } from '../../shared/constants';
import type { ImageFit, ImageNode } from '../../shared/types';
import { processImage } from '../../lib/image';
import { useDocStore } from '../../store/documentStore';
import { useUiStore } from '../../store/uiStore';
import {
  ColorField,
  NumberInput,
  Section,
  Segmented,
  SliderField,
  Toggle,
} from './controls';
import { ArrangeActions } from './NodeActions';

export function ImageInspector({ node }: { node: ImageNode }) {
  const patchImageNode = useDocStore((s) => s.patchImageNode);
  const patchImageStyle = useDocStore((s) => s.patchImageStyle);
  const setNodeRect = useDocStore((s) => s.setNodeRect);
  const notify = useUiStore((s) => s.notify);
  const { data } = node;
  const style = data.style;

  const styleChange = (key: string, patch: Parameters<typeof patchImageStyle>[1]) =>
    patchImageStyle(node.id, patch, { label: '修改图片样式', coalesce: `img-${node.id}-${key}` });

  const replaceImage = async () => {
    try {
      const result = await window.mindspace.pickImages();
      if (result.canceled) return;
      if (result.error || result.images.length === 0) {
        notify('error', result.error ?? '未选择图片');
        return;
      }
      const processed = await processImage(result.images[0]);
      patchImageNode(
        node.id,
        {
          assetId: `asset_${Date.now()}`,
          name: result.images[0].name,
          mime: processed.mime,
          dataUrl: processed.dataUrl,
          naturalWidth: processed.width,
          naturalHeight: processed.height,
        },
        { label: '替换图片' },
      );
      if (data.keepAspectRatio) {
        const newHeight = Math.max(48, Math.round((node.width * processed.height) / processed.width));
        setNodeRect(node.id, { height: newHeight }, { label: '替换图片' });
      }
      notify('success', '图片已替换');
    } catch (err) {
      notify('error', `替换图片失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const resetCrop = () => {
    patchImageStyle(
      node.id,
      { crop: { top: 0, right: 0, bottom: 0, left: 0 } },
      { label: '重置裁剪' },
    );
  };

  const changeWidth = (value: number) => {
    if (data.keepAspectRatio && node.width > 0) {
      const ratio = node.height / node.width;
      setNodeRect(
        node.id,
        { width: value, height: Math.max(36, Math.round(value * ratio)) },
        { label: '调整图片大小', coalesce: `img-size-${node.id}` },
      );
    } else {
      setNodeRect(node.id, { width: value }, { label: '调整图片大小', coalesce: `img-size-${node.id}` });
    }
  };

  const changeHeight = (value: number) => {
    if (data.keepAspectRatio && node.height > 0) {
      const ratio = node.width / node.height;
      setNodeRect(
        node.id,
        { height: value, width: Math.max(48, Math.round(value * ratio)) },
        { label: '调整图片大小', coalesce: `img-size-${node.id}` },
      );
    } else {
      setNodeRect(node.id, { height: value }, { label: '调整图片大小', coalesce: `img-size-${node.id}` });
    }
  };

  return (
    <>
      <Section
        title="图片"
        action={
          <button type="button" className="link-btn" onClick={() => void replaceImage()}>
            <RefreshCw size={12} /> 替换
          </button>
        }
      >
        <div className="image-info">
          <div className="image-info-name" title={data.name}>
            {data.name}
          </div>
          <div className="image-info-meta">
            原始尺寸 {data.naturalWidth} × {data.naturalHeight} px
          </div>
        </div>
        <div className="field-row">
          <span className="field-label">保持宽高比</span>
          <div className="field-control inline-controls">
            <button
              type="button"
              className={`icon-toggle${data.keepAspectRatio ? ' is-active' : ''}`}
              onClick={() => patchImageNode(node.id, { keepAspectRatio: !data.keepAspectRatio }, { label: '切换宽高比锁定' })}
              title={data.keepAspectRatio ? '已锁定宽高比' : '未锁定宽高比'}
            >
              {data.keepAspectRatio ? <Lock size={14} /> : <Unlock size={14} />}
            </button>
            <span className="field-hint-inline">{data.keepAspectRatio ? '缩放时保持原始比例' : '可自由拉伸变形'}</span>
          </div>
        </div>
        <SliderField
          label="旋转"
          value={data.rotation}
          min={-180}
          max={180}
          step={1}
          onChange={(value) =>
            patchImageNode(node.id, { rotation: value }, { label: '旋转图片', coalesce: `rotate-${node.id}` })
          }
          format={(v) => `${v}°`}
        />
        {(data.rotation !== 0 || style.crop.top || style.crop.right || style.crop.bottom || style.crop.left) && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              patchImageNode(node.id, { rotation: 0 }, { label: '重置图片变换' });
              resetCrop();
            }}
          >
            <RotateCcw size={13} /> 重置旋转与裁剪
          </button>
        )}
      </Section>

      <Section title="裁剪与填充">
        <Segmented<ImageFit>
          ariaLabel="填充方式"
          value={style.objectFit}
          options={[
            { value: 'cover', label: '填充裁剪' },
            { value: 'contain', label: '完整显示' },
            { value: 'fill', label: '拉伸' },
          ]}
          onChange={(value) => styleChange('objectFit', { objectFit: value })}
        />
        <div className="crop-grid">
          {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
            <SliderField
              key={side}
              label={{ top: '上', right: '右', bottom: '下', left: '左' }[side]}
              value={style.crop[side]}
              min={0}
              max={45}
              step={1}
              onChange={(value) =>
                patchImageStyle(
                  node.id,
                  { crop: { ...style.crop, [side]: value } },
                  { label: '裁剪图片', coalesce: `crop-${node.id}-${side}` },
                )
              }
              format={(v) => `${v}%`}
            />
          ))}
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={resetCrop}>
          重置裁剪
        </button>
      </Section>

      <Section title="外观">
        <SliderField
          label="不透明度"
          value={style.opacity}
          min={0.1}
          max={1}
          step={0.05}
          onChange={(value) => styleChange('opacity', { opacity: value })}
          format={(v) => `${Math.round(v * 100)}%`}
        />
        <SliderField
          label="圆角"
          value={style.borderRadius}
          min={0}
          max={120}
          step={1}
          onChange={(value) => styleChange('radius', { borderRadius: value })}
          format={(v) => `${v} px`}
        />
        <ColorField
          label="边框颜色"
          value={style.borderColor}
          swatches={LINE_COLOR_SWATCHES}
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
        <Toggle
          label="阴影"
          checked={style.shadow}
          onChange={(checked) => styleChange('shadow', { shadow: checked })}
        />
      </Section>

      <Section title="尺寸">
        <div className="field-grid-2">
          <NumberInput label="宽度" value={node.width} min={48} max={4000} suffix="px" onChange={changeWidth} />
          <NumberInput label="高度" value={node.height} min={36} max={4000} suffix="px" onChange={changeHeight} />
        </div>
        <p className="field-hint">拖动图片四角可等比例缩放；取消“保持宽高比”后可自由调整。</p>
      </Section>

      <ArrangeActions />
    </>
  );
}
