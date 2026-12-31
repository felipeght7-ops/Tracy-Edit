import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Captions,
  Eraser,
  Film,
  Layers,
  Music,
  RectangleHorizontal,
  Save,
  SlidersHorizontal,
  Sparkles,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { ExportModal } from './components/ExportModal';
import { HomeScreen } from './components/HomeScreen';
import { InspectorPanel } from './components/InspectorPanel';
import { LeftLibraryPanel } from './components/LeftLibraryPanel';
import { PhotoEditor } from './components/PhotoEditor';
import { PreviewViewport } from './components/PreviewViewport';
import { SplashScreen } from './components/SplashScreen';
import { Timeline } from './components/Timeline';
import { TopBar } from './components/TopBar';
import { TracyAssistant, type TracyAction } from './components/TracyAssistant';
import {
  clearAllSavedProjects,
  deleteProjectFromStore,
  duplicateProjectInStore,
  listSavedProjects,
  loadProjectFromStore,
  loadStudioSettings,
  renameProjectInStore,
  saveProjectToStore,
  saveStudioSettings,
  type SavedProjectMeta,
  type StudioSettings,
} from './lib/projectStore';
import { MultiTrackAudioEngine } from './lib/audioMixer';
import { autoMixProjectAudio, detectSpeechSegments } from './lib/audioTools';
import {
  BUILTIN_AUDIO_LIBRARY,
  audioAssetFromBuiltin,
  computeWaveformFromUrl,
  extractAudioForTranscription,
} from './lib/audioSynth';
import { bgSegmenter, type SegmenterState } from './lib/bgSegmenter';
import { WebGLVideoCompositor } from './lib/compositor';
import { TEXT_PRESETS, TRANSITIONS_CATALOG } from './lib/effectsCatalog';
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

const STORAGE_KEY = 'tracy_edit_project_v2';

function uid(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36).slice(-4)}`;
}

function loadInitialProject(): EditorProject {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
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
    vid.defaultMuted = true;
    vid.playsInline = true;
    vid.setAttribute('playsinline', '');
    vid.setAttribute('webkit-playsinline', '');
    vid.preload = 'auto';

    let done = false;
    let fallbackTimer = 0;
    let seekTimer = 0;
    let bestDur = 5;
    let bestW = 1280;
    let bestH = 720;

    const cleanup = () => {
      window.clearTimeout(fallbackTimer);
      window.clearTimeout(seekTimer);
      vid.onloadedmetadata = null;
      vid.onloadeddata = null;
      vid.onseeked = null;
      vid.onerror = null;
      try {
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      } catch {
        // ignore
      }
    };

    const finish = (res: { duration: number; width: number; height: number; thumbnail?: string }) => {
      if (done) return;
      done = true;
      cleanup();
      resolve(res);
    };

    const captureThumb = () => {
      try {
        const c = document.createElement('canvas');
        const w = vid.videoWidth || bestW || 1280;
        const h = vid.videoHeight || bestH || 720;
        c.width = 240;
        c.height = Math.max(90, Math.round((h / w) * 240));
        const ctx = c.getContext('2d');
        ctx?.drawImage(vid, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', 0.72);
      } catch {
        return undefined;
      }
    };

    // Hard safety timeout so importing NEVER hangs on iPhone/Android
    fallbackTimer = window.setTimeout(() => {
      finish({ duration: bestDur, width: bestW, height: bestH, thumbnail: captureThumb() });
    }, 3500);

    vid.onerror = () => finish({ duration: bestDur, width: bestW, height: bestH });

    vid.onloadedmetadata = () => {
      if (Number.isFinite(vid.duration) && vid.duration > 0) bestDur = vid.duration;
      if (vid.videoWidth > 0) bestW = vid.videoWidth;
      if (vid.videoHeight > 0) bestH = vid.videoHeight;
      try {
        vid.currentTime = Math.min(0.2, Math.max(0.001, bestDur * 0.08));
      } catch {
        // ignore
      }
    };

    vid.onloadeddata = () => {
      if (Number.isFinite(vid.duration) && vid.duration > 0) bestDur = vid.duration;
      if (vid.videoWidth > 0) bestW = vid.videoWidth;
      if (vid.videoHeight > 0) bestH = vid.videoHeight;
      const thumb = captureThumb();
      if (thumb && vid.currentTime > 0) {
        finish({ duration: bestDur, width: bestW, height: bestH, thumbnail: thumb });
        return;
      }
      seekTimer = window.setTimeout(() => {
        finish({ duration: bestDur, width: bestW, height: bestH, thumbnail: captureThumb() });
      }, 700);
    };

    vid.onseeked = () => {
      finish({ duration: bestDur, width: bestW, height: bestH, thumbnail: captureThumb() });
    };

    vid.src = src;
    try {
      vid.load();
    } catch {
      // ignore
    }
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
  const [assets, setAssets] = useState<Record<string, MediaAsset>>({});

  const [activeTab, setActiveTab] = useState<LeftTabId>('media');
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [zoomPxPerSec, setZoomPxPerSec] = useState(64);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [masterVolume, setMasterVolume] = useState(1);
  const [showCheckerboard, setShowCheckerboard] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [savedLabel, setSavedLabel] = useState<string | null>(null);
  const [draggedAsset, setDraggedAsset] = useState<MediaAsset | null>(null);
  const [draggedTransition, setDraggedTransition] = useState<{
    type: TransitionId;
    duration: number;
  } | null>(null);
  const [bgSegmenterState, setBgSegmenterState] = useState<SegmenterState>('idle');
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptionError, setTranscriptionError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showSplash, setShowSplash] = useState(true);
  const [appView, setAppView] = useState<'home' | 'editor' | 'photo'>('home');
  const [savedProjects, setSavedProjects] = useState<SavedProjectMeta[]>(() => listSavedProjects());
  const [studioSettings, setStudioSettings] = useState<StudioSettings>(() => loadStudioSettings());
  const [mobileSheet, setMobileSheet] = useState<LeftTabId | 'inspector' | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const compositorRef = useRef<WebGLVideoCompositor | null>(null);
  const audioEngineRef = useRef<MultiTrackAudioEngine | null>(null);
  const mediaElementsRef = useRef<Map<string, HTMLVideoElement | HTMLImageElement>>(new Map());
  const hiddenMediaHostRef = useRef<HTMLDivElement | null>(null);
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

  // Initialize Audio Engine once across all views
  useEffect(() => {
    if (!audioEngineRef.current) {
      audioEngineRef.current = new MultiTrackAudioEngine();
    }
    return () => {
      audioEngineRef.current?.dispose();
      audioEngineRef.current = null;
    };
  }, []);

  // Ensure DOM Image/Video elements stay cached for fast GPU texture uploads
  const renderOnce = useCallback(
    (timeOverride?: number) => {
      if (!compositorRef.current && canvasRef.current) {
        compositorRef.current = new WebGLVideoCompositor(canvasRef.current);
      }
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

  // Initialize / dispose WebGL2 Compositor ONLY when the editor canvas mounts or unmounts
  useEffect(() => {
    if (appView !== 'editor') return;
    if (canvasRef.current && !compositorRef.current) {
      compositorRef.current = new WebGLVideoCompositor(canvasRef.current);
    }
    return () => {
      compositorRef.current?.dispose();
      compositorRef.current = null;
    };
  }, [appView]);

  useEffect(() => {
    audioEngineRef.current?.setMasterVolume(masterVolume);
  }, [masterVolume]);

  useEffect(() => {
    if (appView !== 'editor') return;
    const map = mediaElementsRef.current;
    const host = hiddenMediaHostRef.current;
    for (const asset of Object.values(assets)) {
      if (asset.kind === 'audio') continue;
      const existing = map.get(asset.id);
      if (existing) {
        // Re-attach pooled <video> element after returning from Home/Photo so mobile browsers keep decoding frames
        if (existing instanceof HTMLVideoElement && host && !host.contains(existing)) {
          host.appendChild(existing);
        }
        continue;
      }
      const isRemote = /^https?:\/\//i.test(asset.src) && !asset.src.startsWith(window.location.origin);
      if (asset.kind === 'image') {
        const img = new Image();
        if (isRemote) img.crossOrigin = 'anonymous';
        img.onload = () => renderOnce();
        img.src = asset.src;
        map.set(asset.id, img);
      } else {
        const vid = document.createElement('video');
        if (isRemote) vid.crossOrigin = 'anonymous';
        vid.muted = true; // audio handled by MultiTrackAudioEngine for EQ & fades
        vid.defaultMuted = true;
        vid.playsInline = true;
        vid.setAttribute('playsinline', '');
        vid.setAttribute('webkit-playsinline', '');
        vid.preload = 'auto';
        vid.style.width = '1px';
        vid.style.height = '1px';
        vid.onloadedmetadata = () => {
          // Force iOS Safari & Chrome Mobile to decode the very first frame immediately
          if (vid.currentTime === 0 && Number.isFinite(vid.duration) && vid.duration > 0) {
            try {
              vid.currentTime = Math.min(0.05, vid.duration * 0.01);
            } catch {
              // ignore
            }
          }
          renderOnce();
        };
        vid.onloadeddata = () => renderOnce();
        vid.oncanplay = () => renderOnce();
        vid.onseeked = () => renderOnce();
        vid.src = asset.src;
        if (host && !host.contains(vid)) {
          host.appendChild(vid);
        }
        try {
          vid.load();
        } catch {
          // ignore
        }
        map.set(asset.id, vid);
      }
    }
    renderOnce();
  }, [assets, renderOnce, appView]);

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
          const offset = (timeSec - clip.start) * clip.speed;
          const mappedOffset = clip.reversed
            ? Math.max(0, clip.duration * clip.speed - offset)
            : offset;
          const target = Math.max(
            0,
            Math.min(Math.max(0, (el.duration || 100) - 0.05), clip.sourceStart + mappedOffset)
          );
          if (playing && !clip.reversed) {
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

  // Save project locally into multi-project store
  const persistCurrentProject = useCallback((silent = false) => {
    const p = projectRef.current;
    const firstVisual = p.clips.find((c) => (c.kind === 'video' || c.kind === 'image') && c.assetId);
    const thumb = firstVisual?.assetId ? assetsRef.current[firstVisual.assetId]?.thumbnail : undefined;
    saveProjectToStore(p, thumb);
    setSavedProjects(listSavedProjects());
    const now = new Date();
    setSavedLabel(`Salvo às ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
    if (!silent) showToast('Projeto salvo!');
  }, [showToast]);

  const handleSaveProject = useCallback(() => {
    persistCurrentProject(false);
  }, [persistCurrentProject]);

  // Debounced auto-save when project has clips
  useEffect(() => {
    if (!studioSettings.autoSave || appView !== 'editor' || project.clips.length === 0) return;
    const timer = window.setTimeout(() => {
      persistCurrentProject(true);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [project, studioSettings.autoSave, appView, persistCurrentProject]);

  const handleCreateFreshProject = useCallback(
    (ratio?: AspectRatioId, fps?: 24 | 30 | 60, name?: string) => {
      const base = createStarterProject();
      const uniqueId = `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const fresh: EditorProject = {
        ...base,
        id: uniqueId,
        name: name || 'Novo Projeto',
        aspectRatio: ratio || studioSettings.defaultAspectRatio,
        fps: fps || studioSettings.defaultFps,
        updatedAt: Date.now(),
      };
      for (const el of mediaElementsRef.current.values()) {
        if (el instanceof HTMLVideoElement) {
          try {
            el.pause();
            el.removeAttribute('src');
            el.load();
          } catch {
            // ignore
          }
        }
        el.remove();
      }
      mediaElementsRef.current.clear();
      setAssets({});
      assetsRef.current = {};
      setPast([]);
      setFuture([]);
      setProject(fresh);
      projectRef.current = fresh;
      lastCommittedRef.current = fresh;
      setSelectedClipId(null);
      setCurrentTime(0);
      setIsPlaying(false);
      setSavedLabel(null);
    },
    [studioSettings.defaultAspectRatio, studioSettings.defaultFps]
  );

  const handleResetProject = useCallback(() => {
    handleCreateFreshProject(studioSettings.defaultAspectRatio, studioSettings.defaultFps);
    showToast('Novo projeto em branco criado.');
  }, [handleCreateFreshProject, studioSettings.defaultAspectRatio, studioSettings.defaultFps, showToast]);

  const handleOpenSavedProject = useCallback(
    (id: string) => {
      const loaded = loadProjectFromStore(id);
      if (!loaded) {
        showToast('Projeto não encontrado.');
        return;
      }
      setProject(loaded);
      projectRef.current = loaded;
      lastCommittedRef.current = loaded;
      setPast([]);
      setFuture([]);
      setSelectedClipId(null);
      setCurrentTime(0);
      setIsPlaying(false);
      setAppView('editor');
      showToast(`"${loaded.name}" aberto!`);
    },
    [showToast]
  );

  const handleDuplicateSavedProject = useCallback(
    (id: string) => {
      const copy = duplicateProjectInStore(id);
      if (copy) {
        setSavedProjects(listSavedProjects());
        showToast(`"${copy.name}" duplicado.`);
      }
    },
    [showToast]
  );

  const handleRenameSavedProject = useCallback((id: string, name: string) => {
    renameProjectInStore(id, name);
    setSavedProjects(listSavedProjects());
    if (projectRef.current.id === id) {
      setProject((p) => ({ ...p, name }));
    }
  }, []);

  const handleDeleteSavedProject = useCallback(
    (id: string) => {
      deleteProjectFromStore(id);
      setSavedProjects(listSavedProjects());
      showToast('Projeto excluído.');
    },
    [showToast]
  );

  // Import media files and place them directly on the timeline ready to edit
  const handleImportFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      let workingProject = projectRef.current;
      let addedCount = 0;
      let firstAddedClip: TimelineClip | null = null;
      const hadClipsBefore = workingProject.clips.length > 0;
      const videoWaveJobs: Array<{ id: string; url: string }> = [];

      const queueAssetToWorkingTimeline = (asset: MediaAsset) => {
        const desiredType: TrackType = asset.kind === 'audio' ? 'audio' : 'video';
        let track = workingProject.tracks.find((t) => t.type === desiredType);
        if (!track && asset.kind !== 'audio') {
          track = workingProject.tracks.find((t) => t.type === 'overlay');
        }
        if (!track) return;

        const existing = workingProject.clips.filter((c) => c.trackId === track!.id);
        const endOfTrack = existing.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
        const startSec =
          asset.kind === 'audio'
            ? existing.length === 0
              ? playheadRef.current
              : endOfTrack
            : endOfTrack;

        const newClip: TimelineClip = {
          id: uid('clip'),
          trackId: track.id,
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

        workingProject = {
          ...workingProject,
          clips: [...workingProject.clips, newClip],
        };
        if (!firstAddedClip) firstAddedClip = newClip;
        addedCount += 1;
      };

      const nextAssetsMap: Record<string, MediaAsset> = { ...assetsRef.current };
      let addedAnyUnsupported = false;

      for (const file of list) {
        const url = URL.createObjectURL(file);
        const mime = (file.type || '').toLowerCase();
        const ext = file.name.toLowerCase();
        const isVideo =
          mime.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(ext);
        const isAudio =
          mime.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|aac|flac|opus)$/i.test(ext);
        const isImage =
          mime.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|heic|bmp)$/i.test(ext);
        if (!isVideo && !isAudio && !isImage) {
          addedAnyUnsupported = true;
          continue;
        }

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
          nextAssetsMap[id] = asset;
          assetsRef.current = nextAssetsMap;
          setAssets((prev) => ({ ...prev, [id]: asset }));
          queueAssetToWorkingTimeline(asset);
        } else if (isVideo) {
          const meta = await probeVideoMeta(url);
          const asset: MediaAsset = {
            id,
            name: file.name.replace(/\.[^.]+$/, ''),
            kind: 'video',
            src: url,
            duration: meta.duration,
            width: meta.width,
            height: meta.height,
            thumbnail: meta.thumbnail,
            file,
          };
          nextAssetsMap[id] = asset;
          assetsRef.current = nextAssetsMap;
          setAssets((prev) => ({ ...prev, [id]: asset }));
          queueAssetToWorkingTimeline(asset);
          videoWaveJobs.push({ id, url });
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
          nextAssetsMap[id] = asset;
          assetsRef.current = nextAssetsMap;
          setAssets((prev) => ({ ...prev, [id]: asset }));
          queueAssetToWorkingTimeline(asset);
        }
      }

      if (addedCount > 0) {
        pushHistory(workingProject);
        projectRef.current = workingProject;
        if (firstAddedClip) {
          const chosen: TimelineClip = firstAddedClip;
          setSelectedClipId(chosen.id);
          if (!hadClipsBefore) {
            playheadRef.current = chosen.start;
            setCurrentTime(chosen.start);
          }
        }
        // Close mobile library sheet so the user immediately sees the clip ready on the timeline
        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
          setMobileSheet(null);
        }
        showToast(
          addedCount === 1
            ? 'Mídia adicionada na linha do tempo!'
            : `${addedCount} arquivos adicionados na linha do tempo!`
        );
      } else if (addedAnyUnsupported) {
        showToast('Formato não suportado. Envie MP4, MOV, WebM, JPG, PNG ou MP3.');
      }

      // Compute video waveforms asynchronously so importing feels instant on phones
      for (const job of videoWaveJobs) {
        void computeWaveformFromUrl(job.url)
          .then((wf) => {
            setAssets((prev) => {
              const cur = prev[job.id];
              if (!cur) return prev;
              return { ...prev, [job.id]: { ...cur, waveform: wf.waveform } };
            });
          })
          .catch(() => {
            // silent video
          });
      }
    },
    [pushHistory, showToast]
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

  // Delete a single media asset from the library and remove only clips that reference it
  const handleDeleteAsset = useCallback(
    (assetId: string) => {
      const existing = assetsRef.current[assetId];
      if (!existing) return;

      // Remove pooled DOM <video>/<img> element so mobile memory & textures stay clean
      const el = mediaElementsRef.current.get(assetId);
      if (el) {
        if (el instanceof HTMLVideoElement) {
          try {
            el.pause();
            el.removeAttribute('src');
            el.load();
          } catch {
            // ignore
          }
        }
        el.remove();
        mediaElementsRef.current.delete(assetId);
      }

      if (existing.src.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(existing.src);
        } catch {
          // ignore
        }
      }

      const nextAssets = { ...assetsRef.current };
      delete nextAssets[assetId];
      assetsRef.current = nextAssets;
      setAssets(nextAssets);

      const p = projectRef.current;
      const removedClipIds = new Set(
        p.clips.filter((c) => c.assetId === assetId).map((c) => c.id)
      );
      if (removedClipIds.size > 0) {
        pushHistory({
          ...p,
          clips: p.clips.filter((c) => c.assetId !== assetId),
        });
        if (selectedClipId && removedClipIds.has(selectedClipId)) {
          setSelectedClipId(null);
        }
      }
      showToast(`"${existing.name}" excluído.`);
    },
    [pushHistory, selectedClipId, showToast]
  );

  // Find selected visual clip, or active one under playhead, or first visual clip on timeline
  const resolveVisualClipId = useCallback((): string | null => {
    const p = projectRef.current;
    const isVisual = (c: TimelineClip) => c.kind === 'video' || c.kind === 'image';
    if (selectedClipId) {
      const sel = p.clips.find((c) => c.id === selectedClipId && isVisual(c));
      if (sel) return sel.id;
    }
    const t = playheadRef.current;
    const atPlayhead = p.clips.find(
      (c) => isVisual(c) && t >= c.start && t <= c.start + c.duration
    );
    if (atPlayhead) return atPlayhead.id;
    return p.clips.find(isVisual)?.id ?? null;
  }, [selectedClipId]);

  // Apply transition dropped or tapped on a timeline cut seam
  const handleDropTransitionOnCut = useCallback(
    (
      type: TransitionId,
      duration: number,
      leftClipId: string | null,
      rightClipId: string | null
    ) => {
      if (!leftClipId && !rightClipId) return;
      const p = projectRef.current;
      const safeDur = Math.max(0.15, Math.min(2.0, duration));
      const nextClips = p.clips.map((c) => {
        if (leftClipId && c.id === leftClipId) {
          return { ...c, transitionOut: { type, duration: safeDur } };
        }
        if (rightClipId && c.id === rightClipId) {
          return { ...c, transitionIn: { type, duration: safeDur } };
        }
        return c;
      });
      pushHistory({ ...p, clips: nextClips });
      setDraggedTransition(null);
      if (rightClipId) setSelectedClipId(rightClipId);
      else if (leftClipId) setSelectedClipId(leftClipId);
      const label = TRANSITIONS_CATALOG.find((t) => t.id === type)?.name ?? type;
      showToast(
        type === 'none'
          ? 'Transição removida do corte.'
          : `Transição "${label}" aplicada no corte!`
      );
    },
    [pushHistory, showToast]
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

  // Capture current frame as a static image clip at the playhead
  const handleFreezeFrame = useCallback(
    (clipId: string) => {
      const p = projectRef.current;
      const clip = p.clips.find((c) => c.id === clipId && c.kind === 'video' && c.assetId);
      if (!clip || !clip.assetId) return;
      const el = mediaElementsRef.current.get(clip.assetId);
      if (!(el instanceof HTMLVideoElement) || el.videoWidth === 0) {
        showToast('Posicione a agulha em um quadro carregado para congelar.');
        return;
      }
      const c = document.createElement('canvas');
      c.width = el.videoWidth;
      c.height = el.videoHeight;
      c.getContext('2d')?.drawImage(el, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/png');
      const assetId = uid('freeze');
      const asset: MediaAsset = {
        id: assetId,
        name: `${clip.name} (Quadro)`,
        kind: 'image',
        src: dataUrl,
        duration: 2.5,
        width: c.width,
        height: c.height,
        thumbnail: dataUrl,
      };
      assetsRef.current = { ...assetsRef.current, [assetId]: asset };
      setAssets((prev) => ({ ...prev, [assetId]: asset }));
      const newClip: TimelineClip = {
        id: uid('img'),
        trackId: clip.trackId,
        assetId,
        kind: 'image',
        name: asset.name,
        start: Math.max(clip.start, Math.min(clip.start + clip.duration, playheadRef.current)),
        duration: 2.5,
        sourceStart: 0,
        sourceDuration: 60,
        speed: 1,
        transform: { ...clip.transform },
        color: { ...clip.color },
        effect: clip.effect,
        effectIntensity: clip.effectIntensity,
        bgRemoval: { ...clip.bgRemoval },
        audio: createDefaultAudio(),
        transitionIn: { type: 'none', duration: 0.4 },
        transitionOut: { type: 'none', duration: 0.4 },
        kenBurns: false,
      };
      pushHistory({ ...p, clips: [...p.clips, newClip] });
      setSelectedClipId(newClip.id);
      showToast('Quadro congelado adicionado na timeline!');
    },
    [pushHistory, showToast]
  );

  // Separate audio from a video clip onto an independent audio track
  const handleDetachAudio = useCallback(
    (clipId: string) => {
      const p = projectRef.current;
      const clip = p.clips.find((c) => c.id === clipId && c.kind === 'video' && c.assetId);
      if (!clip || !clip.assetId) return;
      const audioTrack = p.tracks.find((t) => t.type === 'audio');
      if (!audioTrack) {
        showToast('Crie uma pista de áudio primeiro.');
        return;
      }
      const detached: TimelineClip = {
        id: uid('aud'),
        trackId: audioTrack.id,
        assetId: clip.assetId,
        kind: 'audio',
        name: `${clip.name} (Áudio)`,
        start: clip.start,
        duration: clip.duration,
        sourceStart: clip.sourceStart,
        sourceDuration: clip.sourceDuration,
        speed: clip.speed,
        transform: createDefaultTransform(),
        color: createDefaultColor(),
        effect: 'none',
        effectIntensity: 1,
        bgRemoval: createDefaultBgRemoval(),
        audio: { ...clip.audio, muted: false },
        transitionIn: { type: 'none', duration: 0 },
        transitionOut: { type: 'none', duration: 0 },
      };
      const nextClips = p.clips.map((c) =>
        c.id === clip.id ? { ...c, audio: { ...c.audio, muted: true } } : c
      );
      pushHistory({ ...p, clips: [...nextClips, detached] });
      setSelectedClipId(detached.id);
      showToast('Áudio separado na pista de áudio!');
    },
    [pushHistory, showToast]
  );

  // Merge a clip with the next adjacent clip on the same track (same asset)
  const handleMergeWithNext = useCallback(
    (clipId: string) => {
      const p = projectRef.current;
      const cur = p.clips.find((c) => c.id === clipId);
      if (!cur) return;
      const candidates = p.clips
        .filter((c) => c.trackId === cur.trackId && c.id !== cur.id && c.start >= cur.start + cur.duration - 0.5)
        .sort((a, b) => a.start - b.start);
      const next = candidates[0];
      if (!next || next.assetId !== cur.assetId) {
        showToast('Posicione dois clipes do mesmo vídeo lado a lado para mesclar.');
        return;
      }
      const mergedDur = Math.max(cur.duration, next.start + next.duration - cur.start);
      const nextClips = p.clips
        .filter((c) => c.id !== next.id)
        .map((c) =>
          c.id === cur.id
            ? { ...c, duration: mergedDur, transitionOut: next.transitionOut }
            : c
        );
      pushHistory({ ...p, clips: nextClips });
      setSelectedClipId(cur.id);
      showToast('Clipes mesclados!');
    },
    [pushHistory, showToast]
  );

  // Move clip to Overlay track scaled neatly as Picture-in-Picture (PiP)
  const handleMakePip = useCallback(
    (clipId: string) => {
      const p = projectRef.current;
      const overlayTrack = p.tracks.find((t) => t.type === 'overlay');
      if (!overlayTrack) {
        showToast('Adicione uma pista de sobreposição primeiro.');
        return;
      }
      pushHistory({
        ...p,
        clips: p.clips.map((c) =>
          c.id === clipId
            ? {
                ...c,
                trackId: overlayTrack.id,
                transform: { ...c.transform, scale: 0.42, x: 0.42, y: 0.42 },
                mask: c.mask && c.mask !== 'none' ? c.mask : 'rounded',
              }
            : c
        ),
      });
      showToast('Clipe convertido em Picture-in-Picture!');
    },
    [pushHistory, showToast]
  );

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

  // Select a tool tab — automatically activates background removal the instant "Fundo" opens
  const handleSelectTabSmart = useCallback(
    (tab: LeftTabId, alsoOpenMobileSheet = false) => {
      setActiveTab(tab);
      if (alsoOpenMobileSheet) {
        setMobileSheet(tab);
      }
      if (tab === 'background') {
        const targetId = resolveVisualClipId();
        if (targetId) {
          setSelectedClipId(targetId);
          const p = projectRef.current;
          const target = p.clips.find((c) => c.id === targetId);
          if (target && !target.bgRemoval.enabled) {
            const nextMode = target.bgRemoval.mode === 'chroma' ? 'chroma' : 'smart';
            if (nextMode === 'smart') handleEnsureSegmenter();
            pushHistory({
              ...p,
              clips: p.clips.map((c) =>
                c.id === targetId
                  ? {
                      ...c,
                      bgRemoval: {
                        ...c.bgRemoval,
                        enabled: true,
                        mode: nextMode,
                      },
                    }
                  : c
              ),
            });
            showToast('Fundo removido! Escolha Desfoque ou Tela verde.');
          }
        }
      }
    },
    [resolveVisualClipId, handleEnsureSegmenter, pushHistory, showToast]
  );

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

  // Execute real video editor actions returned by Assistente Tracy (race-free batching)
  const handleExecuteTracyActions = useCallback(
    async (actions: TracyAction[]): Promise<string[]> => {
      const done: string[] = [];
      let workingProject: EditorProject = projectRef.current;
      let dirty = false;
      let workingSelectedId: string | null = selectedClipId;
      let lastVisualClipId: string | null = null;
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;

      const findTargetVisualClip = () => {
        const t = playheadRef.current;
        if (lastVisualClipId) {
          const added = workingProject.clips.find(
            (c) => c.id === lastVisualClipId && (c.kind === 'video' || c.kind === 'image')
          );
          if (added) return added;
        }
        const sel = workingSelectedId
          ? workingProject.clips.find(
              (c) =>
                c.id === workingSelectedId &&
                (c.kind === 'video' || c.kind === 'image')
            )
          : undefined;
        if (sel) return sel;
        return (
          workingProject.clips.find(
            (c) =>
              (c.kind === 'video' || c.kind === 'image') &&
              t >= c.start &&
              t <= c.start + c.duration
          ) || workingProject.clips.find((c) => c.kind === 'video' || c.kind === 'image')
        );
      };

      const appendAssetClip = (asset: MediaAsset, trackType: TrackType, startAtPlayhead: boolean): TimelineClip | null => {
        setAssets((prev) => (prev[asset.id] ? prev : { ...prev, [asset.id]: asset }));
        let track = workingProject.tracks.find((tr) => tr.type === trackType);
        if (!track && asset.kind !== 'audio') {
          track = workingProject.tracks.find((tr) => tr.type === 'overlay');
        }
        if (!track) return null;

        const existing = workingProject.clips.filter((c) => c.trackId === track!.id);
        const endOfTrack = existing.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
        const newClip: TimelineClip = {
          id: uid('clip'),
          trackId: track.id,
          assetId: asset.id,
          kind: asset.kind,
          name: asset.name,
          start: Math.max(0, startAtPlayhead ? playheadRef.current : endOfTrack),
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
        workingProject = {
          ...workingProject,
          clips: [...workingProject.clips, newClip],
        };
        dirty = true;
        workingSelectedId = newClip.id;
        if (newClip.kind === 'video' || newClip.kind === 'image') {
          lastVisualClipId = newClip.id;
        }
        return newClip;
      };

      const flushPendingProject = () => {
        if (dirty) {
          pushHistory(workingProject);
          projectRef.current = workingProject;
          dirty = false;
        }
      };

      for (const act of actions) {
        switch (act.type) {
          case 'cut_silences': {
            const t = playheadRef.current;
            const target =
              (workingSelectedId &&
                workingProject.clips.find(
                  (c) => c.id === workingSelectedId && (c.kind === 'video' || c.kind === 'audio') && c.assetId
                )) ||
              workingProject.clips.find(
                (c) => (c.kind === 'video' || c.kind === 'audio') && c.assetId && t >= c.start && t <= c.start + c.duration
              ) ||
              workingProject.clips.find((c) => (c.kind === 'video' || c.kind === 'audio') && c.assetId);

            if (!target || !target.assetId) {
              done.push('Nenhum clipe com áudio encontrado na timeline');
              break;
            }
            const asset = assetsRef.current[target.assetId];
            if (!asset) {
              done.push('Arquivo de áudio do clipe não encontrado');
              break;
            }

            const sliceDur = target.duration * target.speed;
            const result = await detectSpeechSegments(asset.src, target.sourceStart, sliceDur, {
              minSilenceSec: 0.28,
              padBeforeSec: 0.07,
              padAfterSec: 0.09,
            });

            if (!result.hadAudio) {
              done.push('Esse clipe não tem áudio audível para cortar pausas');
              break;
            }
            if (result.removedCount === 0 || result.removedSeconds < 0.2) {
              done.push('Não encontrei respirações ou pausas longas para cortar');
              break;
            }

            let cursor = target.start;
            const newSegments: TimelineClip[] = result.segments.map((seg, idx) => {
              const segSrcDur = seg.endOffset - seg.startOffset;
              const segTlDur = Math.max(0.15, segSrcDur / target.speed);
              const piece: TimelineClip = {
                ...target,
                id: idx === 0 ? target.id : uid(target.kind),
                start: cursor,
                duration: segTlDur,
                sourceStart: target.sourceStart + seg.startOffset,
                transitionIn: idx === 0 ? target.transitionIn : { type: 'none', duration: 0 },
                transitionOut: idx === result.segments.length - 1 ? target.transitionOut : { type: 'none', duration: 0 },
              };
              cursor += segTlDur;
              return piece;
            });

            workingProject = {
              ...workingProject,
              clips: workingProject.clips.flatMap((c) => (c.id === target.id ? newSegments : [c])),
            };
            dirty = true;
            workingSelectedId = newSegments[0].id;
            done.push(
              `Pronto! Cortei ${result.removedCount} pausa(s)/respiração(ões) (-${result.removedSeconds.toFixed(1)}s).`
            );
            break;
          }
          case 'auto_mix_audio': {
            const hasAudioLike = workingProject.clips.some(
              (c) => c.kind === 'audio' || c.kind === 'video'
            );
            if (!hasAudioLike) {
              done.push('Nenhum clipe de vídeo ou áudio para mixar');
              break;
            }
            const mixed = autoMixProjectAudio(workingProject.clips, workingProject.tracks);
            workingProject = { ...workingProject, clips: mixed.clips };
            dirty = true;
            done.push(mixed.summary);
            break;
          }
          case 'set_volume': {
            const vol = typeof act.volume === 'number' ? Math.max(0, Math.min(2, act.volume)) : 1;
            const target =
              (workingSelectedId &&
                workingProject.clips.find(
                  (c) => c.id === workingSelectedId && (c.kind === 'audio' || c.kind === 'video')
                )) ||
              workingProject.clips.find((c) => c.kind === 'audio' || c.kind === 'video');
            if (target) {
              workingProject = {
                ...workingProject,
                clips: workingProject.clips.map((c) =>
                  c.id === target.id
                    ? { ...c, audio: { ...c.audio, volume: vol, muted: vol === 0 } }
                    : c
                ),
              };
              dirty = true;
              workingSelectedId = target.id;
              done.push(vol === 0 ? 'Clipe mutado' : `Volume em ${Math.round(vol * 100)}%`);
            }
            break;
          }
          case 'set_speed': {
            const spd = typeof act.speed === 'number' ? Math.max(0.25, Math.min(4, act.speed)) : 1;
            const target =
              (workingSelectedId &&
                workingProject.clips.find((c) => c.id === workingSelectedId && c.kind !== 'text')) ||
              workingProject.clips.find((c) => c.kind === 'video' || c.kind === 'audio');
            if (target) {
              const oldSrcLen = target.duration * target.speed;
              const newDur = Math.max(0.25, oldSrcLen / spd);
              workingProject = {
                ...workingProject,
                clips: workingProject.clips.map((c) =>
                  c.id === target.id ? { ...c, speed: spd, duration: newDur } : c
                ),
              };
              dirty = true;
              workingSelectedId = target.id;
              done.push(`Velocidade ${spd}x`);
            }
            break;
          }
          case 'add_audio': {
            const trackMeta =
              BUILTIN_AUDIO_LIBRARY.find((a) => a.id === act.audioId) ||
              BUILTIN_AUDIO_LIBRARY[0];
            if (trackMeta) {
              const asset = await audioAssetFromBuiltin(trackMeta);
              if (appendAssetClip(asset, 'audio', true)) {
                done.push(`Áudio "${trackMeta.name}"`);
              }
            }
            break;
          }
          case 'add_sample_clip': {
            const sample = BUILTIN_MEDIA_ASSETS.find((m) => m.id === act.assetId);
            if (sample && appendAssetClip(sample, 'video', false)) {
              done.push(`Clipe "${sample.name}"`);
            }
            break;
          }
          case 'add_text': {
            const textTrack = workingProject.tracks.find((tr) => tr.type === 'text');
            const label = (act.text || 'Novo Texto').trim();
            if (textTrack) {
              const newClip: TimelineClip = {
                id: uid('txt'),
                trackId: textTrack.id,
                kind: 'text',
                name: label.slice(0, 22),
                start: playheadRef.current,
                duration: Math.max(1.5, Number(act.duration) || 3.5),
                sourceStart: 0,
                sourceDuration: 30,
                speed: 1,
                transform: {
                  ...createDefaultTransform(),
                  y: typeof act.positionY === 'number' ? Math.max(-0.85, Math.min(0.85, act.positionY)) : 0,
                },
                color: createDefaultColor(),
                effect: 'none',
                effectIntensity: 1,
                bgRemoval: createDefaultBgRemoval(),
                audio: createDefaultAudio(),
                transitionIn: { type: 'none', duration: 0 },
                transitionOut: { type: 'none', duration: 0 },
                textStyle: {
                  ...createDefaultTextStyle(label),
                  color: act.color || '#FFFFFF',
                  fontSize: typeof act.fontSize === 'number' ? Math.max(24, Math.min(130, act.fontSize)) : 62,
                  bgOpacity: typeof act.bgOpacity === 'number' ? Math.max(0, Math.min(1, act.bgOpacity)) : 0.45,
                  animation:
                    act.animation === 'none' ||
                    act.animation === 'fade' ||
                    act.animation === 'pop' ||
                    act.animation === 'slide_up' ||
                    act.animation === 'typewriter'
                      ? act.animation
                      : 'pop',
                },
              };
              workingProject = {
                ...workingProject,
                clips: [...workingProject.clips, newClip],
              };
              dirty = true;
              workingSelectedId = newClip.id;
              done.push(`Texto "${label}"`);
            }
            break;
          }
          case 'apply_effect': {
            const target = findTargetVisualClip();
            if (target && act.effectId) {
              const ef = act.effectId as EffectPresetId;
              workingProject = {
                ...workingProject,
                clips: workingProject.clips.map((c) =>
                  c.id === target.id
                    ? {
                        ...c,
                        effect: ef,
                        effectIntensity:
                          typeof act.intensity === 'number'
                            ? Math.max(0.1, Math.min(1, act.intensity))
                            : 0.78,
                      }
                    : c
                ),
              };
              dirty = true;
              workingSelectedId = target.id;
              done.push(`Efeito ${ef}`);
            }
            break;
          }
          case 'apply_transition': {
            const target = findTargetVisualClip();
            if (target && act.transitionId) {
              const tr = act.transitionId as TransitionId;
              const side = act.side === 'out' ? 'out' : 'in';
              const dur = typeof act.duration === 'number' ? Math.max(0.15, Math.min(2, act.duration)) : 0.55;
              workingProject = {
                ...workingProject,
                clips: workingProject.clips.map((c) =>
                  c.id === target.id
                    ? side === 'out'
                      ? { ...c, transitionOut: { type: tr, duration: dur } }
                      : { ...c, transitionIn: { type: tr, duration: dur } }
                    : c
                ),
              };
              dirty = true;
              workingSelectedId = target.id;
              done.push(`Transição ${tr}`);
            }
            break;
          }
          case 'set_bg_removal': {
            const target = findTargetVisualClip();
            if (target) {
              const enabled = act.enabled !== false;
              const mode = act.mode === 'smart' ? 'smart' : 'chroma';
              if (mode === 'smart') handleEnsureSegmenter();
              workingProject = {
                ...workingProject,
                clips: workingProject.clips.map((c) =>
                  c.id === target.id
                    ? {
                        ...c,
                        bgRemoval: {
                          ...c.bgRemoval,
                          enabled,
                          mode,
                          keyColor: act.keyColor || c.bgRemoval.keyColor || '#00cc44',
                          replaceMode: act.replaceMode || c.bgRemoval.replaceMode,
                          replaceColor: act.replaceColor || c.bgRemoval.replaceColor || '#00cc44',
                        },
                      }
                    : c
                ),
              };
              dirty = true;
              workingSelectedId = target.id;
              setActiveTab('background');
              done.push(enabled ? 'Fundo ajustado' : 'Remoção de fundo desativada');
            }
            break;
          }
      // Also update aspect ratio check for Tracy commands
          case 'set_aspect_ratio': {
            if (
              act.aspectRatio === '16:9' ||
              act.aspectRatio === '9:16' ||
              act.aspectRatio === '1:1' ||
              act.aspectRatio === '4:5' ||
              act.aspectRatio === '3:4' ||
              act.aspectRatio === 'free'
            ) {
              workingProject = { ...workingProject, aspectRatio: act.aspectRatio };
              dirty = true;
              done.push(`Formato ${act.aspectRatio}`);
            }
            break;
          }
          case 'split': {
            const t = playheadRef.current;
            const target =
              (workingSelectedId &&
                workingProject.clips.find(
                  (c) => c.id === workingSelectedId && t > c.start + 0.15 && t < c.start + c.duration - 0.15
                )) ||
              workingProject.clips.find((c) => t > c.start + 0.15 && t < c.start + c.duration - 0.15);
            if (target) {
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
              workingProject = {
                ...workingProject,
                clips: workingProject.clips.flatMap((c) => (c.id === target.id ? [leftClip, rightClip] : [c])),
              };
              dirty = true;
              workingSelectedId = rightClip.id;
              done.push('Clipe dividido');
            } else {
              showToast('Posicione a agulha sobre um clipe para dividir.');
            }
            break;
          }
          case 'delete_selected':
            if (workingSelectedId) {
              const toDel = workingSelectedId;
              workingProject = {
                ...workingProject,
                clips: workingProject.clips.filter((c) => c.id !== toDel),
              };
              dirty = true;
              workingSelectedId = null;
              done.push('Clipe removido');
            }
            break;
          case 'duplicate_selected':
            if (workingSelectedId) {
              const orig = workingProject.clips.find((c) => c.id === workingSelectedId);
              if (orig) {
                const copy: TimelineClip = {
                  ...orig,
                  id: uid(orig.kind),
                  start: orig.start + orig.duration + 0.1,
                };
                workingProject = { ...workingProject, clips: [...workingProject.clips, copy] };
                dirty = true;
                workingSelectedId = copy.id;
                done.push('Clipe duplicado');
              }
            }
            break;
          case 'play':
            flushPendingProject();
            setIsPlaying(true);
            done.push('Reproduzindo');
            break;
          case 'pause':
            setIsPlaying(false);
            done.push('Pausado');
            break;
          case 'seek':
            if (typeof act.timeSeconds === 'number') {
              handleSeek(act.timeSeconds);
              done.push(`Cursor em ${act.timeSeconds.toFixed(1)}s`);
            }
            break;
          case 'undo':
            flushPendingProject();
            handleUndo();
            workingProject = projectRef.current;
            done.push('Desfeito');
            break;
          case 'redo':
            flushPendingProject();
            handleRedo();
            workingProject = projectRef.current;
            done.push('Refeito');
            break;
          case 'open_tab':
            if (
              act.tabId === 'media' ||
              act.tabId === 'audio' ||
              act.tabId === 'text' ||
              act.tabId === 'captions' ||
              act.tabId === 'effects' ||
              act.tabId === 'transitions' ||
              act.tabId === 'background'
            ) {
              handleSelectTabSmart(act.tabId, isMobile);
              done.push(`Aba ${act.tabId}`);
            }
            break;
          case 'open_export':
            setIsPlaying(false);
            setExportOpen(true);
            done.push('Exportação aberta');
            break;
          case 'generate_captions':
            flushPendingProject();
            setActiveTab('captions');
            if (isMobile) setMobileSheet('captions');
            void handleGenerateAutoCaptions('pt-BR');
            done.push('Legendas automáticas iniciadas');
            break;
        }
      }

      if (dirty) {
        pushHistory(workingProject);
        projectRef.current = workingProject;
      }
      if (workingSelectedId !== selectedClipId) {
        setSelectedClipId(workingSelectedId);
      }
      return done;
    },
    [
      selectedClipId,
      pushHistory,
      handleEnsureSegmenter,
      handleSeek,
      handleUndo,
      handleRedo,
      handleGenerateAutoCaptions,
      handleSelectTabSmart,
      showToast,
    ]
  );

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

  const sharedFileInput = (
    <input
      ref={fileInputRef}
      type="file"
      multiple
      accept="video/*,audio/*,image/*,.mp4,.mov,.m4v,.webm,.mkv,.mp3,.wav,.m4a"
      className="sr-only"
      onChange={(e) => {
        if (e.target.files && e.target.files.length > 0) {
          const picked = Array.from(e.target.files);
          e.target.value = '';
          setAppView('editor');
          void handleImportFiles(picked);
        }
      }}
    />
  );

  if (appView === 'home') {
    return (
      <>
        {sharedFileInput}
        <HomeScreen
          savedProjects={savedProjects}
          settings={studioSettings}
          onUpdateSettings={(next) => {
            setStudioSettings(next);
            saveStudioSettings(next);
          }}
          onClearAllProjects={() => {
            clearAllSavedProjects();
            setSavedProjects([]);
            showToast('Projetos salvos removidos.');
          }}
          onNewVideoFromGallery={(ratio, fps) => {
            handleCreateFreshProject(ratio, fps);
            fileInputRef.current?.click();
          }}
          onNewBlankVideo={(ratio, fps, name) => {
            handleCreateFreshProject(ratio, fps, name);
            setAppView('editor');
          }}
          onOpenPhotoEditor={() => setAppView('photo')}
          onOpenSavedProject={handleOpenSavedProject}
          onDuplicateProject={handleDuplicateSavedProject}
          onRenameProject={handleRenameSavedProject}
          onDeleteProject={handleDeleteSavedProject}
          onResumeCurrent={() => setAppView('editor')}
          hasActiveSession={project.clips.length > 0}
        />
        {toast && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-md bg-[#1D2430] border border-[#EC4899]/50 text-[12px] font-medium text-white shadow-xl pointer-events-none whitespace-nowrap">
            {toast}
          </div>
        )}
        {showSplash && <SplashScreen onFinish={() => setShowSplash(false)} />}
      </>
    );
  }

  if (appView === 'photo') {
    return (
      <>
        {sharedFileInput}
        <PhotoEditor
          onBack={() => setAppView('home')}
          onSendToVideoEditor={(file) => {
            setAppView('editor');
            void handleImportFiles([file]);
          }}
        />
      </>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0E1014] text-[#F1F5F9] overflow-hidden">
      {/* Single always-mounted file input shared across desktop and mobile */}
      {sharedFileInput}

      {/* Hidden DOM host so iOS Safari & Chrome Mobile actively decode pooled <video> frames */}
      <div
        ref={hiddenMediaHostRef}
        aria-hidden="true"
        className="fixed left-0 top-0 w-px h-px opacity-0 pointer-events-none overflow-hidden -z-10"
      />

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
        onGoHome={() => {
          setIsPlaying(false);
          if (projectRef.current.clips.length > 0) {
            persistCurrentProject(true);
          }
          setAppView('home');
        }}
      />

      {/* Main Studio Workspace */}
      <main className="flex-1 min-h-0 flex overflow-hidden relative">
        <div className="hidden lg:flex h-full shrink-0">
          <LeftLibraryPanel
            activeTab={activeTab}
            onSelectTab={(tab) => handleSelectTabSmart(tab, false)}
            assets={assetList}
            onImportFiles={(f) => void handleImportFiles(f)}
            onAddAssetToTimeline={handleAddAssetToTimeline}
            onDeleteAsset={handleDeleteAsset}
            onDragAssetStart={setDraggedAsset}
            onAddTextPreset={handleAddTextPreset}
            selectedClip={selectedClip}
            onApplyEffect={(effect: EffectPresetId) => {
              const targetId = resolveVisualClipId();
              if (!targetId) return;
              setSelectedClipId(targetId);
              updateClipLive(targetId, (c) => ({ ...c, effect }));
            }}
            onSetEffectIntensity={(val) => {
              const targetId = resolveVisualClipId();
              if (!targetId) return;
              updateClipLive(targetId, (c) => ({ ...c, effectIntensity: val }));
            }}
            onApplyTransition={(side, type: TransitionId, duration) => {
              const targetId = resolveVisualClipId();
              if (!targetId) return;
              setSelectedClipId(targetId);
              updateClipLive(targetId, (c) =>
                side === 'in'
                  ? { ...c, transitionIn: { type, duration } }
                  : { ...c, transitionOut: { type, duration } }
              );
            }}
            onDragTransitionStart={(type, duration) =>
              setDraggedTransition({ type, duration })
            }
            onDragTransitionEnd={() => {
              // Keep pending briefly only for mobile tap; on desktop drop handler clears it
            }}
            pendingTransition={draggedTransition}
            onSelectPendingTransition={setDraggedTransition}
            onUpdateBgRemoval={(patch) => {
              const targetId = resolveVisualClipId();
              if (!targetId) return;
              setSelectedClipId(targetId);
              updateClipLive(targetId, (c) => ({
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
        </div>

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
          hasClips={project.clips.length > 0}
          onOpenImport={() => fileInputRef.current?.click()}
          onNewProject={handleResetProject}
        />

        <div className="hidden lg:flex h-full shrink-0">
          <InspectorPanel
            clip={selectedClip}
            onUpdateClip={updateClipLive}
            onDeleteClip={handleDeleteClip}
            onOpenBackgroundTab={() => handleSelectTabSmart('background', false)}
            onFreezeFrame={handleFreezeFrame}
            onDetachAudio={handleDetachAudio}
            onMergeWithNext={handleMergeWithNext}
            onMakePip={handleMakePip}
          />
        </div>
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
        draggedTransition={draggedTransition}
        onDropTransitionOnCut={handleDropTransitionOnCut}
        onClearDraggedTransition={() => setDraggedTransition(null)}
        onOpenImport={() => fileInputRef.current?.click()}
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

      {/* Mobile Bottom Sheet Drawer with ALL desktop tools */}
      {mobileSheet && (
        <div className="lg:hidden fixed inset-x-0 bottom-[56px] z-30 h-[56vh] max-h-[460px] bg-[#15181F] border-t border-[#2D3444] rounded-t-2xl shadow-[0_-18px_48px_rgba(0,0,0,0.7)] flex flex-col overflow-hidden">
          <div className="h-10 px-3.5 border-b border-[#252A36] bg-[#101218] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-1 rounded-full bg-[#334155] shrink-0" />
              <span className="text-[12px] font-semibold text-white truncate">
                {mobileSheet === 'media'
                  ? 'Mídia'
                  : mobileSheet === 'audio'
                    ? 'Áudio e Trilhas'
                    : mobileSheet === 'text'
                      ? 'Texto e Títulos'
                      : mobileSheet === 'captions'
                        ? 'Legendas Automáticas'
                        : mobileSheet === 'effects'
                          ? 'Efeitos Visuais'
                          : mobileSheet === 'transitions'
                            ? 'Transições'
                            : mobileSheet === 'background'
                              ? 'Remover Fundo'
                              : 'Ajustes do Clipe'}
              </span>
            </div>
            <button
              onClick={() => setMobileSheet(null)}
              aria-label="Fechar painel"
              className="px-2 py-1 rounded text-[11px] font-medium text-[#94A3B8] hover:text-white hover:bg-[#232836] inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Fechar
            </button>
          </div>
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {mobileSheet === 'inspector' ? (
              <InspectorPanel
                mobileSheetMode
                clip={selectedClip}
                onUpdateClip={updateClipLive}
                onDeleteClip={handleDeleteClip}
                onOpenBackgroundTab={() => handleSelectTabSmart('background', true)}
                onFreezeFrame={handleFreezeFrame}
                onDetachAudio={handleDetachAudio}
                onMergeWithNext={handleMergeWithNext}
                onMakePip={handleMakePip}
              />
            ) : (
              <LeftLibraryPanel
                mobileSheetMode
                activeTab={mobileSheet}
                onSelectTab={(tab) => handleSelectTabSmart(tab, true)}
                assets={assetList}
                onImportFiles={(f) => void handleImportFiles(f)}
                onAddAssetToTimeline={handleAddAssetToTimeline}
                onDeleteAsset={handleDeleteAsset}
                onDragAssetStart={setDraggedAsset}
                onAddTextPreset={handleAddTextPreset}
                selectedClip={selectedClip}
                onApplyEffect={(effect: EffectPresetId) => {
                  const targetId = resolveVisualClipId();
                  if (!targetId) return;
                  setSelectedClipId(targetId);
                  updateClipLive(targetId, (c) => ({ ...c, effect }));
                }}
                onSetEffectIntensity={(val) => {
                  const targetId = resolveVisualClipId();
                  if (!targetId) return;
                  updateClipLive(targetId, (c) => ({ ...c, effectIntensity: val }));
                }}
                onApplyTransition={(side, type: TransitionId, duration) => {
                  const targetId = resolveVisualClipId();
                  if (!targetId) return;
                  setSelectedClipId(targetId);
                  updateClipLive(targetId, (c) =>
                    side === 'in'
                      ? { ...c, transitionIn: { type, duration } }
                      : { ...c, transitionOut: { type, duration } }
                  );
                }}
                onDragTransitionStart={(type, duration) => {
                  setDraggedTransition({ type, duration });
                }}
                pendingTransition={draggedTransition}
                onSelectPendingTransition={(t) => {
                  setDraggedTransition(t);
                  if (t) {
                    setMobileSheet(null);
                    showToast('Toque em um corte [+] na linha do tempo!');
                  }
                }}
                onUpdateBgRemoval={(patch) => {
                  const targetId = resolveVisualClipId();
                  if (!targetId) return;
                  setSelectedClipId(targetId);
                  updateClipLive(targetId, (c) => ({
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
            )}
          </div>
        </div>
      )}

      {/* Simple Mobile Bottom Dock (CapCut-style, all features one tap away) */}
      <nav
        aria-label="Ferramentas do editor"
        className="lg:hidden h-[56px] shrink-0 bg-[#101218] border-t border-[#252A36] flex items-center gap-0.5 px-1.5 overflow-x-auto z-40"
      >
        {(
          [
            { id: 'media', label: 'Mídia', icon: Film },
            { id: 'audio', label: 'Áudio', icon: Music },
            { id: 'text', label: 'Texto', icon: Type },
            { id: 'captions', label: 'Legendas', icon: Captions },
            { id: 'effects', label: 'Efeitos', icon: Sparkles },
            { id: 'transitions', label: 'Transições', icon: Layers },
            { id: 'background', label: 'Fundo', icon: Eraser },
            { id: 'inspector', label: 'Ajustes', icon: SlidersHorizontal },
          ] as Array<{ id: LeftTabId | 'inspector'; label: string; icon: typeof Film }>
        ).map((item) => {
          const Icon = item.icon;
          const active = mobileSheet === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                if (mobileSheet === item.id) {
                  setMobileSheet(null);
                  return;
                }
                if (item.id === 'inspector') {
                  setMobileSheet('inspector');
                } else {
                  handleSelectTabSmart(item.id, true);
                }
              }}
              className={`min-w-[58px] h-11 rounded-lg flex flex-col items-center justify-center gap-0.5 shrink-0 px-1.5 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#EC4899]/18 text-[#F472B6]'
                  : 'text-[#94A3B8] hover:text-white active:bg-[#1B202C]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] font-medium leading-none">{item.label}</span>
            </button>
          );
        })}

        <div className="w-px h-7 bg-[#252A36] mx-1 shrink-0" />

        <button
          onClick={() => fileInputRef.current?.click()}
          className="min-w-[56px] h-11 rounded-lg flex flex-col items-center justify-center gap-0.5 shrink-0 px-1.5 text-[#94A3B8] hover:text-white active:bg-[#1B202C] cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          <span className="text-[10px] font-medium leading-none">Importar</span>
        </button>

        <button
          onClick={() => {
            const order: AspectRatioId[] = ['9:16', '16:9', '1:1', '4:5', '3:4', 'free'];
            const next = order[(order.indexOf(project.aspectRatio) + 1) % order.length];
            pushHistory({ ...projectRef.current, aspectRatio: next });
            showToast(`Formato: ${next === 'free' ? 'Livre' : next}`);
          }}
          className="min-w-[54px] h-11 rounded-lg flex flex-col items-center justify-center gap-0.5 shrink-0 px-1.5 text-[#94A3B8] hover:text-white active:bg-[#1B202C] cursor-pointer"
        >
          <RectangleHorizontal className="w-4 h-4" />
          <span className="text-[10px] font-medium leading-none">
            {project.aspectRatio === 'free' ? 'Livre' : project.aspectRatio}
          </span>
        </button>

        <button
          onClick={handleSaveProject}
          className="min-w-[54px] h-11 rounded-lg flex flex-col items-center justify-center gap-0.5 shrink-0 px-1.5 text-[#94A3B8] hover:text-white active:bg-[#1B202C] cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span className="text-[10px] font-medium leading-none">Salvar</span>
        </button>
      </nav>

      {/* Non-blocking subtle studio toast (clears mobile bottom dock and Assistente Tracy) */}
      {toast && (
        <div className="fixed bottom-[70px] lg:bottom-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-md bg-[#1D2430] border border-[#EC4899]/50 text-[12px] font-medium text-white shadow-xl pointer-events-none whitespace-nowrap max-w-[90vw] truncate">
          {toast}
        </div>
      )}

      {/* Floating Assistente Tracy (Voice & AI Commands with female voice) */}
      {!showSplash && (
        <TracyAssistant
          context={{
            selectedClipName: selectedClip?.name ?? null,
            selectedClipKind: selectedClip?.kind ?? null,
            aspectRatio: project.aspectRatio,
            currentTime,
            totalDuration,
          }}
          onExecuteActions={handleExecuteTracyActions}
        />
      )}

      {/* Animated Tracy Edit Splash Screen with Startup Sound */}
      {showSplash && <SplashScreen onFinish={() => setShowSplash(false)} />}
    </div>
  );
}
