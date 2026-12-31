import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { InspectorPanel } from './components/InspectorPanel';
import { LeftLibraryPanel } from './components/LeftLibraryPanel';
import { PreviewViewport } from './components/PreviewViewport';
import { SplashScreen } from './components/SplashScreen';
import { Timeline } from './components/Timeline';
import { TopBar } from './components/TopBar';
import { MultiTrackAudioEngine } from './lib/audioMixer';
import {
  BUILTIN_AUDIO_LIBRARY,
  audioAssetFromBuiltin,
  computeWaveformFromUrl,
  extractAudioForTranscription,
} from './lib/audioSynth';
import { bgSegmenter, type SegmenterState } from './lib/bgSegmenter';
import { WebGLVideoCompositor } from './lib/compositor';
import { TEXT_PRESETS } from './lib/effectsCatalog';
import { BUILTIN_MEDIA_ASSETS, createStarterProject } from './lib/sampleProject';
import { downloadTextFile, exportCaptionsToSrt, parseSrtFile } from './lib/srt';
import {
  createDefaultAudio,
  createDefaultBgRemoval,
  createDefaultColor,
  createDefaultTextStyle,
  createDefaultTransform,
  getExportDimensions,
  type AspectRatioId,
  type EditorProject,
  type EffectPresetId,
  type LeftTabId,
  type MediaAsset,
  type TimelineClip,
  type TrackType,
  type TransitionId,
} from './types/editor';

const STORAGE_KEY = 'tracy_edit_project_v1';
const LEGACY_STORAGE_KEY = 'cortelivre_project_v1';

function uid(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36).slice(-4)}`;
}

function loadInitialProject(): EditorProject {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as EditorProject;
      if (parsed && Array.isArray(parsed.tracks) && Array.isArray(parsed.clips)) {
        return parsed;
      }
    }
  } catch {
    // ignore invalid saved state
  }
  return createStarterProject();
}

function probeVideoMeta(src: string): Promise<{ duration: number; width: number; height: number; thumbnail?: string }> {
  return new Promise((resolve) => {
    const vid = document.createElement('video');
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'metadata';
    let done = false;
    const finish = (res: { duration: number; width: number; height: number; thumbnail?: string }) => {
      if (done) return;
      done = true;
      resolve(res);
    };
    vid.onerror = () => finish({ duration: 5, width: 1280, height: 720 });
    vid.onloadeddata = () => {
      const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 5;
      const w = vid.videoWidth || 1280;
      const h = vid.videoHeight || 720;
      vid.currentTime = Math.min(0.5, dur * 0.15);
      vid.onseeked = () => {
        try {
          const c = document.createElement('canvas');
          c.width = 240;
          c.height = Math.max(90, Math.round((h / w) * 240));
          const ctx = c.getContext('2d');
          ctx?.drawImage(vid, 0, 0, c.width, c.height);
          finish({ duration: dur, width: w, height: h, thumbnail: c.toDataURL('image/jpeg', 0.72) });
        } catch {
          finish({ duration: dur, width: w, height: h });
        }
      };
      setTimeout(() => finish({ duration: dur, width: w, height: h }), 600);
    };
    vid.src = src;
  });
}

function probeImageMeta(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 1280, height: img.naturalHeight || 720 });
    img.onerror = () => resolve({ width: 1280, height: 720 });
    img.src = src;
  });
}

export default function App() {
  const [project, setProject] = useState<EditorProject>(loadInitialProject);
  const [past, setPast] = useState<EditorProject[]>([]);
  const [future, setFuture] = useState<EditorProject[]>([]);
  const [assets, setAssets] = useState<Record<string, MediaAsset>>(() => {
    const init: Record<string, MediaAsset> = {};
    for (const a of BUILTIN_MEDIA_ASSETS) init[a.id] = a;
    return init;
  });

  const [activeTab, setActiveTab] = useState<LeftTabId>('media');
  const [selectedClipId, setSelectedClipId] = useState<string | null>('clip-ov-1');
  const [currentTime, setCurrentTime] = useState(1.2);
  const [isPlaying, setIsPlaying] = useState(false);
  const [zoomPxPerSec, setZoomPxPerSec] = useState(64);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [masterVolume, setMasterVolume] = useState(1);
  const [showCheckerboard, setShowCheckerboard] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [savedLabel, setSavedLabel] = useState<string | null>(null);
  const [draggedAsset, setDraggedAsset] = useState<MediaAsset | null>(null);
  const [bgSegmenterState, setBgSegmenterState] = useState<SegmenterState>('idle');
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptionError, setTranscriptionError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showSplash, setShowSplash] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const compositorRef = useRef<WebGLVideoCompositor | null>(null);
  const audioEngineRef = useRef<MultiTrackAudioEngine | null>(null);
  const mediaElementsRef = useRef<Map<string, HTMLVideoElement | HTMLImageElement>>(new Map());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const playheadRef = useRef(currentTime);
  playheadRef.current = currentTime;
  const projectRef = useRef(project);
  projectRef.current = project;
  const assetsRef = useRef(assets);
  assetsRef.current = assets;
  const lastCommittedRef = useRef<EditorProject>(project);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 2800);
  }, []);

  // Re-hydrate any built-in audio assets referenced by a reloaded localStorage project
  useEffect(() => {
    const missingBuiltinIds = new Set<string>();
    for (const c of projectRef.current.clips) {
      if (c.kind === 'audio' && c.assetId && !assetsRef.current[c.assetId]) {
        missingBuiltinIds.add(c.assetId);
      }
    }
    if (missingBuiltinIds.size === 0) return;
    let cancelled = false;
    void (async () => {
      for (const id of missingBuiltinIds) {
        const track = BUILTIN_AUDIO_LIBRARY.find((t) => t.id === id);
        if (!track) continue;
        const asset = await audioAssetFromBuiltin(track);
        if (!cancelled) {
          setAssets((prev) => (prev[asset.id] ? prev : { ...prev, [asset.id]: asset }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const totalDuration = useMemo(() => {
    let maxEnd = 8;
    for (const c of project.clips) {
      maxEnd = Math.max(maxEnd, c.start + c.duration);
    }
    return maxEnd;
  }, [project.clips]);

  const selectedClip = useMemo(
    () => project.clips.find((c) => c.id === selectedClipId) ?? null,
    [project.clips, selectedClipId]
  );

  const assetList = useMemo(() => Object.values(assets), [assets]);
  const imageAssets = useMemo(
    () => assetList.filter((a) => a.kind === 'image'),
    [assetList]
  );
  const captionClips = useMemo(
    () =>
      project.clips
        .filter((c) => c.kind === 'text')
        .sort((a, b) => a.start - b.start),
    [project.clips]
  );

  const pushHistory = useCallback((next: EditorProject) => {
    setPast((prev) => [...prev.slice(-29), projectRef.current]);
    setFuture([]);
    setProject(next);
    lastCommittedRef.current = next;
  }, []);

  const commitHistorySnapshot = useCallback(() => {
    if (lastCommittedRef.current !== projectRef.current) {
      setPast((prev) => [...prev.slice(-29), lastCommittedRef.current]);
      setFuture([]);
      lastCommittedRef.current = projectRef.current;
    }
  }, []);

  const handleUndo = useCallback(() => {
    setPast((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setFuture((f) => [projectRef.current, ...f.slice(0, 29)]);
      setProject(previous);
      lastCommittedRef.current = previous;
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setPast((p) => [...p.slice(-29), projectRef.current]);
      setProject(next);
      lastCommittedRef.current = next;
      return prev.slice(1);
    });
  }, []);

  // Initialize WebGL2 Compositor + Audio Engine once
  useEffect(() => {
    if (canvasRef.current && !compositorRef.current) {
      compositorRef.current = new WebGLVideoCompositor(canvasRef.current);
    }
    if (!audioEngineRef.current) {
      audioEngineRef.current = new MultiTrackAudioEngine();
    }
    return () => {
      compositorRef.current?.dispose();
      compositorRef.current = null;
      audioEngineRef.current?.dispose();
      audioEngineRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioEngineRef.current?.setMasterVolume(masterVolume);
  }, [masterVolume]);

  // Ensure DOM Image/Video elements stay cached for fast GPU texture uploads
  const renderOnce = useCallback(
    (timeOverride?: number) => {
      const comp = compositorRef.current;
      if (!comp) return;
      const p = projectRef.current;
      const { width, height } = getExportDimensions(p.aspectRatio, '720p');
      comp.renderFrame({
        width,
        height,
        time: timeOverride ?? playheadRef.current,
        tracks: p.tracks,
        clips: p.clips,
        assets: assetsRef.current,
        mediaElements: mediaElementsRef.current,
        selectedClipId,
        transparentBg: showCheckerboard,
      });
    },
    [selectedClipId, showCheckerboard]
  );

  useEffect(() => {
    const map = mediaElementsRef.current;
    for (const asset of Object.values(assets)) {
      if (asset.kind === 'audio' || map.has(asset.id)) continue;
      if (asset.kind === 'image') {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => renderOnce();
        img.src = asset.src;
        map.set(asset.id, img);
      } else {
        const vid = document.createElement('video');
        vid.crossOrigin = 'anonymous';
        vid.muted = true; // audio handled by MultiTrackAudioEngine for EQ & fades
        vid.playsInline = true;
        vid.preload = 'auto';
        vid.onloadeddata = () => renderOnce();
        vid.src = asset.src;
        map.set(asset.id, vid);
      }
    }
  }, [assets, renderOnce]);

  // Sync HTMLVideoElement positions when scrubbing / paused
  const syncVideoElements = useCallback(
    (timeSec: number, playing: boolean) => {
      const p = projectRef.current;
      for (const clip of p.clips) {
        if (clip.kind !== 'video' || !clip.assetId) continue;
        const el = mediaElementsRef.current.get(clip.assetId);
        if (!(el instanceof HTMLVideoElement)) continue;
        const active = timeSec >= clip.start && timeSec <= clip.start + clip.duration;
        if (active) {
          const target = Math.max(
            0,
            Math.min(Math.max(0, (el.duration || 100) - 0.05), clip.sourceStart + (timeSec - clip.start) * clip.speed)
          );
          if (playing) {
            el.playbackRate = Math.max(0.25, Math.min(4, clip.speed));
            if (Math.abs(el.currentTime - target) > 0.25) {
              try {
                el.currentTime = target;
              } catch {
                // ignore
              }
            }
            if (el.paused) void el.play().catch(() => {});
          } else {
            if (!el.paused) el.pause();
            if (Math.abs(el.currentTime - target) > 0.04) {
              try {
                el.currentTime = target;
              } catch {
                // ignore
              }
            }
          }
        } else if (!el.paused) {
          el.pause();
        }
      }
    },
    []
  );

  // Re-render canvas whenever state changes while paused
  useEffect(() => {
    if (!isPlaying) {
      syncVideoElements(currentTime, false);
      renderOnce(currentTime);
    }
  }, [currentTime, project, isPlaying, renderOnce, syncVideoElements]);

  // Main 60fps playback loop
  useEffect(() => {
    if (!isPlaying) {
      audioEngineRef.current?.stop();
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();
    void audioEngineRef.current?.startPlayback(
      playheadRef.current,
      projectRef.current.tracks,
      projectRef.current.clips,
      assetsRef.current
    );

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const nextTime = playheadRef.current + dt;
      if (nextTime >= totalDuration) {
        playheadRef.current = 0;
        setCurrentTime(0);
        setIsPlaying(false);
        syncVideoElements(0, false);
        renderOnce(0);
        return;
      }
      playheadRef.current = nextTime;
      setCurrentTime(nextTime);
      syncVideoElements(nextTime, true);
      renderOnce(nextTime);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      audioEngineRef.current?.stop();
      for (const el of mediaElementsRef.current.values()) {
        if (el instanceof HTMLVideoElement && !el.paused) el.pause();
      }
    };
  }, [isPlaying, totalDuration, renderOnce, syncVideoElements]);

  const handleSeek = useCallback((t: number) => {
    const clamped = Math.max(0, t);
    playheadRef.current = clamped;
    setCurrentTime(clamped);
    if (isPlaying) {
      void audioEngineRef.current?.startPlayback(
        clamped,
        projectRef.current.tracks,
        projectRef.current.clips,
        assetsRef.current
      );
    }
  }, [isPlaying]);

  // Save project locally
  const handleSaveProject = useCallback(() => {
    try {
      const toSave: EditorProject = { ...projectRef.current, updatedAt: Date.now() };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
      const now = new Date();
      setSavedLabel(`Salvo às ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
      showToast('Projeto salvo neste navegador.');
    } catch {
      showToast('Não foi possível salvar localmente.');
    }
  }, [showToast]);

  const handleResetProject = useCallback(() => {
    const starter = createStarterProject();
    pushHistory(starter);
    setSelectedClipId('clip-ov-1');
    setCurrentTime(1.2);
    localStorage.removeItem(STORAGE_KEY);
    showToast('Projeto de demonstração restaurado.');
  }, [pushHistory, showToast]);

  // Import media files
  const handleImportFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      for (const file of list) {
        const url = URL.createObjectURL(file);
        const isVideo = file.type.startsWith('video/');
        const isAudio = file.type.startsWith('audio/');
        const isImage = file.type.startsWith('image/');
        if (!isVideo && !isAudio && !isImage) continue;

        const id = uid('asset');
        if (isImage) {
          const meta = await probeImageMeta(url);
          const asset: MediaAsset = {
            id,
            name: file.name.replace(/\.[^.]+$/, ''),
            kind: 'image',
            src: url,
            duration: 5,
            width: meta.width,
            height: meta.height,
            thumbnail: url,
            file,
          };
          setAssets((prev) => ({ ...prev, [id]: asset }));
        } else if (isVideo) {
          const meta = await probeVideoMeta(url);
          let waveform: number[] | undefined;
          try {
            const wf = await computeWaveformFromUrl(url);
            waveform = wf.waveform;
          } catch {
            // silent video
          }
          const asset: MediaAsset = {
            id,
            name: file.name.replace(/\.[^.]+$/, ''),
            kind: 'video',
            src: url,
            duration: meta.duration,
            width: meta.width,
            height: meta.height,
            thumbnail: meta.thumbnail,
            waveform,
            file,
          };
          setAssets((prev) => ({ ...prev, [id]: asset }));
        } else {
          let duration = 8;
          let waveform: number[] = [];
          try {
            const wf = await computeWaveformFromUrl(url);
            duration = wf.duration;
            waveform = wf.waveform;
          } catch {
            // fallback
          }
          const asset: MediaAsset = {
            id,
            name: file.name.replace(/\.[^.]+$/, ''),
            kind: 'audio',
            src: url,
            duration,
            waveform,
            file,
          };
          setAssets((prev) => ({ ...prev, [id]: asset }));
        }
      }
      showToast(`${list.length} arquivo(s) importado(s).`);
    },
    [showToast]
  );

  // Add asset to compatible track
  const addAssetToTrack = useCallback(
    (asset: MediaAsset, trackId: string, startSec: number) => {
      setAssets((prev) => (prev[asset.id] ? prev : { ...prev, [asset.id]: asset }));
      const newClip: TimelineClip = {
        id: uid('clip'),
        trackId,
        assetId: asset.id,
        kind: asset.kind,
        name: asset.name,
        start: Math.max(0, startSec),
        duration: Math.max(0.5, asset.duration),
        sourceStart: 0,
        sourceDuration: asset.kind === 'image' ? 60 : Math.max(0.5, asset.duration),
        speed: 1,
        transform: createDefaultTransform(),
        color: createDefaultColor(),
        effect: 'none',
        effectIntensity: 0.75,
        bgRemoval: createDefaultBgRemoval(),
        audio: createDefaultAudio(),
        transitionIn: { type: 'none', duration: 0.5 },
        transitionOut: { type: 'none', duration: 0.5 },
        kenBurns: asset.kind === 'image',
      };
      pushHistory({
        ...projectRef.current,
        clips: [...projectRef.current.clips, newClip],
      });
      setSelectedClipId(newClip.id);
      showToast(`"${asset.name}" adicionado à timeline.`);
    },
    [pushHistory, showToast]
  );

  const handleAddAssetToTimeline = useCallback(
    (asset: MediaAsset) => {
      const p = projectRef.current;
      const desiredType: TrackType = asset.kind === 'audio' ? 'audio' : 'video';
      let track = p.tracks.find((t) => t.type === desiredType);
      if (!track && asset.kind !== 'audio') {
        track = p.tracks.find((t) => t.type === 'overlay');
      }
      if (!track) return;

      const existing = p.clips.filter((c) => c.trackId === track.id);
      const endOfTrack = existing.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
      addAssetToTrack(asset, track.id, asset.kind === 'audio' ? playheadRef.current : endOfTrack);
    },
    [addAssetToTrack]
  );

  const handleAddTextPreset = useCallback(
    (presetIndex: number) => {
      const preset = TEXT_PRESETS[presetIndex] ?? TEXT_PRESETS[0];
      const p = projectRef.current;
      const textTrack = p.tracks.find((t) => t.type === 'text');
      if (!textTrack) return;

      const newClip: TimelineClip = {
        id: uid('txt'),
        trackId: textTrack.id,
        kind: 'text',
        name: preset.label,
        start: playheadRef.current,
        duration: 3.5,
        sourceStart: 0,
        sourceDuration: 30,
        speed: 1,
        transform: { ...createDefaultTransform(), y: preset.y },
        color: createDefaultColor(),
        effect: 'none',
        effectIntensity: 1,
        bgRemoval: createDefaultBgRemoval(),
        audio: createDefaultAudio(),
        transitionIn: { type: 'none', duration: 0 },
        transitionOut: { type: 'none', duration: 0 },
        textStyle: {
          ...createDefaultTextStyle(preset.sample),
          fontSize: preset.fontSize,
          color: preset.color,
          bgColor: preset.bgColor,
          bgOpacity: preset.bgOpacity,
          outlineColor: preset.outlineColor,
          outlineWidth: preset.outlineWidth,
          animation: preset.animation,
          bold: preset.bold,
        },
      };
      pushHistory({
        ...p,
        clips: [...p.clips, newClip],
      });
      setSelectedClipId(newClip.id);
    },
    [pushHistory]
  );

  // Update clip helper
  const updateClipLive = useCallback((clipId: string, updater: (c: TimelineClip) => TimelineClip) => {
    setProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => (c.id === clipId ? updater(c) : c)),
    }));
  }, []);

  const handleSplitAtPlayhead = useCallback(() => {
    const p = projectRef.current;
    const t = playheadRef.current;
    const target =
      (selectedClipId && p.clips.find((c) => c.id === selectedClipId && t > c.start + 0.15 && t < c.start + c.duration - 0.15)) ||
      p.clips.find((c) => t > c.start + 0.15 && t < c.start + c.duration - 0.15);

    if (!target) {
      showToast('Posicione a agulha sobre um clipe para dividir.');
      return;
    }

    const leftDur = t - target.start;
    const rightDur = target.duration - leftDur;
    const leftClip: TimelineClip = { ...target, duration: leftDur };
    const rightClip: TimelineClip = {
      ...target,
      id: uid(target.kind),
      start: t,
      duration: rightDur,
      sourceStart: target.sourceStart + leftDur * target.speed,
      transitionIn: { type: 'none', duration: 0 },
    };

    pushHistory({
      ...p,
      clips: p.clips.flatMap((c) => (c.id === target.id ? [leftClip, rightClip] : [c])),
    });
    setSelectedClipId(rightClip.id);
    showToast('Clipe dividido.');
  }, [selectedClipId, pushHistory, showToast]);

  const handleDeleteClip = useCallback(
    (clipId: string) => {
      const p = projectRef.current;
      pushHistory({
        ...p,
        clips: p.clips.filter((c) => c.id !== clipId),
      });
      if (selectedClipId === clipId) setSelectedClipId(null);
    },
    [pushHistory, selectedClipId]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedClipId) return;
    const p = projectRef.current;
    const orig = p.clips.find((c) => c.id === selectedClipId);
    if (!orig) return;
    const copy: TimelineClip = {
      ...orig,
      id: uid(orig.kind),
      start: orig.start + orig.duration + 0.1,
    };
    pushHistory({ ...p, clips: [...p.clips, copy] });
    setSelectedClipId(copy.id);
  }, [selectedClipId, pushHistory]);

  const handleAddTrack = useCallback(
    (type: TrackType) => {
      const p = projectRef.current;
      const count = p.tracks.filter((t) => t.type === type).length + 1;
      const names: Record<TrackType, string> = {
        text: `Legendas ${count}`,
        overlay: `Sobreposição ${count}`,
        video: `Vídeo ${count}`,
        audio: `Áudio ${count}`,
      };
      const newTrack = {
        id: uid('track'),
        name: names[type],
        type,
        muted: false,
        hidden: false,
        locked: false,
        height: type === 'video' || type === 'overlay' ? 58 : 48,
      };
      const nextTracks =
        type === 'audio' ? [...p.tracks, newTrack] : [newTrack, ...p.tracks];
      pushHistory({ ...p, tracks: nextTracks });
    },
    [pushHistory]
  );

  const handleToggleTrackFlag = useCallback(
    (trackId: string, flag: 'muted' | 'hidden' | 'locked') => {
      pushHistory({
        ...projectRef.current,
        tracks: projectRef.current.tracks.map((t) =>
          t.id === trackId ? { ...t, [flag]: !t[flag] } : t
        ),
      });
    },
    [pushHistory]
  );

  const handleMoveClip = useCallback((clipId: string, newStart: number, newTrackId?: string) => {
    setProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) =>
        c.id === clipId
          ? { ...c, start: Math.max(0, newStart), trackId: newTrackId ?? c.trackId }
          : c
      ),
    }));
  }, []);

  const handleTrimClip = useCallback((clipId: string, edge: 'left' | 'right', deltaSec: number) => {
    setProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => {
        if (c.id !== clipId) return c;
        if (edge === 'left') {
          const maxShift = c.duration - 0.25;
          const clampedDelta = Math.max(-c.start, Math.min(maxShift, deltaSec));
          const newSourceStart = Math.max(0, c.sourceStart + clampedDelta * c.speed);
          return {
            ...c,
            start: c.start + clampedDelta,
            duration: c.duration - clampedDelta,
            sourceStart: newSourceStart,
          };
        }
        const maxDur = c.kind === 'image' || c.kind === 'text' ? 120 : Math.max(0.25, (c.sourceDuration - c.sourceStart) / c.speed);
        const newDur = Math.max(0.25, Math.min(maxDur, c.duration + deltaSec));
        return { ...c, duration: newDur };
      }),
    }));
  }, []);

  const handleEnsureSegmenter = useCallback(() => {
    setBgSegmenterState('loading');
    void bgSegmenter.ensureLoaded().then((st) => {
      setBgSegmenterState(st);
      renderOnce();
    });
  }, [renderOnce]);

  // Real Gemini Auto-Captions
  const handleGenerateAutoCaptions = useCallback(
    async (language: string) => {
      setTranscriptionError(null);
      const p = projectRef.current;
      const targetClip =
        (selectedClipId
          ? p.clips.find(
              (c) =>
                c.id === selectedClipId &&
                (c.kind === 'video' || c.kind === 'audio') &&
                c.assetId
            )
          : null) ??
        p.clips.find((c) => (c.kind === 'video' || c.kind === 'audio') && c.assetId);

      if (!targetClip || !targetClip.assetId) {
        setTranscriptionError(
          'Adicione ou selecione um clipe de vídeo ou áudio na timeline para transcrever.'
        );
        return;
      }

      const asset = assetsRef.current[targetClip.assetId];
      if (!asset) {
        setTranscriptionError('Mídia do clipe não encontrada.');
        return;
      }

      setIsTranscribing(true);
      try {
        const audio = await extractAudioForTranscription(
          asset.src,
          targetClip.sourceStart,
          targetClip.duration * targetClip.speed
        );

        const resp = await fetch('/api/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: audio.base64,
            mimeType: audio.mimeType,
            duration: targetClip.duration,
            language,
            maxCharsPerLine: 36,
          }),
        });

        const data = (await resp.json()) as {
          error?: string;
          message?: string;
          segments?: Array<{ start: number; end: number; text: string }>;
        };

        if (!resp.ok) {
          throw new Error(data.error || 'Falha ao transcrever o áudio.');
        }

        const segments = data.segments ?? [];
        if (segments.length === 0) {
          setTranscriptionError(
            data.message || 'Nenhuma fala clara foi detectada neste clipe.'
          );
          return;
        }

        const textTrack = p.tracks.find((t) => t.type === 'text');
        if (!textTrack) return;

        const newClips: TimelineClip[] = segments.map((seg) => ({
          id: uid('cap'),
          trackId: textTrack.id,
          kind: 'text',
          name: 'Legenda Auto',
          start: targetClip.start + seg.start,
          duration: Math.max(0.4, seg.end - seg.start),
          sourceStart: 0,
          sourceDuration: 10,
          speed: 1,
          transform: { ...createDefaultTransform(), y: 0.36 },
          color: createDefaultColor(),
          effect: 'none',
          effectIntensity: 1,
          bgRemoval: createDefaultBgRemoval(),
          audio: createDefaultAudio(),
          transitionIn: { type: 'none', duration: 0 },
          transitionOut: { type: 'none', duration: 0 },
          textStyle: {
            ...createDefaultTextStyle(seg.text),
            fontSize: 42,
            bgColor: '#090C12',
            bgOpacity: 0.72,
            animation: 'fade',
          },
        }));

        pushHistory({
          ...projectRef.current,
          clips: [...projectRef.current.clips, ...newClips],
        });
        showToast(`${newClips.length} legendas automáticas criadas.`);
      } catch (err) {
        setTranscriptionError(
          err instanceof Error ? err.message : 'Erro ao gerar legendas automáticas.'
        );
      } finally {
        setIsTranscribing(false);
      }
    },
    [selectedClipId, pushHistory, showToast]
  );

  const handleImportSrt = useCallback(
    async (file: File) => {
      const text = await file.text();
      const items = parseSrtFile(text);
      if (items.length === 0) {
        setTranscriptionError('Arquivo SRT inválido ou vazio.');
        return;
      }
      const p = projectRef.current;
      const textTrack = p.tracks.find((t) => t.type === 'text');
      if (!textTrack) return;

      const added: TimelineClip[] = items.map((it) => ({
        id: uid('srt'),
        trackId: textTrack.id,
        kind: 'text',
        name: 'Legenda SRT',
        start: it.start,
        duration: Math.max(0.35, it.end - it.start),
        sourceStart: 0,
        sourceDuration: 10,
        speed: 1,
        transform: { ...createDefaultTransform(), y: 0.36 },
        color: createDefaultColor(),
        effect: 'none',
        effectIntensity: 1,
        bgRemoval: createDefaultBgRemoval(),
        audio: createDefaultAudio(),
        transitionIn: { type: 'none', duration: 0 },
        transitionOut: { type: 'none', duration: 0 },
        textStyle: {
          ...createDefaultTextStyle(it.text),
          fontSize: 42,
          bgColor: '#090C12',
          bgOpacity: 0.72,
          animation: 'fade',
        },
      }));
      pushHistory({ ...p, clips: [...p.clips, ...added] });
      showToast(`${added.length} legendas importadas.`);
    },
    [pushHistory, showToast]
  );

  const handleExportSrt = useCallback(() => {
    const srt = exportCaptionsToSrt(projectRef.current.clips);
    if (!srt) return;
    downloadTextFile(`${projectRef.current.name || 'legendas'}.srt`, srt);
    showToast('Arquivo .SRT baixado.');
  }, [showToast]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showSplash) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
      } else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedClipId) {
          e.preventDefault();
          handleDeleteClip(selectedClipId);
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSeek(playheadRef.current - 1 / projectRef.current.fps);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSeek(playheadRef.current + 1 / projectRef.current.fps);
      } else if (e.key === 'Home') {
        e.preventDefault();
        handleSeek(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        handleSeek(totalDuration);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleSplitAtPlayhead,
    handleDeleteClip,
    handleSeek,
    selectedClipId,
    totalDuration,
    showSplash,
  ]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0E1014] text-[#F1F5F9] overflow-hidden">
      <TopBar
        projectName={project.name}
        onRenameProject={(name) => setProject((p) => ({ ...p, name }))}
        aspectRatio={project.aspectRatio}
        onChangeAspectRatio={(ar: AspectRatioId) =>
          pushHistory({ ...projectRef.current, aspectRatio: ar })
        }
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSaveProject={handleSaveProject}
        onResetProject={handleResetProject}
        onOpenExport={() => {
          setIsPlaying(false);
          setExportOpen(true);
        }}
        savedLabel={savedLabel}
        onOpenImport={() => fileInputRef.current?.click()}
      />

      {/* Main Studio Workspace */}
      <main className="flex-1 min-h-0 flex overflow-hidden">
        <LeftLibraryPanel
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          assets={assetList}
          onImportFiles={(f) => void handleImportFiles(f)}
          onAddAssetToTimeline={handleAddAssetToTimeline}
          onDragAssetStart={setDraggedAsset}
          onAddTextPreset={handleAddTextPreset}
          selectedClip={selectedClip}
          onApplyEffect={(effect: EffectPresetId) => {
            if (!selectedClipId) return;
            updateClipLive(selectedClipId, (c) => ({ ...c, effect }));
          }}
          onSetEffectIntensity={(val) => {
            if (!selectedClipId) return;
            updateClipLive(selectedClipId, (c) => ({ ...c, effectIntensity: val }));
          }}
          onApplyTransition={(side, type: TransitionId, duration) => {
            if (!selectedClipId) return;
            updateClipLive(selectedClipId, (c) =>
              side === 'in'
                ? { ...c, transitionIn: { type, duration } }
                : { ...c, transitionOut: { type, duration } }
            );
          }}
          onUpdateBgRemoval={(patch) => {
            if (!selectedClipId) return;
            updateClipLive(selectedClipId, (c) => ({
              ...c,
              bgRemoval: { ...c.bgRemoval, ...patch },
            }));
          }}
          bgSegmenterState={bgSegmenterState}
          onEnsureSegmenter={handleEnsureSegmenter}
          captionClips={captionClips}
          onGenerateAutoCaptions={handleGenerateAutoCaptions}
          isTranscribing={isTranscribing}
          transcriptionError={transcriptionError}
          onImportSrt={(file) => void handleImportSrt(file)}
          onExportSrt={handleExportSrt}
          onUpdateClipText={(id, text) =>
            updateClipLive(id, (c) => ({
              ...c,
              textStyle: c.textStyle ? { ...c.textStyle, text } : c.textStyle,
            }))
          }
          onDeleteClip={handleDeleteClip}
          onSeek={handleSeek}
          onSelectClip={setSelectedClipId}
          imageAssets={imageAssets}
          fileInputRef={fileInputRef}
        />

        <PreviewViewport
          canvasRef={canvasRef}
          aspectRatio={project.aspectRatio}
          currentTime={currentTime}
          totalDuration={totalDuration}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying((v) => !v)}
          onSeek={handleSeek}
          masterVolume={masterVolume}
          onChangeMasterVolume={setMasterVolume}
          fps={project.fps}
          selectedClip={selectedClip}
          onDragClipOffset={(clipId, dx, dy) =>
            updateClipLive(clipId, (c) => ({
              ...c,
              transform: {
                ...c.transform,
                x: Math.max(-1.2, Math.min(1.2, c.transform.x + dx)),
                y: Math.max(-1.2, Math.min(1.2, c.transform.y + dy)),
              },
            }))
          }
          showCheckerboard={showCheckerboard}
          onToggleCheckerboard={() => setShowCheckerboard((v) => !v)}
        />

        <InspectorPanel
          clip={selectedClip}
          onUpdateClip={updateClipLive}
          onDeleteClip={handleDeleteClip}
          onOpenBackgroundTab={() => setActiveTab('background')}
        />
      </main>

      <Timeline
        tracks={project.tracks}
        clips={project.clips}
        assets={assets}
        currentTime={currentTime}
        totalDuration={totalDuration}
        selectedClipId={selectedClipId}
        zoomPxPerSec={zoomPxPerSec}
        snapEnabled={snapEnabled}
        onChangeZoom={setZoomPxPerSec}
        onToggleSnap={() => setSnapEnabled((v) => !v)}
        onSeek={handleSeek}
        onSelectClip={setSelectedClipId}
        onSplitAtPlayhead={handleSplitAtPlayhead}
        onDeleteSelected={() => selectedClipId && handleDeleteClip(selectedClipId)}
        onDuplicateSelected={handleDuplicateSelected}
        onAddTrack={handleAddTrack}
        onToggleTrackFlag={handleToggleTrackFlag}
        onMoveClip={handleMoveClip}
        onTrimClip={handleTrimClip}
        onCommitHistory={commitHistorySnapshot}
        draggedAsset={draggedAsset}
        onDropAssetAt={addAssetToTrack}
        onClearDraggedAsset={() => setDraggedAsset(null)}
      />

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        projectName={project.name}
        aspectRatio={project.aspectRatio}
        defaultFps={project.fps}
        tracks={project.tracks}
        clips={project.clips}
        assets={assets}
        totalDuration={totalDuration}
        onExportSrt={handleExportSrt}
        hasCaptions={captionClips.length > 0}
      />

      {/* Non-blocking subtle studio toast */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-md bg-[#1D2430] border border-[#00C8B3]/50 text-[12px] font-medium text-white shadow-xl pointer-events-none">
          {toast}
        </div>
      )}

      {/* Animated Tracy Edit Splash Screen with Startup Sound */}
      {showSplash && <SplashScreen onFinish={() => setShowSplash(false)} />}
    </div>
  );
}
