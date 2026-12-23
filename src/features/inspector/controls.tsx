import { useEffect, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { normalizeHex } from '../../lib/color';

/* ------------------------------------------------------------------ */
/* Layout helpers                                                      */
/* ------------------------------------------------------------------ */

export function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="insp-section">
      <div className="insp-section-head">
        <h3>{title}</h3>
        {action}
      </div>
      <div className="insp-section-body">{children}</div>
    </section>
  );
}

export function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field-row">
      <span className="field-label">{label}</span>
      <div className="field-control">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Segmented control                                                   */
/* ------------------------------------------------------------------ */

export interface SegmentedOption<T extends string | number> {
  value: T;
  label?: string;
  icon?: ReactNode;
  title?: string;
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={ariaLabel}>
      {options.map((opt) => (
        <button
          key={String(opt.value)}
          type="button"
          className={`segmented-item${opt.value === value ? ' is-active' : ''}`}
          onClick={() => onChange(opt.value)}
          title={opt.title ?? opt.label}
          aria-pressed={opt.value === value}
        >
          {opt.icon}
          {opt.label && <span>{opt.label}</span>}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Color picker                                                        */
/* ------------------------------------------------------------------ */

export function ColorField({
  label,
  value,
  onChange,
  swatches,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  swatches: string[];
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);

  const commit = (raw: string) => {
    const normalized = normalizeHex(raw);
    if (normalized) {
      if (normalized !== value.toUpperCase()) onChange(normalized);
      setText(normalized);
    } else {
      setText(value);
    }
  };

  const isPreset = swatches.some((c) => c.toUpperCase() === value.toUpperCase());

  return (
    <div className="color-field">
      <div className="color-field-head">
        <span className="field-label">{label}</span>
        <div className="color-field-inputs">
          <input
            type="text"
            className="hex-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => commit(text)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                commit(text);
                e.currentTarget.blur();
              }
            }}
            maxLength={7}
            spellCheck={false}
            aria-label={`${label} HEX 颜色`}
          />
          <label className="color-native" style={{ background: value }} title="打开系统取色器">
            <input
              type="color"
              value={value.toLowerCase()}
              onChange={(e) => onChange(e.target.value.toUpperCase())}
              aria-label={`${label} 自定义颜色`}
            />
          </label>
        </div>
      </div>
      <div className="swatches">
        {swatches.map((color) => {
          const active = color.toUpperCase() === value.toUpperCase();
          return (
            <button
              key={color}
              type="button"
              className={`swatch${active ? ' is-active' : ''}`}
              style={{ background: color }}
              onClick={() => onChange(color.toUpperCase())}
              title={color}
              aria-label={`${label} ${color}`}
            >
              {active && <Check size={11} strokeWidth={3} color={isLight(color) ? '#1F2937' : '#FFFFFF'} />}
            </button>
          );
        })}
        {!isPreset && <span className="swatch swatch-custom" style={{ background: value }} title={`自定义颜色 ${value}`} />}
      </div>
    </div>
  );
}

function isLight(hex: string): boolean {
  const n = normalizeHex(hex);
  if (!n) return true;
  const r = parseInt(n.slice(1, 3), 16);
  const g = parseInt(n.slice(3, 5), 16);
  const b = parseInt(n.slice(5, 7), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
}

/* ------------------------------------------------------------------ */
/* Slider                                                              */
/* ------------------------------------------------------------------ */

export function SliderField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}) {
  return (
    <div className="slider-field">
      <div className="slider-head">
        <span className="field-label">{label}</span>
        <span className="slider-value">{format ? format(value) : value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Toggle                                                              */
/* ------------------------------------------------------------------ */

export function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
}) {
  return (
    <label className="toggle-field" title={hint}>
      <span className="field-label">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className={`toggle${checked ? ' is-on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="toggle-thumb" />
      </button>
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Number input                                                        */
/* ------------------------------------------------------------------ */

export function NumberInput({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  suffix,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  suffix?: string;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  const commit = () => {
    const parsed = Number(text);
    if (Number.isFinite(parsed)) {
      const clamped = Math.min(max, Math.max(min, parsed));
      const rounded = Math.round(clamped / step) * step;
      onChange(Number(rounded.toFixed(4)));
      setText(String(Number(rounded.toFixed(4))));
    } else {
      setText(String(value));
    }
  };

  return (
    <label className="number-input">
      <span className="field-label">{label}</span>
      <span className="number-input-box">
        <input
          type="number"
          value={text}
          min={min}
          max={max}
          step={step}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              commit();
              e.currentTarget.blur();
            }
          }}
          aria-label={label}
        />
        {suffix && <span className="number-suffix">{suffix}</span>}
      </span>
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Select                                                              */
/* ------------------------------------------------------------------ */

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <label className="select-field">
      <span className="field-label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} aria-label={label}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}
