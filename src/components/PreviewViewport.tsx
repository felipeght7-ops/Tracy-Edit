import React, { useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  Maximize2,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  formatTimecode,
  type AspectRatioId,
  type TimelineClip,
} from '../types/editor';

interface PreviewViewportProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  aspectRatio: AspectRatioId;
  currentTime: number;
  totalDuration: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSeek: (t: number) => void;
  masterVolume: number;
  onChangeMasterVolume: (vol: number) => void;
  fps: number;
  selectedClip: TimelineClip | null;
  onDragClipOffset: (clipId: string, dx: number, dy: number) => void;
  onTransformClipGesture?: (clipId: string, scaleMul: number, rotDeltaDeg: number) => void;
  showCheckerboard: boolean;
  onToggleCheckerboard: () => void;
  hasClips?: boolean;
  onOpenImport?: () => void;
  onNewProject?: () => void;
}

export function PreviewViewport({
  canvasRef,
  aspectRatio,
  currentTime,
  totalDuration,
  isPlaying,
  onTogglePlay,
  onSeek,
  masterVolume,
  onChangeMasterVolume,
  fps,
  selectedClip,
  onDragClipOffset,
  onTransformClipGesture,
  showCheckerboard,
  onToggleCheckerboard,
  hasClips = true,
  onOpenImport,
  onNewProject,
}: PreviewViewportProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{ startX: number; startY: number } | null>(null);
  const pinchState = useRef<{ dist: number; angle: number } | null>(null);

  const aspectClass =
    aspectRatio === '9:16'
      ? 'aspect-[9/16] h-full max-h-full w-auto'
      : aspectRatio === '1:1'
        ? 'aspect-square h-full max-h-full w-auto'
        : aspectRatio === '4:5'
          ? 'aspect-[4/5] h-full max-h-full w-auto'
          : aspectRatio === '3:4'
            ? 'aspect-[3/4] h-full max-h-full w-auto'
            : aspectRatio === 'free'
              ? 'aspect-[16/10] w-full max-w-full max-h-full'
              : 'aspect-video w-full max-w-full max-h-full';

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!selectedClip || selectedClip.kind === 'audio') return;
    if (pinchState.current) return;
    dragState.current = { startX: e.clientX, startY: e.clientY };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pinchState.current) return;
    if (!dragState.current || !selectedClip || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dx = ((e.clientX - dragState.current.startX) / rect.width) * 2;
    const dy = ((e.clientY - dragState.current.startY) / rect.height) * 2;
    dragState.current = { startX: e.clientX, startY: e.clientY };
    onDragClipOffset(selectedClip.id, dx, dy);
  };

  const handlePointerUp = () => {
    dragState.current = null;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2 && selectedClip && selectedClip.kind !== 'audio') {
      dragState.current = null;
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const angle = (Math.atan2(t1.clientY - t0.clientY, t1.clientX - t0.clientX) * 180) / Math.PI;
      pinchState.current = { dist, angle };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2 && pinchState.current && selectedClip && onTransformClipGesture) {
      e.preventDefault();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const angle = (Math.atan2(t1.clientY - t0.clientY, t1.clientX - t0.clientX) * 180) / Math.PI;
      const scaleMul = pinchState.current.dist > 10 ? dist / pinchState.current.dist : 1;
      const rotDelta = angle - pinchState.current.angle;
      pinchState.current = { dist, angle };
      onTransformClipGesture(selectedClip.id, scaleMul, rotDelta);
    }
  };

  const handleTouchEnd = () => {
    pinchState.current = null;
  };

  const handleFullscreen = () => {
    if (!frameRef.current) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void frameRef.current.requestFullscreen().catch(() => {});
    }
  };

  const frameStep = 1 / fps;

  return (
    <section className="flex-1 min-w-0 flex flex-col bg-[#0A0A0C] lg:bg-[#0B0D11] overflow-hidden">
      {/* Main GPU Preview Area */}
      <div
        ref={frameRef}
        className="flex-1 min-h-0 flex items-center justify-center p-1.5 sm:p-4 md:p-6 overflow-hidden relative"
      >
        <div
          className={`${aspectClass} rounded-sm overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.65)] border border-white/10 lg:border-[#252A36] relative flex items-center justify-center ${
            showCheckerboard ? 'checkerboard-bg' : 'bg-black'
          }`}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchEnd}
            className={`w-full h-full object-contain block touch-none ${
              selectedClip && selectedClip.kind !== 'audio'
                ? 'cursor-move'
                : 'cursor-default'
            }`}
          />
        </div>
        {!hasClips && onOpenImport && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 bg-[#0B0D12]/82 text-center z-10">
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {onNewProject && (
                <button
                  onClick={onNewProject}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1C1C22] hover:bg-[#272730] border border-white/15 text-white text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-lg"
                >
                  <Plus className="w-4 h-4 text-[#F5B942]" />
                  <span>Novo projeto</span>
                </button>
              )}
              <button
                onClick={onOpenImport}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#EC4899] hover:bg-[#DB2777] text-white text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-lg"
              >
                <FolderPlus className="w-4 h-4 stroke-[2.2]" />
                <span>Adicionar mídia</span>
              </button>
            </div>
            <p className="text-[11.5px] text-[#94A3B8] max-w-[280px] leading-snug">
              Importe vídeos, fotos ou áudios do seu celular ou computador para começar.
            </p>
          </div>
        )}
      </div>

      {/* Transport Controls Bar */}
      <div className="h-10 lg:h-11 shrink-0 bg-[#101010] lg:bg-[#15181F] border-t border-white/10 lg:border-[#252A36] px-2.5 sm:px-4 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Timecode */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 sm:min-w-[160px] tabular-nums font-mono text-[11px] sm:text-[12px]">
          <span className="text-[#EC4899] font-medium">
            {formatTimecode(currentTime)}
          </span>
          <span className="text-[#475569]">/</span>
          <span className="text-[#8B95A8]">{formatTimecode(totalDuration)}</span>
        </div>

        {/* Center: Playback buttons */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => onSeek(0)}
            title="Ir para o início (Home)"
            className="p-1.5 rounded text-[#94A3B8] hover:text-white hover:bg-[#232836] transition-colors cursor-pointer"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onSeek(Math.max(0, currentTime - frameStep))}
            title="Frame anterior (←)"
            className="p-1.5 rounded text-[#94A3B8] hover:text-white hover:bg-[#232836] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={onTogglePlay}
            title="Reproduzir / Pausar (Espaço)"
            className="w-8 h-8 mx-1 rounded-full bg-white hover:bg-[#E2E8F0] text-[#180612] flex items-center justify-center transition-colors cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
          <button
            onClick={() => onSeek(Math.min(totalDuration, currentTime + frameStep))}
            title="Próximo frame (→)"
            className="p-1.5 rounded text-[#94A3B8] hover:text-white hover:bg-[#232836] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            onClick={() => onSeek(totalDuration)}
            title="Ir para o final (End)"
            className="p-1.5 rounded text-[#94A3B8] hover:text-white hover:bg-[#232836] transition-colors cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right: Volume + Transparency preview + Fullscreen */}
        <div className="flex items-center justify-end gap-1.5 sm:gap-2.5 min-w-0 sm:min-w-[160px]">
          <button
            onClick={onToggleCheckerboard}
            title="Alternar fundo xadrez (transparência)"
            className={`px-2 py-1 rounded text-[10.5px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              showCheckerboard
                ? 'border-[#EC4899] text-[#F472B6] bg-[#EC4899]/12'
                : 'border-[#252A36] text-[#8B95A8] hover:text-white'
            }`}
          >
            Alfa
          </button>

          <button
            onClick={() => onChangeMasterVolume(masterVolume > 0 ? 0 : 1)}
            title="Mutar / Ativar áudio master"
            className="text-[#94A3B8] hover:text-white cursor-pointer"
          >
            {masterVolume === 0 ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.05}
            value={masterVolume}
            onChange={(e) => onChangeMasterVolume(Number(e.target.value))}
            aria-label="Volume master"
            className="studio-slider w-16 hidden sm:block"
          />

          <button
            onClick={handleFullscreen}
            title="Tela cheia"
            className="p-1.5 rounded text-[#94A3B8] hover:text-white hover:bg-[#232836] transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
}
