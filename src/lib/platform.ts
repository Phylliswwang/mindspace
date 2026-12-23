/**
 * Renderer-side platform helpers for shortcut labels and macOS menu routing.
 * Path/platform detection for files lives in the Electron main process.
 */
const nav = typeof navigator === 'undefined' ? null : navigator;
const platformText = `${nav?.platform ?? ''} ${nav?.userAgent ?? ''}`;

export const IS_MAC = /Mac/i.test(platformText);

/** Display name of the primary shortcut modifier (Ctrl on Windows, Command on macOS). */
export const MOD_KEY = IS_MAC ? '⌘' : 'Ctrl';
const SHIFT_KEY = IS_MAC ? '⇧' : 'Shift';

/** Individual key caps for the shortcuts dialog, e.g. ['Ctrl', 'Shift', 'S'] or ['⇧', '⌘', 'S']. */
export function modKeys(key: string, shift = false): string[] {
  if (IS_MAC) return [...(shift ? [SHIFT_KEY] : []), MOD_KEY, key];
  return [...(shift ? [MOD_KEY, SHIFT_KEY] : [MOD_KEY]), key];
}

/** Compact shortcut label, e.g. Ctrl+Shift+S or ⇧⌘S. */
export function modCombo(key: string, shift = false): string {
  return modKeys(key, shift).join(IS_MAC ? '' : '+');
}

export const REDO_KEYS = IS_MAC ? modKeys('Z', true) : modKeys('Y');
export const REDO_COMBO = REDO_KEYS.join(IS_MAC ? '' : '+');
