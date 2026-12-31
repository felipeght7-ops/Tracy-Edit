export type AspectRatioId = '16:9' | '9:16' | '1:1' | '4:5' | '3:4' | 'free';

export type ClipMaskId = 'none' | 'circle' | 'rounded' | 'diamond' | 'heart';

export type TrackType = 'video' | 'overlay' | 'audio' | 'text';

export type MediaKind = 'video' | 'image' | 'audio';

export type EffectPresetId =
  | 'none'
  | 'cinematic'
  | 'teal_orange'
  | 'vintage'
  | 'noir'
  | 'warm_gold'
  | 'nordic_cold'
  | 'vapor'
  | 'glitch'
  | 'blur_soft'
  | 'film_grain'
  | 'pixelate'
  | 'chromatic'
  | 'zoom_pulse';

export type TransitionId =
  | 'none'
  | 'dissolve'
  | 'fade_black'
  | 'fade_white'
  | 'wipe_left'
  | 'wipe_right'
  | 'wipe_up'
  | 'slide_left'
  | 'zoom_in'
  | 'iris'
  | 'flash';

export type TextAnimationId = 'none' | 'fade' | 'pop' | 'slide_up' | 'typewriter';

export type BackgroundRemovalMode = 'chroma' | 'smart';

export type BackgroundReplaceMode = 'transparent' | 'color' | 'blur' | 'image';

export interface MediaAsset {
  id: string;
  name: string;
  kind: MediaKind;
  src: string;
  duration: number;
  width?: number;
  height?: number;
  thumbnail?: string;
  category?: string;
  artist?: string;
  bpm?: number;
  waveform?: number[];
  isBuiltin?: boolean;
  file?: File;
}

export interface ClipColorAdjust {
  exposure: number; // -1 to 1
  contrast: number; // -1 to 1
  saturation: number; // -1 to 1
  temperature: number; // -1 to 1
  vignette: number; // 0 to 1
  blur: number; // 0 to 1
  sharpness: number; // 0 to 1
}

export interface ClipBackgroundRemoval {
  enabled: boolean;
  mode: BackgroundRemovalMode;
  keyColor: string; // hex e.g. #00cc44
  similarity: number; // 0.05 to 0.85
  smoothness: number; // 0.01 to 0.45
  spill: number; // 0 to 1
  replaceMode: BackgroundReplaceMode;
  replaceColor: string;
  replaceImageSrc?: string;
}

export interface ClipTransform {
  x: number; // normalized -1 to 1 offset from center
  y: number; // normalized -1 to 1 offset from center
  scale: number; // 0.1 to 4
  rotation: number; // degrees
  flipX: boolean;
  flipY?: boolean;
  opacity: number; // 0 to 1
}

export interface ClipAudioSettings {
  volume: number; // 0 to 2
  muted: boolean;
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  eqLow: number; // -12 to 12 dB
  eqMid: number; // -12 to 12 dB
  eqHigh: number; // -12 to 12 dB
}

export interface ClipTransition {
  type: TransitionId;
  duration: number; // seconds
}

export interface ClipTextStyle {
  text: string;
  fontFamily: string;
  fontSize: number; // relative px at 1080p height
  color: string;
  bgColor: string;
  bgOpacity: number;
  outlineColor: string;
  outlineWidth: number;
  align: 'left' | 'center' | 'right';
  bold: boolean;
  italic?: boolean;
  animation: TextAnimationId;
  animationOut?: TextAnimationId;
  shadow: boolean;
  letterSpacing: number;
}

export interface TimelineClip {
  id: string;
  trackId: string;
  assetId?: string; // undefined for text/caption clips
  kind: 'video' | 'image' | 'audio' | 'text';
  name: string;
  start: number; // timeline start in seconds
  duration: number; // visible duration on timeline in seconds
  sourceStart: number; // trim in source media (seconds)
  sourceDuration: number; // total source media duration (seconds)
  speed: number; // 0.25 to 4
  transform: ClipTransform;
  color: ClipColorAdjust;
  effect: EffectPresetId;
  effectIntensity: number; // 0 to 1
  bgRemoval: ClipBackgroundRemoval;
  audio: ClipAudioSettings;
  transitionIn: ClipTransition;
  transitionOut: ClipTransition;
  textStyle?: ClipTextStyle;
  kenBurns?: boolean; // subtle motion for still images so previews feel alive
  mask?: ClipMaskId; // GPU mask for overlays/PIP
  reversed?: boolean; // play video clip backwards
}

export interface TimelineTrack {
  id: string;
  name: string;
  type: TrackType;
  muted: boolean;
  hidden: boolean;
  locked: boolean;
  height: number;
}

export interface EditorProject {
  id: string;
  name: string;
  aspectRatio: AspectRatioId;
  fps: 24 | 30 | 60;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  updatedAt: number;
}

export type LeftTabId =
  | 'media'
  | 'audio'
  | 'text'
  | 'captions'
  | 'effects'
  | 'transitions'
  | 'background';

export type ExportResolutionId = '480p' | '720p' | '1080p' | '2k' | '4k';

export type ExportFormatId = 'mp4' | 'webm';

export type ExportQualityId = 'standard' | 'high' | 'studio';

export const ASPECT_RATIO_LABELS: Record<AspectRatioId, string> = {
  '9:16': 'TikTok / Reels 9:16',
  '16:9': 'YouTube 16:9',
  '1:1': 'Quadrado 1:1',
  '4:5': 'Instagram 4:5',
  '3:4': 'Vertical 3:4',
  free: 'Formato livre',
};

export function getExportDimensions(
  aspectRatio: AspectRatioId,
  resolution: ExportResolutionId
): { width: number; height: number } {
  const shortSide: Record<ExportResolutionId, number> = {
    '480p': 480,
    '720p': 720,
    '1080p': 1080,
    '2k': 1440,
    '4k': 2160,
  };
  const s = shortSide[resolution];
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

  switch (aspectRatio) {
    case '16:9':
      return { width: even((s * 16) / 9), height: even(s) };
    case '9:16':
      return { width: even(s), height: even((s * 16) / 9) };
    case '1:1':
      return { width: even(s), height: even(s) };
    case '4:5':
      return { width: even(s), height: even((s * 5) / 4) };
    case '3:4':
      return { width: even(s), height: even((s * 4) / 3) };
    case 'free':
      return { width: even((s * 16) / 10), height: even(s) };
  }
}

export function createDefaultTransform(): ClipTransform {
  return { x: 0, y: 0, scale: 1, rotation: 0, flipX: false, flipY: false, opacity: 1 };
}

export function createDefaultColor(): ClipColorAdjust {
  return {
    exposure: 0,
    contrast: 0,
    saturation: 0,
    temperature: 0,
    vignette: 0,
    blur: 0,
    sharpness: 0,
  };
}

export function createDefaultBgRemoval(): ClipBackgroundRemoval {
  return {
    enabled: false,
    mode: 'chroma',
    keyColor: '#00cc44',
    similarity: 0.34,
    smoothness: 0.12,
    spill: 0.55,
    replaceMode: 'transparent',
    replaceColor: '#111827',
  };
}

export function createDefaultAudio(): ClipAudioSettings {
  return {
    volume: 1,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
  };
}

export function createDefaultTextStyle(text = 'Novo Texto'): ClipTextStyle {
  return {
    text,
    fontFamily: 'Plus Jakarta Sans',
    fontSize: 64,
    color: '#FFFFFF',
    bgColor: '#000000',
    bgOpacity: 0.45,
    outlineColor: '#000000',
    outlineWidth: 0,
    align: 'center',
    bold: true,
    italic: false,
    animation: 'pop',
    animationOut: 'fade',
    shadow: true,
    letterSpacing: 0,
  };
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const frames = Math.floor((safe % 1) * 30);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(frames).padStart(2, '0')}`;
}

export function formatSrtTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.floor((safe % 1) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}
