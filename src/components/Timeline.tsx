import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  Film,
  Layers,
  Lock,
  Magnet,
  Music,
  Plus,
  Scissors,
  Trash2,
  Type,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  MediaAsset,
  TimelineClip,
  TimelineTrack,
  TrackType,
  TransitionId,
} from '../types/editor';

interface TimelineProps {
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  assets: Record<string, MediaAsset>;
  currentTime: number;
  totalDuration: number;
  selectedClipId: string | null;
  zoomPxPerSec: number;
  snapEnabled: boolean;
  onChangeZoom: (z: number) => void;
  onToggleSnap: () => void;
  onSeek: (t: number) => void;
  onSelectClip: (clipId: string | null) => void;
  onSplitAtPlayhead: () => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
  onAddTrack: (type: TrackType) => void;
  onToggleTrackFlag: (trackId: string, flag: 'muted' | 'hidden' | 'locked') => void;
  onMoveClip: (clipId: string, newStart: number, newTrackId?: string) => void;
  onTrimClip: (clipId: string, edge: 'left' | 'right', deltaSec: number) => void;
  onCommitHistory: () => void;
  draggedAsset: MediaAsset | null;
  onDropAssetAt: (asset: MediaAsset, trackId: string, timeSec: number) => void;
  onClearDraggedAsset: () => void;
  draggedTransition: { type: TransitionId; duration: number } | null;
  onDropTransitionOnCut: (
    type: TransitionId,
    duration: number,
    leftClipId: string | null,
    rightClipId: string | null
  ) => void;
  onClearDraggedTransition: () => void;
  onOpenImport?: () => void;
}

function isTrackCompatible(assetKind: TimelineClip['kind'], trackType: TrackType): boolean {
  if (assetKind === 'audio') return trackType === 'audio';
  if (assetKind === 'text') return trackType === 'text';
  return trackType === 'video' || trackType === 'overlay';
}

export function Timeline({
  tracks,
  clips,
  assets,
  currentTime,
  totalDuration,
  selectedClipId,
  zoomPxPerSec,
  snapEnabled,
  onChangeZoom,
  onToggleSnap,
  onSeek,
  onSelectClip,
  onSplitAtPlayhead,
  onDeleteSelected,
  onDuplicateSelected,
  onAddTrack,
  onToggleTrackFlag,
  onMoveClip,
  onTrimClip,
  onCommitHistory,
  draggedAsset,
  onDropAssetAt,
  onClearDraggedAsset,
  draggedTransition,
  onDropTransitionOnCut,
  onClearDraggedTransition,
  onOpenImport,
}: TimelineProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pinchZoomRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const [addTrackOpen, setAddTrackOpen] = useState(false);
  const [hoveredCutKey, setHoveredCutKey] = useState<string | null>(null);

  const interactionRef = useRef<
    | {
        mode: 'move';
        clipId: string;
        startX: number;
        origStart: number;
        origTrackId: string;
      }
    | {
        mode: 'trim-left' | 'trim-right';
        clipId: string;
        lastX: number;
      }
    | { mode: 'scrub' }
    | null
  >(null);

  const timelineWidthSec = Math.max(24, totalDuration + 10);
  const timelineWidthPx = timelineWidthSec * zoomPxPerSec;

  const snapPoints = useMemo(() => {
    const pts = new Set<number>([0, currentTime]);
    for (const c of clips) {
      pts.add(c.start);
      pts.add(c.start + c.duration);
    }
    return Array.from(pts);
  }, [clips, currentTime]);

  const snapTime = (raw: number, excludeClipId?: string): number => {
    const nonNeg = Math.max(0, raw);
    if (!snapEnabled) return nonNeg;
    const thresholdSec = 8 / zoomPxPerSec;
    let best = nonNeg;
    let bestDist = thresholdSec;
    for (const p of snapPoints) {
      if (excludeClipId) {
        const own = clips.find((c) => c.id === excludeClipId);
        if (own && (Math.abs(p - own.start) < 0.001 || Math.abs(p - (own.start + own.duration)) < 0.001)) {
          continue;
        }
      }
      const d = Math.abs(nonNeg - p);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  };

  const clientXToTime = (clientX: number): number => {
    const el = scrollRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft;
    return Math.max(0, x / zoomPxPerSec);
  };

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    interactionRef.current = { mode: 'scrub' };
    onSeek(snapTime(clientXToTime(e.clientX)));
  };

  const handleGlobalPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const act = interactionRef.current;
    if (!act) return;

    if (act.mode === 'scrub') {
      onSeek(clientXToTime(e.clientX));
      return;
    }

    if (act.mode === 'move') {
      const dx = e.clientX - act.startX;
      const rawStart = act.origStart + dx / zoomPxPerSec;
      const snapped = snapTime(rawStart, act.clipId);
      const targetClip = clips.find((c) => c.id === act.clipId);
      let newTrackId = act.origTrackId;

      if (targetClip) {
        const lanes = document.querySelectorAll<HTMLElement>('[data-track-id]');
        for (const laneEl of lanes) {
          const rect = laneEl.getBoundingClientRect();
          if (e.clientY >= rect.top && e.clientY <= rect.bottom) {
            const candidateId = laneEl.dataset.trackId;
            const candTrack = tracks.find((t) => t.id === candidateId);
            if (candTrack && !candTrack.locked && isTrackCompatible(targetClip.kind, candTrack.type)) {
              newTrackId = candTrack.id;
            }
            break;
          }
        }
      }
      onMoveClip(act.clipId, snapped, newTrackId);
      return;
    }

    if (act.mode === 'trim-left' || act.mode === 'trim-right') {
      const dx = e.clientX - act.lastX;
      act.lastX = e.clientX;
      const deltaSec = dx / zoomPxPerSec;
      if (Math.abs(deltaSec) > 0.001) {
        onTrimClip(act.clipId, act.mode === 'trim-left' ? 'left' : 'right', deltaSec);
      }
    }
  };

  const handleGlobalPointerUp = () => {
    if (interactionRef.current && interactionRef.current.mode !== 'scrub') {
      onCommitHistory();
    }
    interactionRef.current = null;
  };

  // Ruler tick spacing based on zoom
  const majorStep = zoomPxPerSec < 32 ? 5 : zoomPxPerSec < 70 ? 2 : 1;
  const ticks = useMemo(() => {
    const arr: number[] = [];
    for (let s = 0; s <= timelineWidthSec; s += majorStep) arr.push(s);
    return arr;
  }, [timelineWidthSec, majorStep]);

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      onChangeZoom(Math.max(18, Math.min(200, zoomPxPerSec * factor)));
    }
  };

  const handleTouchStartZoom = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[1].clientX - e.touches[0].clientX,
        e.touches[1].clientY - e.touches[0].clientY
      );
      pinchZoomRef.current = { startDist: dist, startZoom: zoomPxPerSec };
    }
  };

  const handleTouchMoveZoom = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchZoomRef.current) {
      const dist = Math.hypot(
        e.touches[1].clientX - e.touches[0].clientX,
        e.touches[1].clientY - e.touches[0].clientY
      );
      if (pinchZoomRef.current.startDist > 12) {
        const nextZoom = pinchZoomRef.current.startZoom * (dist / pinchZoomRef.current.startDist);
        onChangeZoom(Math.max(18, Math.min(200, nextZoom)));
      }
    }
  };

  const handleTouchEndZoom = () => {
    pinchZoomRef.current = null;
  };

  return (
    <section
      className="h-[34vh] min-h-[215px] max-h-[340px] sm:h-[36vh] lg:h-[278px] lg:min-h-0 lg:max-h-none shrink-0 bg-[#101010] lg:bg-[#101218] border-t border-white/10 lg:border-[#252A36] flex flex-col select-none overflow-hidden"
      onPointerMove={handleGlobalPointerMove}
      onPointerUp={handleGlobalPointerUp}
      onPointerCancel={handleGlobalPointerUp}
    >
      {/* Timeline Toolbar */}
      <div className="h-9 lg:h-10 shrink-0 bg-[#101010] lg:bg-[#15181F] border-b border-white/10 lg:border-[#252A36] px-2.5 sm:px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 overflow-x-auto">
          {onOpenImport && (
            <button
              onClick={onOpenImport}
              title="Adicionar mídia / Importar"
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#DB2777] hover:bg-[#EC4899] text-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 mr-1"
            >
              <Upload className="w-3 h-3 stroke-[2.4]" />
              <span>Mídia</span>
            </button>
          )}
          <button
            onClick={onSplitAtPlayhead}
            title="Dividir clipe no cursor (S)"
            className="flex items-center gap-1.5 px-2 py-1 rounded text-[11.5px] font-medium text-[#E2E8F0] hover:bg-[#232836] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Scissors className="w-3.5 h-3.5 text-[#EC4899]" />
            <span>Dividir</span>
          </button>

          <button
            onClick={onDuplicateSelected}
            disabled={!selectedClipId}
            title="Duplicar clipe (Ctrl+D)"
            className="flex items-center gap-1 px-2 py-1 rounded text-[11.5px] text-[#CBD5E1] hover:bg-[#232836] disabled:opacity-30 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Duplicar</span>
          </button>

          <button
            onClick={onDeleteSelected}
            disabled={!selectedClipId}
            title="Excluir clipe (Del)"
            className="flex items-center gap-1 px-2 py-1 rounded text-[11.5px] text-[#CBD5E1] hover:text-[#F87171] hover:bg-[#232836] disabled:opacity-30 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Excluir</span>
          </button>

          <div className="h-4 w-px bg-[#252A36] mx-1" />

          <div className="relative">
            <button
              onClick={() => setAddTrackOpen((v) => !v)}
              className="flex items-center gap-1 px-2 py-1 rounded text-[11.5px] text-[#CBD5E1] hover:bg-[#232836] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova pista</span>
            </button>
            {addTrackOpen && (
              <div className="absolute left-0 bottom-full mb-1 w-40 rounded-md bg-[#1B1F28] border border-[#2C3344] shadow-xl py-1 z-40">
                {(
                  [
                    ['overlay', 'Sobreposição (V)'],
                    ['video', 'Vídeo Principal'],
                    ['audio', 'Áudio / Trilha'],
                    ['text', 'Texto / Legenda'],
                  ] as Array<[TrackType, string]>
                ).map(([type, label]) => (
                  <button
                    key={type}
                    onClick={() => {
                      onAddTrack(type);
                      setAddTrackOpen(false);
                    }}
                    className="w-full text-left px-3 py-1.5 text-[11.5px] text-[#E2E8F0] hover:bg-[#283042] cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Snap & Zoom */}
        <div className="flex items-center gap-2 shrink-0">
          {draggedTransition && (
            <div className="flex items-center gap-1 px-2 py-1 rounded bg-[#EC4899]/22 border border-[#EC4899]/60 text-[10px] sm:text-[10.5px] font-medium text-[#FCE7F3] whitespace-nowrap">
              <span className="hidden sm:inline">Solte ou toque no corte [+]</span>
              <span className="sm:hidden">Toque no [+]</span>
              <button
                type="button"
                onClick={onClearDraggedTransition}
                className="hover:text-white cursor-pointer"
                title="Cancelar transição"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
          <button
            onClick={onToggleSnap}
            title="Ajuste magnético (Snap)"
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              snapEnabled
                ? 'bg-[#EC4899]/18 text-[#F472B6]'
                : 'text-[#8B95A8] hover:text-white'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ímã</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => onChangeZoom(Math.max(18, zoomPxPerSec * 0.8))}
              title="Diminuir zoom"
              className="text-[#8B95A8] hover:text-white cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={18}
              max={180}
              step={2}
              value={zoomPxPerSec}
              onChange={(e) => onChangeZoom(Number(e.target.value))}
              aria-label="Zoom da timeline"
              className="studio-slider hidden sm:block w-20"
            />
            <button
              onClick={() => onChangeZoom(Math.min(180, zoomPxPerSec * 1.25))}
              title="Aumentar zoom"
              className="text-[#8B95A8] hover:text-white cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Track Headers + Scrollable Track Lanes */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Track Headers Column (narrow on mobile for generous touch lanes) */}
        <div
          className="w-[92px] sm:w-[144px] lg:w-[168px] shrink-0 bg-[#14171E] border-r border-[#252A36] flex flex-col overflow-hidden"
        >
          {/* Spacer aligned with ruler */}
          <div className="h-6 shrink-0 border-b border-[#252A36] px-2.5 flex items-center text-[10px] font-medium text-[#64748B]">
            PISTAS
          </div>
          <div className="flex-1 overflow-hidden">
            {tracks.map((track) => {
              const Icon =
                track.type === 'text'
                  ? Type
                  : track.type === 'audio'
                    ? Music
                    : track.type === 'overlay'
                      ? Layers
                      : Film;
              return (
                <div
                  key={track.id}
                  style={{ height: track.height }}
                  className="border-b border-[#202530] px-2.5 flex flex-col justify-center gap-1"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-1.5 h-3.5 rounded-full shrink-0 ${
                        track.type === 'text'
                          ? 'bg-amber-400'
                          : track.type === 'audio'
                            ? 'bg-pink-500'
                            : track.type === 'overlay'
                              ? 'bg-sky-400'
                              : 'bg-emerald-400'
                      }`}
                    />
                    <Icon className="w-3 h-3 text-[#8B95A8] shrink-0" />
                    <span className="text-[10.5px] sm:text-[11px] font-medium text-[#CBD5E1] truncate">
                      {track.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {track.type !== 'audio' && (
                      <button
                        onClick={() => onToggleTrackFlag(track.id, 'hidden')}
                        title={track.hidden ? 'Mostrar pista' : 'Ocultar pista'}
                        className={`p-1 rounded cursor-pointer ${
                          track.hidden ? 'text-[#FF4D8D]' : 'text-[#64748B] hover:text-white'
                        }`}
                      >
                        {track.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      </button>
                    )}
                    {(track.type === 'audio' || track.type === 'video') && (
                      <button
                        onClick={() => onToggleTrackFlag(track.id, 'muted')}
                        title={track.muted ? 'Ativar áudio' : 'Mutar pista'}
                        className={`p-1 rounded cursor-pointer ${
                          track.muted ? 'text-[#FF4D8D]' : 'text-[#64748B] hover:text-white'
                        }`}
                      >
                        {track.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                      </button>
                    )}
                    <button
                      onClick={() => onToggleTrackFlag(track.id, 'locked')}
                      title={track.locked ? 'Desbloquear pista' : 'Bloquear pista'}
                      className={`p-1 rounded cursor-pointer ${
                        track.locked ? 'text-[#F59E0B]' : 'text-[#64748B] hover:text-white'
                      }`}
                    >
                      {track.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Scrollable Ruler & Lanes */}
        <div
          ref={scrollRef}
          onWheel={handleWheelZoom}
          onTouchStart={handleTouchStartZoom}
          onTouchMove={handleTouchMoveZoom}
          onTouchEnd={handleTouchEndZoom}
          onTouchCancel={handleTouchEndZoom}
          className="flex-1 overflow-x-auto overflow-y-auto relative bg-[#0A0A0C] lg:bg-[#0D0F14]"
          onClick={(e) => {
            if (e.target === e.currentTarget) onSelectClip(null);
          }}
        >
          <div style={{ width: timelineWidthPx, minHeight: '100%' }} className="relative">
            {/* Time Ruler */}
            <div
              onPointerDown={handleRulerPointerDown}
              className="h-6 sticky top-0 z-20 bg-[#14171E] border-b border-[#252A36] cursor-ew-resize relative"
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  style={{ left: sec * zoomPxPerSec }}
                  className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                >
                  <span className="text-[9.5px] font-mono tabular-nums text-[#64748B] pl-1 pt-0.5 whitespace-nowrap">
                    {String(Math.floor(sec / 60)).padStart(2, '0')}:
                    {String(sec % 60).padStart(2, '0')}
                  </span>
                  <div className="w-px h-2 bg-[#334155]" />
                </div>
              ))}
            </div>

            {/* Track Lanes */}
            {tracks.map((track) => {
              const trackClips = clips.filter((c) => c.trackId === track.id);
              return (
                <div
                  key={track.id}
                  data-track-id={track.id}
                  style={{ height: track.height }}
                  onDragOver={(e) => {
                    if (draggedAsset && !track.locked && isTrackCompatible(draggedAsset.kind, track.type)) {
                      e.preventDefault();
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedAsset && !track.locked && isTrackCompatible(draggedAsset.kind, track.type)) {
                      onDropAssetAt(draggedAsset, track.id, snapTime(clientXToTime(e.clientX)));
                      onClearDraggedAsset();
                    }
                  }}
                  onClick={(e) => {
                    if (e.target === e.currentTarget) {
                      onSelectClip(null);
                      onSeek(snapTime(clientXToTime(e.clientX)));
                    }
                  }}
                  className={`relative border-b border-[#1D222D] ${
                    track.locked ? 'opacity-65' : ''
                  }`}
                >
                  {trackClips.map((clip) => {
                    const selected = clip.id === selectedClipId;
                    const asset = clip.assetId ? assets[clip.assetId] : undefined;
                    const left = clip.start * zoomPxPerSec;
                    const width = Math.max(18, clip.duration * zoomPxPerSec);

                    const baseBg =
                      clip.kind === 'audio'
                        ? 'bg-[#3B1228] border-[#9D2B63]'
                        : clip.kind === 'text'
                          ? 'bg-[#362817] border-[#8A5A1E]'
                          : track.type === 'overlay'
                            ? 'bg-[#1E2B44] border-[#3B5998]'
                            : 'bg-[#1B2230] border-[#334155]';

                    return (
                      <div
                        key={clip.id}
                        style={{ left, width, top: 4, bottom: 4 }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectClip(clip.id);
                          if (track.locked) return;
                          interactionRef.current = {
                            mode: 'move',
                            clipId: clip.id,
                            startX: e.clientX,
                            origStart: clip.start,
                            origTrackId: clip.trackId,
                          };
                          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                        }}
                        className={`absolute rounded-[5px] border overflow-hidden cursor-grab active:cursor-grabbing group ${baseBg} ${
                          selected ? 'ring-2 ring-[#EC4899] border-[#EC4899] z-10' : ''
                        }`}
                      >
                        {/* Thumbnail strip for visual clips */}
                        {(clip.kind === 'image' || clip.kind === 'video') && asset?.thumbnail && (
                          <div
                            className="absolute inset-0 opacity-45 pointer-events-none"
                            style={{
                              backgroundImage: `url(${asset.thumbnail})`,
                              backgroundSize: 'auto 100%',
                              backgroundRepeat: 'repeat-x',
                            }}
                          />
                        )}

                        {/* Waveform visualization accurately sliced to clip source range */}
                        {clip.kind === 'audio' && asset?.waveform && asset.waveform.length > 0 && (() => {
                          const totalSrc = Math.max(0.1, asset.duration || clip.sourceDuration || 1);
                          const startRatio = Math.max(0, Math.min(0.98, clip.sourceStart / totalSrc));
                          const endRatio = Math.max(startRatio + 0.02, Math.min(1, (clip.sourceStart + clip.duration * clip.speed) / totalSrc));
                          const wf = asset.waveform;
                          const sIdx = Math.floor(startRatio * wf.length);
                          const eIdx = Math.max(sIdx + 1, Math.ceil(endRatio * wf.length));
                          const barCount = Math.max(12, Math.min(140, Math.floor(width / 4)));
                          const sliced = wf.slice(sIdx, eIdx);
                          return (
                            <div className="absolute inset-x-0 bottom-0 top-3 flex items-end gap-[1px] px-1 opacity-70 pointer-events-none">
                              {Array.from({ length: barCount }, (_, i) => {
                                const srcI = Math.min(sliced.length - 1, Math.floor((i / barCount) * sliced.length));
                                const peak = sliced[srcI] ?? 0.2;
                                return (
                                  <div
                                    key={i}
                                    style={{ height: `${Math.max(12, peak * 100)}%` }}
                                    className="flex-1 bg-[#EC4899] rounded-t-[1px]"
                                  />
                                );
                              })}
                            </div>
                          );
                        })()}

                        {/* Clip Label */}
                        <div className="relative z-[1] px-2 pt-0.5 flex items-center justify-between gap-1 pointer-events-none">
                          <span className="text-[10.5px] font-medium text-white truncate drop-shadow">
                            {clip.kind === 'text' ? clip.textStyle?.text || clip.name : clip.name}
                          </span>
                        </div>

                        {/* Transition markers */}
                        {clip.transitionIn.type !== 'none' && (
                          <div
                            title={`Transição entrada: ${clip.transitionIn.type}`}
                            className="absolute left-0 bottom-0 w-2 h-2 bg-[#EC4899] rotate-45 -translate-x-1 translate-y-1 pointer-events-none"
                          />
                        )}
                        {clip.transitionOut.type !== 'none' && (
                          <div
                            title={`Transição saída: ${clip.transitionOut.type}`}
                            className="absolute right-0 bottom-0 w-2 h-2 bg-[#FF4D8D] rotate-45 translate-x-1 translate-y-1 pointer-events-none"
                          />
                        )}

                        {/* Left / Right Trim Handles */}
                        {!track.locked && (
                          <>
                            <div
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                onSelectClip(clip.id);
                                interactionRef.current = {
                                  mode: 'trim-left',
                                  clipId: clip.id,
                                  lastX: e.clientX,
                                };
                                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                              }}
                              className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize bg-[#EC4899]/0 group-hover:bg-[#EC4899]/60 transition-colors z-10"
                            />
                            <div
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                onSelectClip(clip.id);
                                interactionRef.current = {
                                  mode: 'trim-right',
                                  clipId: clip.id,
                                  lastX: e.clientX,
                                };
                                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                              }}
                              className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize bg-[#EC4899]/0 group-hover:bg-[#EC4899]/60 transition-colors z-10"
                            />
                          </>
                        )}
                      </div>
                    );
                  })}

                  {/* Interactive Cut-Point Transition Drop Zones */}
                  {(track.type === 'video' || track.type === 'overlay') &&
                    !track.locked &&
                    (() => {
                      const sorted = [...trackClips].sort((a, b) => a.start - b.start);
                      const seams: Array<{
                        key: string;
                        xPx: number;
                        leftClipId: string | null;
                        rightClipId: string | null;
                        hasTransition: boolean;
                      }> = [];

                      for (let i = 0; i < sorted.length; i++) {
                        const cur = sorted[i];
                        const prev = i > 0 ? sorted[i - 1] : null;
                        const next = i < sorted.length - 1 ? sorted[i + 1] : null;

                        // Adjacent seam between prev and cur
                        if (prev && Math.abs(prev.start + prev.duration - cur.start) < 0.45) {
                          const mid = (prev.start + prev.duration + cur.start) / 2;
                          seams.push({
                            key: `seam-${prev.id}-${cur.id}`,
                            xPx: mid * zoomPxPerSec,
                            leftClipId: prev.id,
                            rightClipId: cur.id,
                            hasTransition:
                              prev.transitionOut.type !== 'none' ||
                              cur.transitionIn.type !== 'none',
                          });
                        } else if (draggedTransition) {
                          // Intro drop spot when dragging/arming a transition
                          seams.push({
                            key: `in-${cur.id}`,
                            xPx: cur.start * zoomPxPerSec,
                            leftClipId: null,
                            rightClipId: cur.id,
                            hasTransition: cur.transitionIn.type !== 'none',
                          });
                        }

                        // Outro drop spot when dragging/arming a transition
                        const hasNextSeam =
                          next && Math.abs(cur.start + cur.duration - next.start) < 0.45;
                        if (draggedTransition && !hasNextSeam) {
                          seams.push({
                            key: `out-${cur.id}`,
                            xPx: (cur.start + cur.duration) * zoomPxPerSec,
                            leftClipId: cur.id,
                            rightClipId: null,
                            hasTransition: cur.transitionOut.type !== 'none',
                          });
                        }
                      }

                      return seams.map((seam) => {
                        const isHovered = hoveredCutKey === seam.key;
                        return (
                          <button
                            key={seam.key}
                            type="button"
                            style={{ left: seam.xPx, top: '50%' }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setHoveredCutKey(seam.key);
                            }}
                            onDragLeave={() => {
                              setHoveredCutKey((prev) => (prev === seam.key ? null : prev));
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setHoveredCutKey(null);
                              const droppedType =
                                (e.dataTransfer.getData('text/plain') as TransitionId) ||
                                draggedTransition?.type;
                              if (droppedType) {
                                onDropTransitionOnCut(
                                  droppedType,
                                  draggedTransition?.duration ?? 0.5,
                                  seam.leftClipId,
                                  seam.rightClipId
                                );
                              }
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (draggedTransition) {
                                onDropTransitionOnCut(
                                  draggedTransition.type,
                                  draggedTransition.duration,
                                  seam.leftClipId,
                                  seam.rightClipId
                                );
                              }
                            }}
                            title={
                              draggedTransition
                                ? 'Solte ou clique para aplicar transição neste corte'
                                : seam.hasTransition
                                  ? 'Transição aplicada (arraste outra para substituir)'
                                  : 'Arraste uma transição para este corte'
                            }
                            aria-label="Aplicar transição neste corte"
                            className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center rounded-md border transition-all cursor-pointer ${
                              draggedTransition
                                ? `w-7 h-7 bg-[#DB2777] border-white text-white ${
                                    isHovered ? 'scale-125 bg-[#EC4899]' : 'tr-cut-pulse'
                                  }`
                                : seam.hasTransition
                                  ? 'w-5 h-5 bg-[#EC4899] border-white/80 text-white shadow-md hover:scale-115'
                                  : 'w-5 h-5 bg-[#1B1F28]/90 border-[#EC4899]/55 text-[#F472B6] hover:bg-[#DB2777] hover:text-white hover:scale-110'
                            }`}
                          >
                            <Plus className={`${draggedTransition ? 'w-4 h-4' : 'w-3 h-3'} stroke-[2.8]`} />
                          </button>
                        );
                      });
                    })()}

                  {/* Quick + add media button at the end of the main video track */}
                  {track.type === 'video' && onOpenImport && !track.locked && (() => {
                    const endSec = trackClips.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
                    return (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenImport();
                        }}
                        style={{ left: endSec * zoomPxPerSec + 10, top: '50%' }}
                        title="Adicionar novo vídeo ou foto"
                        aria-label="Adicionar novo vídeo ou foto"
                        className="absolute -translate-y-1/2 w-8 h-8 rounded-lg bg-white/10 hover:bg-[#EC4899] border border-white/25 text-white flex items-center justify-center transition-colors cursor-pointer z-10"
                      >
                        <Plus className="w-4 h-4 stroke-[2.6]" />
                      </button>
                    );
                  })()}
                </div>
              );
            })}

            {/* Playhead Needle (crisp white on mobile like InShot, pink on desktop) */}
            <div
              style={{ left: currentTime * zoomPxPerSec }}
              className="absolute top-0 bottom-0 w-[2px] bg-white lg:bg-[#FF4D8D] z-30 pointer-events-none shadow-[0_0_8px_rgba(255,255,255,0.65)] lg:shadow-none"
            >
              <div className="w-2.5 h-2.5 bg-white lg:bg-[#FF4D8D] -ml-[4px] rounded-b-[4px]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
