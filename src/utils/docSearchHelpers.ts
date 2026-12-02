export function parseTroubleshootingStepsFromGuide(guideText: string): string[] {
  const lines = guideText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const steps: string[] = [];
  for (const line of lines) {
    const match = line.match(/^(?:\d+[.)]|[-*•])\s+(.+)$/);
    if (match && match[1]) {
      const cleaned = match[1].replace(/\*\*/g, '').replace(/`/g, '').trim();
      if (cleaned.length >= 6 && cleaned.length <= 220) {
        steps.push(cleaned);
      }
    }
  }
  return Array.from(new Set(steps)).slice(0, 12);
}

export function isSafeExternalUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(5, commaIdx);
    const mimeType = header.split(';')[0] || 'application/octet-stream';
    const base64 = dataUrl.slice(commaIdx + 1);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], {type: mimeType});
  } catch {
    return null;
  }
}
