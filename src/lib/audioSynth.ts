import type { MediaAsset } from '../types/editor';

export interface BuiltinAudioTrack {
  id: string;
  name: string;
  category: 'Trilhas' | 'Efeitos Sonoros' | 'Ambiente';
  artist: string;
  duration: number;
  bpm?: number;
  style:
    | 'lofi'
    | 'cinematic'
    | 'electronic'
    | 'acoustic'
    | 'whoosh'
    | 'impact'
    | 'pop'
    | 'riser'
    | 'rain'
    | 'typing';
}

export const BUILTIN_AUDIO_LIBRARY: BuiltinAudioTrack[] = [
  {
    id: 'aud-lofi-horizon',
    name: 'Horizonte Lo-Fi',
    category: 'Trilhas',
    artist: 'Tracy Edit Audio',
    duration: 16,
    bpm: 86,
    style: 'lofi',
  },
  {
    id: 'aud-cinema-pulse',
    name: 'Pulso Cinematográfico',
    category: 'Trilhas',
    artist: 'Tracy Edit Audio',
    duration: 18,
    bpm: 110,
    style: 'cinematic',
  },
  {
    id: 'aud-tech-drive',
    name: 'Ritmo Eletrônico',
    category: 'Trilhas',
    artist: 'Tracy Edit Audio',
    duration: 16,
    bpm: 124,
    style: 'electronic',
  },
  {
    id: 'aud-warm-acoustic',
    name: 'Acorde Quente',
    category: 'Trilhas',
    artist: 'Tracy Edit Audio',
    duration: 16,
    bpm: 92,
    style: 'acoustic',
  },
  {
    id: 'aud-sfx-whoosh',
    name: 'Whoosh Transição',
    category: 'Efeitos Sonoros',
    artist: 'SFX Livre',
    duration: 1.4,
    style: 'whoosh',
  },
  {
    id: 'aud-sfx-impact',
    name: 'Impacto Sub Grave',
    category: 'Efeitos Sonoros',
    artist: 'SFX Livre',
    duration: 2.2,
    style: 'impact',
  },
  {
    id: 'aud-sfx-pop',
    name: 'Clique Pop UI',
    category: 'Efeitos Sonoros',
    artist: 'SFX Livre',
    duration: 0.45,
    style: 'pop',
  },
  {
    id: 'aud-sfx-riser',
    name: 'Subida Dramática (Riser)',
    category: 'Efeitos Sonoros',
    artist: 'SFX Livre',
    duration: 3.5,
    style: 'riser',
  },
  {
    id: 'aud-amb-rain',
    name: 'Chuva Suave',
    category: 'Ambiente',
    artist: 'Ambiente Livre',
    duration: 12,
    style: 'rain',
  },
  {
    id: 'aud-amb-typing',
    name: 'Teclado Mecânico',
    category: 'Ambiente',
    artist: 'Ambiente Livre',
    duration: 4.5,
    style: 'typing',
  },
];

// Cache synthesized WAV blob URLs & waveform peaks so preview/export is instant
const audioCache = new Map<string, { url: string; blob: Blob; waveform: number[] }>();

function encodeWavFromAudioBuffer(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataLength = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataLength, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) channels.push(buffer.getChannelData(c));

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export function extractWaveformPeaks(buffer: AudioBuffer, bars = 80): number[] {
  const data = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(data.length / bars));
  const peaks: number[] = [];
  let maxPeak = 0.01;
  for (let i = 0; i < bars; i++) {
    const start = i * blockSize;
    let sum = 0;
    const end = Math.min(data.length, start + blockSize);
    for (let j = start; j < end; j++) {
      const a = Math.abs(data[j]);
      if (a > sum) sum = a;
    }
    peaks.push(sum);
    if (sum > maxPeak) maxPeak = sum;
  }
  return peaks.map((p) => Number((p / maxPeak).toFixed(3)));
}

function makeNoiseBuffer(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.ceil(sampleRate * seconds), sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function scheduleChord(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  freqs: number[],
  startTime: number,
  dur: number,
  type: OscillatorType,
  gainValue: number
) {
  freqs.forEach((f, idx) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f, startTime);
    if (type === 'sawtooth') osc.detune.setValueAtTime((idx - 1) * 6, startTime);
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(gainValue, startTime + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.05);
  });
}

function scheduleKick(ctx: OfflineAudioContext, dest: AudioNode, time: number, level = 0.65) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.frequency.setValueAtTime(135, time);
  osc.frequency.exponentialRampToValueAtTime(38, time + 0.14);
  g.gain.setValueAtTime(level, time);
  g.gain.exponentialRampToValueAtTime(0.001, time + 0.28);
  osc.connect(g);
  g.connect(dest);
  osc.start(time);
  osc.stop(time + 0.3);
}

function scheduleHat(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noise: AudioBuffer,
  time: number,
  level = 0.12
) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 6500;
  const g = ctx.createGain();
  g.gain.setValueAtTime(level, time);
  g.gain.exponentialRampToValueAtTime(0.001, time + 0.06);
  src.connect(hp);
  hp.connect(g);
  g.connect(dest);
  src.start(time);
  src.stop(time + 0.08);
}

export async function synthesizeBuiltinAudio(
  track: BuiltinAudioTrack
): Promise<{ url: string; blob: Blob; waveform: number[] }> {
  const cached = audioCache.get(track.id);
  if (cached) return cached;

  const sampleRate = 44100;
  const totalSamples = Math.ceil(track.duration * sampleRate);
  const ctx = new OfflineAudioContext(2, totalSamples, sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.72;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp);
  comp.connect(ctx.destination);

  const noise = makeNoiseBuffer(ctx, Math.min(track.duration, 6));

  switch (track.style) {
    case 'lofi': {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;
      lp.connect(master);
      const chords = [
        [220, 261.63, 329.63, 392.0], // Am7
        [174.61, 220, 261.63, 329.63], // Fmaj7
        [196, 246.94, 293.66, 392.0], // G6
        [164.81, 196, 246.94, 293.66], // Em7
      ];
      const beat = 60 / (track.bpm ?? 86);
      const bar = beat * 4;
      for (let b = 0; b * bar < track.duration; b++) {
        const t = b * bar;
        scheduleChord(ctx, lp, chords[b % chords.length], t, bar * 0.98, 'triangle', 0.14);
        scheduleKick(ctx, master, t, 0.45);
        scheduleKick(ctx, master, t + beat * 2.5, 0.32);
        for (let i = 0; i < 8; i++) {
          scheduleHat(ctx, lp, noise, t + i * (beat / 2), i % 2 === 0 ? 0.08 : 0.045);
        }
        // Subtle bass
        scheduleChord(ctx, lp, [chords[b % chords.length][0] / 2], t, bar * 0.9, 'sine', 0.22);
      }
      break;
    }

    case 'cinematic': {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(550, 0);
      lp.frequency.linearRampToValueAtTime(2400, track.duration * 0.75);
      lp.connect(master);
      const chords = [
        [130.81, 196.0, 261.63],
        [110.0, 164.81, 220.0],
        [87.31, 130.81, 174.61],
        [98.0, 146.83, 196.0],
      ];
      const beat = 60 / (track.bpm ?? 110);
      const bar = beat * 4;
      for (let b = 0; b * bar < track.duration; b++) {
        const t = b * bar;
        scheduleChord(ctx, lp, chords[b % chords.length], t, bar * 1.05, 'sawtooth', 0.085);
        for (let p = 0; p < 8; p++) {
          scheduleKick(ctx, master, t + p * (beat / 2), p % 4 === 0 ? 0.42 : 0.14);
        }
      }
      break;
    }

    case 'electronic': {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3200;
      lp.connect(master);
      const beat = 60 / (track.bpm ?? 124);
      const notes = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
      for (let i = 0; i * beat < track.duration; i++) {
        const t = i * beat;
        scheduleKick(ctx, master, t, 0.55);
        scheduleHat(ctx, master, noise, t + beat * 0.5, 0.11);
        const bassNote = notes[i % notes.length];
        scheduleChord(ctx, lp, [bassNote], t + beat * 0.25, beat * 0.35, 'sawtooth', 0.11);
        if (i % 4 === 0) {
          scheduleChord(ctx, lp, [bassNote * 2, bassNote * 3], t, beat * 2, 'triangle', 0.07);
        }
      }
      break;
    }

    case 'acoustic': {
      const chords = [
        [196.0, 246.94, 293.66, 392.0],
        [164.81, 196.0, 246.94, 329.63],
        [130.81, 164.81, 196.0, 261.63],
        [146.83, 185.0, 220.0, 293.66],
      ];
      const beat = 60 / (track.bpm ?? 92);
      const bar = beat * 4;
      for (let b = 0; b * bar < track.duration; b++) {
        const chord = chords[b % chords.length];
        for (let step = 0; step < 8; step++) {
          const note = chord[step % chord.length];
          const t = b * bar + step * (beat / 2);
          if (t < track.duration) {
            scheduleChord(ctx, master, [note], t, beat * 1.4, 'triangle', 0.14);
          }
        }
      }
      break;
    }

    case 'whoosh': {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.6;
      bp.frequency.setValueAtTime(180, 0);
      bp.frequency.exponentialRampToValueAtTime(2800, track.duration * 0.45);
      bp.frequency.exponentialRampToValueAtTime(260, track.duration);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, 0);
      g.gain.linearRampToValueAtTime(0.95, track.duration * 0.42);
      g.gain.exponentialRampToValueAtTime(0.001, track.duration);
      src.connect(bp);
      bp.connect(g);
      g.connect(master);
      src.start(0);
      src.stop(track.duration);
      break;
    }

    case 'impact': {
      scheduleKick(ctx, master, 0, 0.95);
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(92, 0);
      sub.frequency.exponentialRampToValueAtTime(28, 1.4);
      sg.gain.setValueAtTime(0.85, 0);
      sg.gain.exponentialRampToValueAtTime(0.001, track.duration);
      sub.connect(sg);
      sg.connect(master);
      sub.start(0);
      sub.stop(track.duration);
      const burst = ctx.createBufferSource();
      burst.buffer = noise;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800, 0);
      lp.frequency.exponentialRampToValueAtTime(140, 1.2);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.45, 0);
      bg.gain.exponentialRampToValueAtTime(0.001, 1.2);
      burst.connect(lp);
      lp.connect(bg);
      bg.connect(master);
      burst.start(0);
      burst.stop(1.2);
      break;
    }

    case 'pop': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, 0);
      osc.frequency.exponentialRampToValueAtTime(180, 0.09);
      g.gain.setValueAtTime(0.85, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.14);
      osc.connect(g);
      g.connect(master);
      osc.start(0);
      osc.stop(0.18);
      break;
    }

    case 'riser': {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110, 0);
      osc.frequency.exponentialRampToValueAtTime(880, track.duration);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(300, 0);
      lp.frequency.exponentialRampToValueAtTime(4800, track.duration);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, 0);
      g.gain.exponentialRampToValueAtTime(0.48, track.duration - 0.12);
      g.gain.linearRampToValueAtTime(0.001, track.duration);
      osc.connect(lp);
      lp.connect(g);
      g.connect(master);
      osc.start(0);
      osc.stop(track.duration);
      break;
    }

    case 'rain': {
      const longNoise = makeNoiseBuffer(ctx, track.duration);
      const src = ctx.createBufferSource();
      src.buffer = longNoise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      bp.Q.value = 0.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.01, 0);
      g.gain.linearRampToValueAtTime(0.28, 0.8);
      g.gain.setValueAtTime(0.28, Math.max(0.8, track.duration - 0.8));
      g.gain.linearRampToValueAtTime(0.01, track.duration);
      src.connect(bp);
      bp.connect(g);
      g.connect(master);
      src.start(0);
      src.stop(track.duration);
      break;
    }

    case 'typing': {
      let t = 0.1;
      while (t < track.duration - 0.1) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 2400 + Math.random() * 1400;
        bp.Q.value = 3.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.4 + Math.random() * 0.25, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
        src.connect(bp);
        bp.connect(g);
        g.connect(master);
        src.start(t);
        src.stop(t + 0.05);
        t += 0.09 + Math.random() * 0.14;
      }
      break;
    }
  }

  const rendered = await ctx.startRendering();
  const blob = encodeWavFromAudioBuffer(rendered);
  const url = URL.createObjectURL(blob);
  const waveform = extractWaveformPeaks(rendered, Math.max(40, Math.min(120, Math.round(track.duration * 6))));
  const result = { url, blob, waveform };
  audioCache.set(track.id, result);
  return result;
}

export async function audioAssetFromBuiltin(track: BuiltinAudioTrack): Promise<MediaAsset> {
  const { url, waveform } = await synthesizeBuiltinAudio(track);
  return {
    id: track.id,
    name: track.name,
    kind: 'audio',
    src: url,
    duration: track.duration,
    category: track.category,
    artist: track.artist,
    bpm: track.bpm,
    waveform,
    isBuiltin: true,
  };
}

// Extract audio from a video/audio URL as mono 16kHz WAV base64 for Gemini transcription
export async function extractAudioForTranscription(
  src: string,
  trimStart = 0,
  trimDuration?: number
): Promise<{ base64: string; mimeType: string; duration: number }> {
  const resp = await fetch(src);
  const arrayBuf = await resp.arrayBuffer();
  const decodeCtx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
  } finally {
    await decodeCtx.close();
  }

  const safeStart = Math.max(0, Math.min(decoded.duration - 0.1, trimStart));
  const maxDur = Math.min(180, decoded.duration - safeStart);
  const dur = trimDuration ? Math.max(0.2, Math.min(maxDur, trimDuration)) : maxDur;

  const targetRate = 16000;
  const offline = new OfflineAudioContext(1, Math.ceil(dur * targetRate), targetRate);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start(0, safeStart, dur);
  const mono = await offline.startRendering();

  const wavBlob = encodeWavFromAudioBuffer(mono);
  const wavBytes = new Uint8Array(await wavBlob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < wavBytes.length; i += chunk) {
    binary += String.fromCharCode(...wavBytes.subarray(i, i + chunk));
  }
  return { base64: btoa(binary), mimeType: 'audio/wav', duration: dur };
}

export async function computeWaveformFromUrl(src: string): Promise<{ waveform: number[]; duration: number }> {
  const resp = await fetch(src);
  const buf = await resp.arrayBuffer();
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(buf);
    return {
      waveform: extractWaveformPeaks(decoded, 84),
      duration: decoded.duration,
    };
  } finally {
    await ctx.close();
  }
}
