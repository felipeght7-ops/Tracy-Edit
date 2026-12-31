import { formatSrtTime, type TimelineClip } from '../types/editor';

export function exportCaptionsToSrt(clips: TimelineClip[]): string {
  const captionClips = clips
    .filter((c) => c.kind === 'text' && c.textStyle?.text.trim())
    .sort((a, b) => a.start - b.start);

  return captionClips
    .map((clip, idx) => {
      const start = formatSrtTime(clip.start);
      const end = formatSrtTime(clip.start + clip.duration);
      const text = clip.textStyle?.text.trim() ?? '';
      return `${idx + 1}\n${start} --> ${end}\n${text}`;
    })
    .join('\n\n');
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function parseSrtTime(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length !== 3) return 0;
  return (
    Number(parts[0]) * 3600 +
    Number(parts[1]) * 60 +
    Number(parts[2])
  );
}

export function parseSrtFile(raw: string): Array<{ start: number; end: number; text: string }> {
  const blocks = raw.replace(/\r\n/g, '\n').trim().split(/\n{2,}/);
  const items: Array<{ start: number; end: number; text: string }> = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) continue;
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx < 0) continue;
    const [startStr, endStr] = lines[timeLineIdx].split('-->');
    const start = parseSrtTime(startStr);
    const end = parseSrtTime(endStr);
    const text = lines.slice(timeLineIdx + 1).join('\n');
    if (text && end > start) {
      items.push({ start, end, text });
    }
  }
  return items;
}
