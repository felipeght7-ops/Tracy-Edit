import type { MediaAsset, TimelineClip, TimelineTrack } from '../types/editor';

interface ActiveNode {
  source: AudioBufferSourceNode;
  gain: GainNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
}

// Lightweight Web Audio multi-track engine for sample-accurate playback & EQ
export class MultiTrackAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private activeNodes: ActiveNode[] = [];
  private masterVolume = 1;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;
      this.masterGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  public setMasterVolume(vol: number) {
    this.masterVolume = Math.max(0, Math.min(2, vol));
    if (this.masterGain) {
      this.masterGain.gain.value = this.masterVolume;
    }
  }

  public async preloadAssetAudio(asset: MediaAsset): Promise<AudioBuffer | null> {
    if (this.buffers.has(asset.id)) return this.buffers.get(asset.id)!;
    if (asset.kind === 'image') return null;
    try {
      const ctx = this.ensureContext();
      const resp = await fetch(asset.src);
      const buf = await resp.arrayBuffer();
      const decoded = await ctx.decodeAudioData(buf);
      this.buffers.set(asset.id, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  public async startPlayback(
    startTime: number,
    tracks: TimelineTrack[],
    clips: TimelineClip[],
    assets: Record<string, MediaAsset>
  ) {
    this.stop();
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (!this.masterGain) return;

    const mutedTrackIds = new Set(tracks.filter((t) => t.muted).map((t) => t.id));
    const audioClips = clips.filter(
      (c) =>
        (c.kind === 'audio' || c.kind === 'video') &&
        !c.audio.muted &&
        !mutedTrackIds.has(c.trackId) &&
        c.start + c.duration > startTime &&
        c.assetId
    );

    const now = ctx.currentTime + 0.02;

    for (const clip of audioClips) {
      const asset = assets[clip.assetId!];
      if (!asset) continue;
      let buf = this.buffers.get(asset.id);
      if (!buf) {
        buf = (await this.preloadAssetAudio(asset)) ?? undefined;
      }
      if (!buf) continue;

      const source = ctx.createBufferSource();
      source.buffer = buf;
      source.playbackRate.value = Math.max(0.25, Math.min(4, clip.speed));

      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 180;
      low.gain.value = clip.audio.eqLow;

      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1100;
      mid.Q.value = 1.0;
      mid.gain.value = clip.audio.eqMid;

      const high = ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 4500;
      high.gain.value = clip.audio.eqHigh;

      const gain = ctx.createGain();
      const targetVol = Math.max(0, Math.min(2, clip.audio.volume));

      const relStart = Math.max(0, clip.start - startTime);
      const offsetInClip = Math.max(0, startTime - clip.start);
      const remainingDur = clip.duration - offsetInClip;
      if (remainingDur <= 0.02) continue;

      const bufferOffset = Math.min(
        buf.duration - 0.02,
        Math.max(0, clip.sourceStart + offsetInClip * clip.speed)
      );
      const playAt = now + relStart;

      // Envelope with fade in / fade out
      if (clip.audio.fadeIn > 0 && offsetInClip < clip.audio.fadeIn) {
        const startGain = (offsetInClip / clip.audio.fadeIn) * targetVol;
        gain.gain.setValueAtTime(Math.max(0.0001, startGain), playAt);
        gain.gain.linearRampToValueAtTime(
          targetVol,
          playAt + Math.max(0.01, clip.audio.fadeIn - offsetInClip)
        );
      } else {
        gain.gain.setValueAtTime(targetVol, playAt);
      }

      if (clip.audio.fadeOut > 0 && remainingDur > 0.05) {
        const fadeStart = playAt + Math.max(0, remainingDur - clip.audio.fadeOut);
        gain.gain.setValueAtTime(targetVol, fadeStart);
        gain.gain.linearRampToValueAtTime(0.0001, playAt + remainingDur);
      }

      source.connect(low);
      low.connect(mid);
      mid.connect(high);
      high.connect(gain);
      gain.connect(this.masterGain);

      try {
        source.start(playAt, bufferOffset, remainingDur * clip.speed);
        this.activeNodes.push({ source, gain, low, mid, high });
      } catch {
        // Safe skip if offset out of bounds
      }
    }
  }

  public stop() {
    for (const node of this.activeNodes) {
      try {
        node.source.stop();
        node.source.disconnect();
        node.gain.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeNodes = [];
  }

  public dispose() {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

// Offline audio mixdown for real high-resolution export
export async function renderOfflineAudioMix(
  totalDuration: number,
  tracks: TimelineTrack[],
  clips: TimelineClip[],
  assets: Record<string, MediaAsset>,
  sampleRate = 48000
): Promise<AudioBuffer | null> {
  const mutedTrackIds = new Set(tracks.filter((t) => t.muted).map((t) => t.id));
  const audioClips = clips.filter(
    (c) =>
      (c.kind === 'audio' || c.kind === 'video') &&
      !c.audio.muted &&
      !mutedTrackIds.has(c.trackId) &&
      c.assetId &&
      assets[c.assetId]
  );

  if (audioClips.length === 0) return null;

  const length = Math.max(1, Math.ceil(totalDuration * sampleRate));
  const offline = new OfflineAudioContext(2, length, sampleRate);
  const decodeCtx = new AudioContext();
  let scheduledCount = 0;

  try {
    const cache = new Map<string, AudioBuffer>();
    for (const clip of audioClips) {
      const asset = assets[clip.assetId!];
      if (!asset) continue;
      let decoded = cache.get(asset.id);
      if (!decoded) {
        try {
          const resp = await fetch(asset.src);
          const arr = await resp.arrayBuffer();
          decoded = await decodeCtx.decodeAudioData(arr);
          cache.set(asset.id, decoded);
        } catch {
          continue;
        }
      }

      const source = offline.createBufferSource();
      source.buffer = decoded;
      source.playbackRate.value = Math.max(0.25, Math.min(4, clip.speed));

      const low = offline.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 180;
      low.gain.value = clip.audio.eqLow;

      const mid = offline.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1100;
      mid.gain.value = clip.audio.eqMid;

      const high = offline.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 4500;
      high.gain.value = clip.audio.eqHigh;

      const gain = offline.createGain();
      const targetVol = Math.max(0, Math.min(2, clip.audio.volume));
      gain.gain.setValueAtTime(clip.audio.fadeIn > 0 ? 0.0001 : targetVol, clip.start);
      if (clip.audio.fadeIn > 0) {
        gain.gain.linearRampToValueAtTime(
          targetVol,
          clip.start + Math.min(clip.duration, clip.audio.fadeIn)
        );
      }
      if (clip.audio.fadeOut > 0) {
        const endAt = clip.start + clip.duration;
        gain.gain.setValueAtTime(targetVol, Math.max(clip.start, endAt - clip.audio.fadeOut));
        gain.gain.linearRampToValueAtTime(0.0001, endAt);
      }

      source.connect(low);
      low.connect(mid);
      mid.connect(high);
      high.connect(gain);
      gain.connect(offline.destination);

      const safeOffset = Math.min(decoded.duration - 0.02, Math.max(0, clip.sourceStart));
      source.start(clip.start, safeOffset, clip.duration * clip.speed);
      scheduledCount++;
    }
  } finally {
    await decodeCtx.close();
  }

  if (scheduledCount === 0) return null;
  return offline.startRendering();
}
