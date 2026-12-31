import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from 'mp4-muxer';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from 'webm-muxer';
import { renderOfflineAudioMix } from './audioMixer';
import { WebGLVideoCompositor } from './compositor';
import {
  getExportDimensions,
  type AspectRatioId,
  type ExportFormatId,
  type ExportQualityId,
  type ExportResolutionId,
  type MediaAsset,
  type TimelineClip,
  type TimelineTrack,
} from '../types/editor';

export interface ExportOptions {
  filename: string;
  resolution: ExportResolutionId;
  aspectRatio: AspectRatioId;
  fps: 24 | 30 | 60;
  format: ExportFormatId;
  quality: ExportQualityId;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  assets: Record<string, MediaAsset>;
  totalDuration: number;
  signal: AbortSignal;
  onProgress: (p: {
    phase: string;
    percent: number;
    currentFrame: number;
    totalFrames: number;
    etaSeconds: number;
    engine: string;
  }) => void;
}

function getBitrate(resolution: ExportResolutionId, quality: ExportQualityId, fps: number): number {
  const base: Record<ExportResolutionId, number> = {
    '480p': 2_500_000,
    '720p': 6_000_000,
    '1080p': 12_000_000,
    '2k': 24_000_000,
    '4k': 45_000_000,
  };
  const qMul: Record<ExportQualityId, number> = {
    standard: 0.72,
    high: 1.0,
    studio: 1.45,
  };
  const fpsMul = fps === 60 ? 1.35 : 1.0;
  return Math.round(base[resolution] * qMul[quality] * fpsMul);
}

async function prepareMediaElements(
  clips: TimelineClip[],
  assets: Record<string, MediaAsset>
): Promise<Map<string, HTMLVideoElement | HTMLImageElement>> {
  const map = new Map<string, HTMLVideoElement | HTMLImageElement>();
  const uniqueIds = new Set<string>();
  for (const clip of clips) {
    if (clip.assetId) uniqueIds.add(clip.assetId);
    if (clip.bgRemoval.replaceImageSrc) uniqueIds.add(clip.bgRemoval.replaceImageSrc);
  }

  for (const id of uniqueIds) {
    const asset = assets[id];
    if (!asset || asset.kind === 'audio') continue;
    if (asset.kind === 'image') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
        img.src = asset.src;
      });
      map.set(id, img);
    } else if (asset.kind === 'video') {
      const vid = document.createElement('video');
      vid.crossOrigin = 'anonymous';
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = 'auto';
      await new Promise<void>((resolve) => {
        vid.onloadeddata = () => resolve();
        vid.onerror = () => resolve();
        vid.src = asset.src;
      });
      map.set(id, vid);
    }
  }
  return map;
}

async function seekVideoElement(video: HTMLVideoElement, timeSec: number): Promise<void> {
  const clamped = Math.max(0, Math.min(Math.max(0, video.duration - 0.01), timeSec));
  if (Math.abs(video.currentTime - clamped) < 0.025 && video.readyState >= 2) return;
  await new Promise<void>((resolve) => {
    const done = () => {
      video.removeEventListener('seeked', done);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, 450);
    video.addEventListener('seeked', done);
    try {
      video.currentTime = clamped;
    } catch {
      done();
    }
  });
}

async function encodeAudioBufferWithWebCodecs(
  audioBuffer: AudioBuffer,
  codec: 'mp4a.40.2' | 'opus',
  onChunk: (chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) => void
): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return false;
  const sampleRate = audioBuffer.sampleRate;
  const numberOfChannels = audioBuffer.numberOfChannels;
  try {
    const support = await AudioEncoder.isConfigSupported({
      codec,
      sampleRate,
      numberOfChannels,
      bitrate: 192_000,
    });
    if (!support.supported) return false;

    const encoder = new AudioEncoder({
      output: onChunk,
      error: (err) => console.warn('AudioEncoder error:', err),
    });
    encoder.configure({
      codec,
      sampleRate,
      numberOfChannels,
      bitrate: 192_000,
    });

    const chunkFrames = 1024;
    const totalFrames = audioBuffer.length;
    for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
      const frameCount = Math.min(chunkFrames, totalFrames - offset);
      const planar = new Float32Array(frameCount * numberOfChannels);
      for (let c = 0; c < numberOfChannels; c++) {
        planar.set(audioBuffer.getChannelData(c).subarray(offset, offset + frameCount), c * frameCount);
      }
      const data = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: frameCount,
        numberOfChannels,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar,
      });
      encoder.encode(data);
      data.close();
    }
    await encoder.flush();
    encoder.close();
    return true;
  } catch {
    return false;
  }
}

async function findSupportedVideoCodec(
  format: ExportFormatId,
  width: number,
  height: number,
  bitrate: number,
  fps: number
): Promise<{ codec: string; muxerCodec: string } | null> {
  if (typeof VideoEncoder === 'undefined') return null;

  const candidates =
    format === 'mp4'
      ? [
          { codec: 'avc1.640034', muxerCodec: 'avc' }, // H.264 High L5.2 (4K)
          { codec: 'avc1.640033', muxerCodec: 'avc' }, // H.264 High L5.1
          { codec: 'avc1.64002a', muxerCodec: 'avc' }, // H.264 High L4.2
          { codec: 'avc1.4d0032', muxerCodec: 'avc' }, // Main
          { codec: 'avc1.42001f', muxerCodec: 'avc' }, // Baseline
          { codec: 'vp09.00.51.08', muxerCodec: 'vp9' },
        ]
      : [
          { codec: 'vp09.00.51.08', muxerCodec: 'V_VP9' },
          { codec: 'vp09.00.10.08', muxerCodec: 'V_VP9' },
          { codec: 'vp8', muxerCodec: 'V_VP8' },
        ];

  for (const cand of candidates) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec: cand.codec,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (res.supported) return cand;
    } catch {
      // try next
    }
  }
  return null;
}

export async function exportProjectVideo(opts: ExportOptions): Promise<{ blob: Blob; extension: string; engine: string }> {
  const { width, height } = getExportDimensions(opts.aspectRatio, opts.resolution);
  const safeDuration = Math.max(0.5, opts.totalDuration);
  const totalFrames = Math.max(1, Math.ceil(safeDuration * opts.fps));
  const bitrate = getBitrate(opts.resolution, opts.quality, opts.fps);

  opts.onProgress({
    phase: 'Preparando mídia e áudio em alta resolução...',
    percent: 2,
    currentFrame: 0,
    totalFrames,
    etaSeconds: 0,
    engine: 'WebGL2',
  });

  const mediaElements = await prepareMediaElements(opts.clips, opts.assets);
  const mixedAudio = await renderOfflineAudioMix(
    safeDuration,
    opts.tracks,
    opts.clips,
    opts.assets,
    48000
  );

  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const compositor = new WebGLVideoCompositor(offscreen);

  // Attempt hardware-accelerated frame-accurate WebCodecs pipeline first
  const codecChoice = await findSupportedVideoCodec(opts.format, width, height, bitrate, opts.fps);

  if (codecChoice && typeof VideoFrame !== 'undefined') {
    const startTs = performance.now();
    const isMp4 = opts.format === 'mp4';

    const mp4Target = new Mp4Target();
    const webmTarget = new WebmTarget();

    // Pre-encode audio first so we only declare an audio track when real encoded chunks exist
    const encodedAudioChunks: Array<{ chunk: EncodedAudioChunk; meta?: EncodedAudioChunkMetadata }> = [];
    let hasAudioTrack = false;
    if (mixedAudio && typeof AudioEncoder !== 'undefined') {
      opts.onProgress({
        phase: 'Preparando e codificando trilha de áudio...',
        percent: 4,
        currentFrame: 0,
        totalFrames,
        etaSeconds: 0,
        engine: 'WebCodecs + WebGL2',
      });
      const ok = await encodeAudioBufferWithWebCodecs(
        mixedAudio,
        isMp4 ? 'mp4a.40.2' : 'opus',
        (chunk, meta) => {
          encodedAudioChunks.push({ chunk, meta });
        }
      );
      hasAudioTrack = ok && encodedAudioChunks.length > 0;
    }

    let mp4Muxer: Mp4Muxer<Mp4Target> | null = null;
    let webmMuxer: WebmMuxer<WebmTarget> | null = null;

    if (isMp4) {
      mp4Muxer = new Mp4Muxer({
        target: mp4Target,
        video: {
          codec: codecChoice.muxerCodec === 'vp9' ? 'vp9' : 'avc',
          width,
          height,
        },
        ...(hasAudioTrack && mixedAudio
          ? {
              audio: {
                codec: 'aac',
                numberOfChannels: mixedAudio.numberOfChannels,
                sampleRate: mixedAudio.sampleRate,
              },
            }
          : {}),
        fastStart: 'in-memory',
      });
    } else {
      webmMuxer = new WebmMuxer({
        target: webmTarget,
        video: {
          codec: codecChoice.muxerCodec === 'V_VP8' ? 'V_VP8' : 'V_VP9',
          width,
          height,
          frameRate: opts.fps,
        },
        ...(hasAudioTrack && mixedAudio
          ? {
              audio: {
                codec: 'A_OPUS',
                numberOfChannels: mixedAudio.numberOfChannels,
                sampleRate: mixedAudio.sampleRate,
              },
            }
          : {}),
      });
    }

    let encoderFailed = false;
    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (mp4Muxer) mp4Muxer.addVideoChunk(chunk, meta);
        else if (webmMuxer) webmMuxer.addVideoChunk(chunk, meta);
      },
      error: (err) => {
        console.warn('VideoEncoder failure:', err);
        encoderFailed = true;
      },
    });

    videoEncoder.configure({
      codec: codecChoice.codec,
      width,
      height,
      bitrate,
      framerate: opts.fps,
    });

    try {
      const frameDurationUs = Math.round(1_000_000 / opts.fps);

      for (let f = 0; f < totalFrames; f++) {
        if (opts.signal.aborted || encoderFailed) {
          throw new Error(opts.signal.aborted ? 'Exportação cancelada.' : 'Erro no codificador');
        }

        const timeSec = f / opts.fps;

        // Seek active video clips precisely
        for (const clip of opts.clips) {
          if (clip.kind === 'video' && clip.assetId && timeSec >= clip.start && timeSec <= clip.start + clip.duration) {
            const el = mediaElements.get(clip.assetId);
            if (el instanceof HTMLVideoElement) {
              const offset = (timeSec - clip.start) * clip.speed;
              const target = clip.reversed
                ? clip.sourceStart + Math.max(0, clip.duration * clip.speed - offset)
                : clip.sourceStart + offset;
              await seekVideoElement(el, target);
            }
          }
        }

        compositor.renderFrame({
          width,
          height,
          time: timeSec,
          tracks: opts.tracks,
          clips: opts.clips,
          assets: opts.assets,
          mediaElements,
        });

        const frame = new VideoFrame(offscreen, {
          timestamp: f * frameDurationUs,
          duration: frameDurationUs,
        });
        videoEncoder.encode(frame, { keyFrame: f % (opts.fps * 2) === 0 });
        frame.close();

        // Keep UI responsive without blocking the browser tab
        while (videoEncoder.encodeQueueSize > 8) {
          await new Promise((r) => setTimeout(r, 8));
        }

        if (f % 3 === 0 || f === totalFrames - 1) {
          const elapsed = (performance.now() - startTs) / 1000;
          const rate = Math.max(0.1, (f + 1) / Math.max(0.05, elapsed));
          const eta = Math.max(0, (totalFrames - f - 1) / rate);
          opts.onProgress({
            phase: `Renderizando ${width}×${height} (${opts.resolution.toUpperCase()})`,
            percent: Math.round(6 + ((f + 1) / totalFrames) * 88),
            currentFrame: f + 1,
            totalFrames,
            etaSeconds: eta,
            engine: 'WebCodecs + WebGL2',
          });
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      await videoEncoder.flush();
      videoEncoder.close();

      if (hasAudioTrack && encodedAudioChunks.length > 0) {
        opts.onProgress({
          phase: 'Finalizando arquivo com áudio...',
          percent: 96,
          currentFrame: totalFrames,
          totalFrames,
          etaSeconds: 1,
          engine: 'WebCodecs + WebGL2',
        });
        for (const item of encodedAudioChunks) {
          if (mp4Muxer) mp4Muxer.addAudioChunk(item.chunk, item.meta);
          else if (webmMuxer) webmMuxer.addAudioChunk(item.chunk, item.meta);
        }
      }

      if (mp4Muxer) {
        mp4Muxer.finalize();
        compositor.dispose();
        return {
          blob: new Blob([mp4Target.buffer], { type: 'video/mp4' }),
          extension: 'mp4',
          engine: 'WebCodecs + WebGL2',
        };
      }
      if (webmMuxer) {
        webmMuxer.finalize();
        compositor.dispose();
        return {
          blob: new Blob([webmTarget.buffer], { type: 'video/webm' }),
          extension: 'webm',
          engine: 'WebCodecs + WebGL2',
        };
      }
    } catch (err) {
      try {
        videoEncoder.close();
      } catch {
        // ignore
      }
      if (opts.signal.aborted) {
        compositor.dispose();
        throw err;
      }
      console.warn('WebCodecs failed, falling back to MediaRecorder:', err);
    }
  }

  // Fallback real-time MediaRecorder (supports WebM VP9/VP8 + mixed AudioContext)
  opts.onProgress({
    phase: `Renderizando via MediaRecorder (${width}×${height})...`,
    percent: 10,
    currentFrame: 0,
    totalFrames,
    etaSeconds: safeDuration,
    engine: 'MediaRecorder + WebGL2',
  });

  const stream = offscreen.captureStream(opts.fps);
  let audioCtx: AudioContext | null = null;
  if (mixedAudio) {
    try {
      audioCtx = new AudioContext();
      const dest = audioCtx.createMediaStreamDestination();
      const src = audioCtx.createBufferSource();
      src.buffer = mixedAudio;
      src.connect(dest);
      src.start();
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch {
      // ignore if audio stream fails
    }
  }

  const mimeType =
    MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : 'video/webm';

  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: bitrate,
  });
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const donePromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  recorder.start(200);
  const startWall = performance.now();

  while (true) {
    if (opts.signal.aborted) {
      recorder.stop();
      if (audioCtx) void audioCtx.close();
      compositor.dispose();
      throw new Error('Exportação cancelada.');
    }
    const elapsed = (performance.now() - startWall) / 1000;
    const t = Math.min(safeDuration, elapsed);

    for (const clip of opts.clips) {
      if (clip.kind === 'video' && clip.assetId && t >= clip.start && t <= clip.start + clip.duration) {
        const el = mediaElements.get(clip.assetId);
        if (el instanceof HTMLVideoElement) {
          const offset = (t - clip.start) * clip.speed;
          el.currentTime = clip.reversed
            ? clip.sourceStart + Math.max(0, clip.duration * clip.speed - offset)
            : clip.sourceStart + offset;
        }
      }
    }

    compositor.renderFrame({
      width,
      height,
      time: t,
      tracks: opts.tracks,
      clips: opts.clips,
      assets: opts.assets,
      mediaElements,
    });

    const pct = Math.min(99, Math.round((t / safeDuration) * 100));
    opts.onProgress({
      phase: `Renderizando ${width}×${height} (${opts.resolution.toUpperCase()})`,
      percent: pct,
      currentFrame: Math.min(totalFrames, Math.round(t * opts.fps)),
      totalFrames,
      etaSeconds: Math.max(0, safeDuration - t),
      engine: 'MediaRecorder + WebGL2',
    });

    if (t >= safeDuration) break;
    await new Promise((r) => setTimeout(r, Math.max(10, Math.round(1000 / opts.fps))));
  }

  recorder.stop();
  const blob = await donePromise;
  if (audioCtx) void audioCtx.close();
  compositor.dispose();
  return { blob, extension: 'webm', engine: 'MediaRecorder + WebGL2' };
}
