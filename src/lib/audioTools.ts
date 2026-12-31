import type { TimelineClip, TimelineTrack } from '../types/editor';

export interface SpeechSegment {
  /** Offset in seconds from the start of the decoded clip slice */
  startOffset: number;
  /** Offset in seconds from the start of the decoded clip slice */
  endOffset: number;
}

export interface SilenceCutResult {
  segments: SpeechSegment[];
  removedCount: number;
  removedSeconds: number;
  hadAudio: boolean;
}

/**
 * Decodes a clip's audio track in-browser using Web Audio API and detects
 * natural speech segments, automatically removing breaths and dead-air pauses.
 */
export async function detectSpeechSegments(
  src: string,
  sourceStart: number,
  sliceDuration: number,
  options?: {
    minSilenceSec?: number;
    padBeforeSec?: number;
    padAfterSec?: number;
    minSegmentSec?: number;
  }
): Promise<SilenceCutResult> {
  const minSilenceSec = options?.minSilenceSec ?? 0.3;
  const padBeforeSec = options?.padBeforeSec ?? 0.08;
  const padAfterSec = options?.padAfterSec ?? 0.1;
  const minSegmentSec = options?.minSegmentSec ?? 0.12;

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return { segments: [], removedCount: 0, removedSeconds: 0, hadAudio: false };
  }

  let arrayBuffer: ArrayBuffer;
  try {
    const resp = await fetch(src);
    if (!resp.ok) throw new Error('fetch failed');
    arrayBuffer = await resp.arrayBuffer();
  } catch {
    return { segments: [], removedCount: 0, removedSeconds: 0, hadAudio: false };
  }

  const ctx = new AudioCtx();
  let audioBuffer: AudioBuffer;
  try {
    audioBuffer = await ctx.decodeAudioData(arrayBuffer);
  } catch {
    void ctx.close();
    return { segments: [], removedCount: 0, removedSeconds: 0, hadAudio: false };
  } finally {
    void ctx.close().catch(() => {});
  }

  if (audioBuffer.numberOfChannels === 0 || audioBuffer.length === 0) {
    return { segments: [], removedCount: 0, removedSeconds: 0, hadAudio: false };
  }

  const sampleRate = audioBuffer.sampleRate;
  const totalDur = audioBuffer.duration;
  const startSample = Math.max(0, Math.min(audioBuffer.length - 1, Math.floor(sourceStart * sampleRate)));
  const endSample = Math.max(
    startSample + 1,
    Math.min(audioBuffer.length, Math.floor(Math.min(totalDur, sourceStart + sliceDuration) * sampleRate))
  );
  const effectiveDur = (endSample - startSample) / sampleRate;
  if (effectiveDur < 0.5) {
    return {
      segments: [{ startOffset: 0, endOffset: effectiveDur }],
      removedCount: 0,
      removedSeconds: 0,
      hadAudio: true,
    };
  }

  // Mix channels down to mono RMS envelope in 25ms windows
  const winSize = Math.max(128, Math.floor(sampleRate * 0.025));
  const winSec = winSize / sampleRate;
  const numWins = Math.floor((endSample - startSample) / winSize);
  if (numWins < 4) {
    return {
      segments: [{ startOffset: 0, endOffset: effectiveDur }],
      removedCount: 0,
      removedSeconds: 0,
      hadAudio: true,
    };
  }

  const channels: Float32Array[] = [];
  for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
    channels.push(audioBuffer.getChannelData(c));
  }

  const rms = new Float32Array(numWins);
  const sortedRms: number[] = new Array(numWins);
  for (let w = 0; w < numWins; w++) {
    let sumSq = 0;
    const base = startSample + w * winSize;
    for (let i = 0; i < winSize; i++) {
      let s = 0;
      for (let c = 0; c < channels.length; c++) s += channels[c][base + i];
      s /= channels.length;
      sumSq += s * s;
    }
    const val = Math.sqrt(sumSq / winSize);
    rms[w] = val;
    sortedRms[w] = val;
  }

  sortedRms.sort((a, b) => a - b);
  const noiseFloor = sortedRms[Math.floor(numWins * 0.15)] ?? 0;
  const peakRef = sortedRms[Math.floor(numWins * 0.92)] ?? 0;

  // If the entire clip is effectively silent, don't erase everything
  if (peakRef < 0.008) {
    return {
      segments: [{ startOffset: 0, endOffset: effectiveDur }],
      removedCount: 0,
      removedSeconds: 0,
      hadAudio: false,
    };
  }

  // Adaptive threshold between quiet breaths/noise and active voice
  const threshold = Math.max(0.015, Math.min(peakRef * 0.28, noiseFloor * 2.6 + peakRef * 0.11));

  // Initial speech flag array
  const active: boolean[] = new Array(numWins);
  for (let w = 0; w < numWins; w++) active[w] = rms[w] >= threshold;

  // Group contiguous active regions
  const rawSegments: Array<{ s: number; e: number }> = [];
  let inSpeech = false;
  let segStart = 0;
  for (let w = 0; w < numWins; w++) {
    if (active[w] && !inSpeech) {
      inSpeech = true;
      segStart = w * winSec;
    } else if (!active[w] && inSpeech) {
      inSpeech = false;
      rawSegments.push({ s: segStart, e: w * winSec });
    }
  }
  if (inSpeech) rawSegments.push({ s: segStart, e: effectiveDur });

  if (rawSegments.length === 0) {
    return {
      segments: [{ startOffset: 0, endOffset: effectiveDur }],
      removedCount: 0,
      removedSeconds: 0,
      hadAudio: true,
    };
  }

  // Pad segments and merge gaps shorter than minSilenceSec
  const merged: SpeechSegment[] = [];
  for (const r of rawSegments) {
    const startOffset = Math.max(0, r.s - padBeforeSec);
    const endOffset = Math.min(effectiveDur, r.e + padAfterSec);
    if (endOffset - startOffset < minSegmentSec) continue;

    const prev = merged[merged.length - 1];
    if (prev && startOffset - prev.endOffset < minSilenceSec) {
      prev.endOffset = Math.max(prev.endOffset, endOffset);
    } else {
      merged.push({ startOffset, endOffset });
    }
  }

  if (merged.length === 0) {
    return {
      segments: [{ startOffset: 0, endOffset: effectiveDur }],
      removedCount: 0,
      removedSeconds: 0,
      hadAudio: true,
    };
  }

  const keptDur = merged.reduce((sum, m) => sum + (m.endOffset - m.startOffset), 0);
  const removedSeconds = Math.max(0, effectiveDur - keptDur);

  // Count how many pauses/breaths were actually trimmed (leading, internal, trailing)
  let removedCount = Math.max(0, merged.length - 1);
  if (merged[0].startOffset > minSilenceSec * 0.6) removedCount += 1;
  if (effectiveDur - merged[merged.length - 1].endOffset > minSilenceSec * 0.6) removedCount += 1;

  return {
    segments: merged,
    removedCount,
    removedSeconds,
    hadAudio: true,
  };
}

/**
 * Automatically mixes multi-track project audio: boosts and clarifies voice,
 * gently ducks background music underneath speech, and applies clean fades.
 */
export function autoMixProjectAudio(
  clips: TimelineClip[],
  tracks: TimelineTrack[]
): { clips: TimelineClip[]; voiceCount: number; musicCount: number; summary: string } {
  const trackMap = new Map(tracks.map((t) => [t.id, t]));

  const isMusicClip = (c: TimelineClip): boolean => {
    if (c.kind !== 'audio') return false;
    const track = trackMap.get(c.trackId);
    const name = `${c.name} ${track?.name ?? ''}`.toLowerCase();
    return (
      c.trackId === 'track-audio-2' ||
      /trilha|musica|música|bgm|lo-fi|lofi|pulso|ritmo|acorde|chuva|ambiente|soundtrack|beat/.test(name) ||
      Boolean(c.assetId?.startsWith('aud-'))
    );
  };

  const isVoiceClip = (c: TimelineClip): boolean => {
    if (c.kind === 'video') return true;
    if (c.kind === 'audio' && !isMusicClip(c)) return true;
    return false;
  };

  const hasVoice = clips.some(isVoiceClip);
  const hasMusic = clips.some(isMusicClip);
  let voiceCount = 0;
  let musicCount = 0;

  const nextClips = clips.map((c) => {
    if (isVoiceClip(c)) {
      voiceCount += 1;
      return {
        ...c,
        audio: {
          ...c.audio,
          muted: false,
          volume: hasMusic ? 1.18 : 1.12,
          eqLow: -2,
          eqMid: 2.5,
          eqHigh: 1.5,
          fadeIn: Math.min(0.12, c.duration * 0.1),
          fadeOut: Math.min(0.15, c.duration * 0.1),
        },
      };
    }
    if (isMusicClip(c)) {
      musicCount += 1;
      return {
        ...c,
        audio: {
          ...c.audio,
          muted: false,
          volume: hasVoice ? 0.24 : 0.72,
          eqLow: hasVoice ? -1 : 1.2,
          eqMid: hasVoice ? -2.8 : 0,
          eqHigh: hasVoice ? 0.5 : 1.0,
          fadeIn: Math.min(0.7, c.duration * 0.2),
          fadeOut: Math.min(1.2, c.duration * 0.25),
        },
      };
    }
    return c;
  });

  let summary = 'Áudio mixado!';
  if (hasVoice && hasMusic) {
    summary = `Áudio mixado: voz destacada (${voiceCount}) e trilha equilibrada (${musicCount}).`;
  } else if (hasVoice) {
    summary = `Voz equalizada e normalizada (${voiceCount} clipe(s)).`;
  } else if (hasMusic) {
    summary = `Trilha sonora nivelada com fade suave (${musicCount} clipe(s)).`;
  }

  return { clips: nextClips, voiceCount, musicCount, summary };
}
