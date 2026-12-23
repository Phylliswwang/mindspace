/** Color helpers. All colors in the document model are #RRGGBB hex strings. */

const HEX_RE = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** Normalizes user input like "abc" or "#A1B2C3" into "#AABBCC". Returns null if invalid. */
export function normalizeHex(input: string): string | null {
  const trimmed = input.trim();
  const m = HEX_RE.exec(trimmed);
  if (!m) return null;
  let hex = m[1];
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  return `#${hex.toUpperCase()}`;
}

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_RE.test(value.trim());
}

/** Returns an rgba() string for a #RRGGBB color. Falls back to the original string. */
export function withAlpha(hex: string, alpha: number): string {
  const normalized = normalizeHex(hex);
  if (!normalized) return hex;
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Picks readable text color (black/white) for a given background. */
export function contrastText(hex: string): string {
  const normalized = normalizeHex(hex);
  if (!normalized) return '#1F2937';
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#1F2937' : '#FFFFFF';
}
