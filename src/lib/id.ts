/** Generates a unique identifier with an optional readable prefix. */
export function newId(prefix = ''): string {
  const c = globalThis.crypto as Crypto | undefined;
  let id: string;
  if (c && typeof c.randomUUID === 'function') {
    id = c.randomUUID();
  } else {
    const rnd = Math.random().toString(36).slice(2, 10);
    const rnd2 = Math.random().toString(36).slice(2, 10);
    id = `${Date.now().toString(36)}-${rnd}-${rnd2}`;
  }
  return prefix ? `${prefix}_${id}` : id;
}
