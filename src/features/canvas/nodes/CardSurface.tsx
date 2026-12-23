import type { CSSProperties } from 'react';
import { CARD_TYPE_MAP } from '../../../shared/constants';
import type { TextNodeData, TextStyle } from '../../../shared/types';

export function textStyleToCss(style: TextStyle): CSSProperties {
  return {
    background: style.background,
    color: style.color,
    fontSize: style.fontSize,
    textAlign: style.align,
    border: `${style.borderWidth}px solid ${style.borderColor}`,
    borderRadius: style.borderRadius,
    boxShadow: style.shadow
      ? '0 10px 24px rgba(15, 23, 42, 0.10), 0 2px 6px rgba(15, 23, 42, 0.06)'
      : 'none',
  };
}

interface TextCardSurfaceProps {
  data: TextNodeData;
  /** Show the "双击编辑文本" hint when the card is empty (never shown in exports). */
  showPlaceholder?: boolean;
}

/**
 * Pure presentational text card. Shared by the live canvas node and the static
 * export stage so exports look exactly like the canvas.
 */
export function TextCardSurface({ data, showPlaceholder = false }: TextCardSurfaceProps) {
  const { title, body, style, cardType } = data;
  const preset = CARD_TYPE_MAP[cardType] ?? CARD_TYPE_MAP.normal;
  const empty = title.trim().length === 0 && body.trim().length === 0;
  const titleWeight = style.bold ? 800 : 700;
  const bodyWeight = style.bold ? 700 : 400;
  const fontStyle = style.italic ? 'italic' : 'normal';
  return (
    <div className="card-surface" style={textStyleToCss(style)}>
      {cardType !== 'normal' && (
        <div className="card-type-tag" style={{ color: style.color }}>
          {preset.label}
        </div>
      )}
      {title.length > 0 && (
        <div className="card-title" style={{ fontWeight: titleWeight, fontStyle }}>
          {title}
        </div>
      )}
      {body.length > 0 && (
        <div className="card-body" style={{ fontWeight: bodyWeight, fontStyle }}>
          {body}
        </div>
      )}
      {empty && showPlaceholder && <div className="card-placeholder">双击编辑文本</div>}
    </div>
  );
}
