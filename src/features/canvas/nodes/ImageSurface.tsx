import type { CSSProperties } from 'react';
import type { ImageNodeData } from '../../../shared/types';

interface ImageSurfaceProps {
  data: ImageNodeData;
}

/**
 * Presentational image body with crop / fit / opacity / border / shadow.
 * Rotation is applied by the caller on an outer wrapper.
 */
export function ImageSurface({ data }: ImageSurfaceProps) {
  const { style, dataUrl, name } = data;
  const { crop, objectFit } = style;
  const visW = Math.max(10, 100 - crop.left - crop.right);
  const visH = Math.max(10, 100 - crop.top - crop.bottom);
  const imgStyle: CSSProperties = {
    position: 'absolute',
    width: `${(100 / visW) * 100}%`,
    height: `${(100 / visH) * 100}%`,
    left: `${(-crop.left / visW) * 100}%`,
    top: `${(-crop.top / visH) * 100}%`,
    objectFit: objectFit === 'fill' ? 'fill' : objectFit,
    maxWidth: 'none',
    display: 'block',
    userSelect: 'none',
    pointerEvents: 'none',
  };
  return (
    <div
      className="image-surface"
      style={{
        borderRadius: style.borderRadius,
        border: style.borderWidth > 0 ? `${style.borderWidth}px solid ${style.borderColor}` : 'none',
        boxShadow: style.shadow
          ? '0 10px 24px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.08)'
          : 'none',
        opacity: style.opacity,
        background: '#FFFFFF',
      }}
    >
      <div className="image-clip">
        <img src={dataUrl} alt={name} draggable={false} style={imgStyle} />
      </div>
    </div>
  );
}
