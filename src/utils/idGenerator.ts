export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function generateNextReadableId(prefix: string, existingReadableIds: string[]): string {
  const pattern = new RegExp(`^${prefix}-(\\d+)$`);
  let maxNumber = 0;
  for (const rawId of existingReadableIds) {
    const match = pattern.exec(rawId.trim());
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNumber) {
        maxNumber = parsed;
      }
    }
  }
  const next = maxNumber + 1;
  return `${prefix}-${String(next).padStart(4, '0')}`;
}
