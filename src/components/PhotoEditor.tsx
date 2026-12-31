import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Crop,
  Download,
  Film,
  FlipHorizontal,
  FlipVertical,
  Frame,
  ImagePlus,
  RotateCcw,
  RotateCw,
  Share2,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';

type PhotoTab = 'crop' | 'filter' | 'adjust' | 'text' | 'sticker' | 'border';
type PhotoAspect = 'free' | '1:1' | '4:5' | '9:16' | '16:9' | '3:4';

interface PhotoFilter {
  id: string;
  label: string;
  css: string;
  swatch: string;
}

const PHOTO_FILTERS: PhotoFilter[] = [
  { id: 'none', label: 'Original', css: '', swatch: 'linear-gradient(135deg,#475569,#1e293b)' },
  { id: 'cinema', label: 'Cinema', css: 'contrast(1.16) saturate(1.12) brightness(0.96)', swatch: 'linear-gradient(135deg,#0f172a,#d97706)' },
  { id: 'retro', label: 'Retrô', css: 'sepia(0.45) contrast(1.06) brightness(1.02)', swatch: 'linear-gradient(135deg,#92400e,#e7c593)' },
  { id: 'noir', label: 'Noir P&B', css: 'grayscale(1) contrast(1.32)', swatch: 'linear-gradient(135deg,#f8fafc,#09090b)' },
  { id: 'golden', label: 'Dourado', css: 'sepia(0.22) saturate(1.35) brightness(1.06)', swatch: 'linear-gradient(135deg,#f59e0b,#be185d)' },
  { id: 'cold', label: 'Frio', css: 'hue-rotate(15deg) saturate(0.85) brightness(1.03)', swatch: 'linear-gradient(135deg,#38bdf8,#1e3a5f)' },
  { id: 'pink', label: 'Rosa Vibe', css: 'saturate(1.28) hue-rotate(-14deg) contrast(1.08)', swatch: 'linear-gradient(135deg,#ec4899,#6366f1)' },
  { id: 'soft', label: 'Suave', css: 'contrast(0.9) brightness(1.08) saturate(0.92)', swatch: 'linear-gradient(135deg,#f9a8d4,#cbd5e1)' },
];

const BG_SWATCHES = ['#000000', '#FFFFFF', '#EC4899', '#1E1B4B', '#F5B942', '#0F172A', '#BE185D', '#10B981'];
const STICKERS = ['✨', '❤️', '🔥', '⭐', '💎', '🎬', '🎵', '🦋', '😍', '👑', '🎉', '🌸', '💯', '⚡', '🫶', '📸'];

interface PhotoOverlayItem {
  id: string;
  kind: 'text' | 'sticker';
  content: string;
  x: number; // 0..1
  y: number; // 0..1
  size: number;
  color: string;
  bold?: boolean;
  bg?: boolean;
}

interface PhotoState {
  aspect: PhotoAspect;
  rotation: number;
  straighten: number;
  flipX: boolean;
  flipY: boolean;
  filterId: string;
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  blur: number;
  vignette: number;
  borderSize: number;
  borderColor: string;
  overlays: PhotoOverlayItem[];
}

const DEFAULT_PHOTO_STATE: PhotoState = {
  aspect: 'free',
  rotation: 0,
  straighten: 0,
  flipX: false,
  flipY: false,
  filterId: 'none',
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  blur: 0,
  vignette: 0,
  borderSize: 0,
  borderColor: '#000000',
  overlays: [],
};

interface PhotoEditorProps {
  onBack: () => void;
  onSendToVideoEditor: (file: File) => void;
}

export function PhotoEditor({ onBack, onSendToVideoEditor }: PhotoEditorProps) {
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [imageName, setImageName] = useState('tracy-foto');
  const [state, setState] = useState<PhotoState>(DEFAULT_PHOTO_STATE);
  const [history, setHistory] = useState<PhotoState[]>([]);
  const [activeTab, setActiveTab] = useState<PhotoTab>('filter');
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [newText, setNewText] = useState('Tracy Edit');
  const [newTextColor, setNewTextColor] = useState('#FFFFFF');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);

  const notify = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg((prev) => (prev === msg ? null : prev)), 2500);
  };

  const commit = useCallback((updater: (prev: PhotoState) => PhotoState) => {
    setState((prev) => {
      setHistory((h) => [...h.slice(-20), prev]);
      return updater(prev);
    });
  }, []);

  const handlePickFile = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (imageSrc && imageSrc.startsWith('blob:')) URL.revokeObjectURL(imageSrc);
    const url = URL.createObjectURL(file);
    setImageName(file.name.replace(/\.[^.]+$/, '') || 'tracy-foto');
    setImageSrc(url);
    setState(DEFAULT_PHOTO_STATE);
    setHistory([]);
    setSelectedOverlayId(null);
  };

  useEffect(() => {
    return () => {
      if (imageSrc && imageSrc.startsWith('blob:')) URL.revokeObjectURL(imageSrc);
    };
  }, [imageSrc]);

  const drawCanvas = useCallback(
    (targetCanvas: HTMLCanvasElement | null, scaleMax = 1400) => {
      const img = imgRef.current;
      if (!targetCanvas || !img || !img.naturalWidth) return;

      const natW = img.naturalWidth;
      const natH = img.naturalHeight;
      const rotated90 = Math.abs(state.rotation) % 180 === 90;
      const baseW = rotated90 ? natH : natW;
      const baseH = rotated90 ? natW : natH;

      let outW = baseW;
      let outH = baseH;
      if (state.aspect !== 'free') {
        const map: Record<Exclude<PhotoAspect, 'free'>, number> = {
          '1:1': 1,
          '4:5': 4 / 5,
          '9:16': 9 / 16,
          '16:9': 16 / 9,
          '3:4': 3 / 4,
        };
        const r = map[state.aspect];
        if (baseW / baseH > r) {
          outW = baseW;
          outH = Math.round(baseW / r);
        } else {
          outH = baseH;
          outW = Math.round(baseH * r);
        }
      }

      const fit = Math.min(1, scaleMax / Math.max(outW, outH));
      const w = Math.max(1, Math.round(outW * fit));
      const h = Math.max(1, Math.round(outH * fit));
      targetCanvas.width = w;
      targetCanvas.height = h;

      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = state.borderColor;
      ctx.fillRect(0, 0, w, h);

      const pad = (state.borderSize / 100) * Math.min(w, h) * 0.28;
      const drawAreaW = Math.max(10, w - pad * 2);
      const drawAreaH = Math.max(10, h - pad * 2);

      // Compute image filter string
      const filterMeta = PHOTO_FILTERS.find((f) => f.id === state.filterId);
      const parts: string[] = [];
      if (filterMeta?.css) parts.push(filterMeta.css);
      if (state.brightness !== 0) parts.push(`brightness(${(1 + state.brightness * 0.6).toFixed(2)})`);
      if (state.contrast !== 0) parts.push(`contrast(${(1 + state.contrast * 0.7).toFixed(2)})`);
      if (state.saturation !== 0) parts.push(`saturate(${(1 + state.saturation).toFixed(2)})`);
      if (state.blur > 0) parts.push(`blur(${(state.blur * 12).toFixed(1)}px)`);
      ctx.save();
      ctx.beginPath();
      ctx.rect(pad, pad, drawAreaW, drawAreaH);
      ctx.clip();

      ctx.filter = parts.length > 0 ? parts.join(' ') : 'none';
      ctx.translate(w / 2, h / 2);
      ctx.rotate(((state.rotation + state.straighten) * Math.PI) / 180);
      ctx.scale(state.flipX ? -1 : 1, state.flipY ? -1 : 1);

      const imgScale = Math.min(drawAreaW / baseW, drawAreaH / baseH);
      const dw = natW * imgScale;
      const dh = natH * imgScale;
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();

      // Temperature tint
      if (Math.abs(state.temperature) > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle =
          state.temperature > 0
            ? `rgba(255, 160, 60, ${Math.min(0.45, state.temperature * 0.45)})`
            : `rgba(80, 170, 255, ${Math.min(0.45, -state.temperature * 0.45)})`;
        ctx.fillRect(pad, pad, drawAreaW, drawAreaH);
        ctx.restore();
      }

      // Vignette
      if (state.vignette > 0.01) {
        const grad = ctx.createRadialGradient(
          w / 2,
          h / 2,
          Math.min(w, h) * 0.25,
          w / 2,
          h / 2,
          Math.max(w, h) * 0.68
        );
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, state.vignette * 0.85)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      // Overlays (text & stickers)
      for (const ov of state.overlays) {
        const ox = ov.x * w;
        const oy = ov.y * h;
        const px = Math.max(14, (ov.size / 100) * Math.min(w, h) * 0.22);
        ctx.save();
        ctx.translate(ox, oy);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (ov.kind === 'sticker') {
          ctx.font = `${px * 1.45}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
          ctx.fillText(ov.content, 0, 0);
        } else {
          ctx.font = `${ov.bold !== false ? '700' : '500'} ${px}px "Plus Jakarta Sans", sans-serif`;
          if (ov.bg) {
            const tw = ctx.measureText(ov.content).width;
            ctx.fillStyle = 'rgba(0,0,0,0.62)';
            ctx.fillRect(-tw / 2 - px * 0.3, -px * 0.68, tw + px * 0.6, px * 1.36);
          }
          ctx.shadowColor = 'rgba(0,0,0,0.75)';
          ctx.shadowBlur = 10;
          ctx.fillStyle = ov.color;
          ctx.fillText(ov.content, 0, 0);
        }
        if (ov.id === selectedOverlayId && targetCanvas === canvasRef.current) {
          ctx.strokeStyle = '#EC4899';
          ctx.lineWidth = 2;
          ctx.strokeRect(-px * 1.2, -px * 0.85, px * 2.4, px * 1.7);
        }
        ctx.restore();
      }
    },
    [state, selectedOverlayId]
  );

  useEffect(() => {
    if (!imageSrc) return;
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      drawCanvas(canvasRef.current);
    };
    img.src = imageSrc;
  }, [imageSrc, drawCanvas]);

  useEffect(() => {
    drawCanvas(canvasRef.current);
  }, [state, selectedOverlayId, drawCanvas]);

  const exportBlob = async (): Promise<Blob | null> => {
    const off = document.createElement('canvas');
    drawCanvas(off, 2400);
    return new Promise((resolve) => off.toBlob((b) => resolve(b), 'image/png', 0.95));
  };

  const handleDownload = async () => {
    const blob = await exportBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${imageName}-editado.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    notify('Foto salva com sucesso!');
  };

  const handleShare = async () => {
    const blob = await exportBlob();
    if (!blob) return;
    const file = new File([blob], `${imageName}-editado.png`, { type: 'image/png' });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: imageName });
        return;
      } catch {
        // user canceled
      }
    }
    await handleDownload();
  };

  const handleSendToVideo = async () => {
    const blob = await exportBlob();
    if (!blob) return;
    const file = new File([blob], `${imageName}-editado.png`, { type: 'image/png' });
    onSendToVideoEditor(file);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current || state.overlays.length === 0) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    let found: PhotoOverlayItem | null = null;
    for (let i = state.overlays.length - 1; i >= 0; i--) {
      const ov = state.overlays[i];
      if (Math.hypot(ov.x - nx, ov.y - ny) < 0.14) {
        found = ov;
        break;
      }
    }
    if (found) {
      setSelectedOverlayId(found.id);
      dragRef.current = { id: found.id, startX: nx, startY: ny, origX: found.x, origY: found.y };
      e.currentTarget.setPointerCapture(e.pointerId);
    } else {
      setSelectedOverlayId(null);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    setState((prev) => ({
      ...prev,
      overlays: prev.overlays.map((ov) =>
        ov.id === d.id
          ? {
              ...ov,
              x: Math.max(0.05, Math.min(0.95, d.origX + (nx - d.startX))),
              y: Math.max(0.05, Math.min(0.95, d.origY + (ny - d.startY))),
            }
          : ov
      ),
    }));
  };

  return (
    <div className="h-screen w-screen bg-[#0A0B0F] text-white flex flex-col overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          handlePickFile(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Top Bar */}
      <header className="h-12 shrink-0 bg-[#141720] border-b border-[#252A36] px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={onBack}
            className="p-1.5 rounded-lg text-[#CBD5E1] hover:text-white hover:bg-[#232836] cursor-pointer"
            title="Voltar ao início"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="font-display font-bold text-[14px] truncate">Editor de Fotos</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => {
              setHistory((h) => {
                if (h.length === 0) return h;
                setState(h[h.length - 1]);
                return h.slice(0, -1);
              });
            }}
            disabled={history.length === 0}
            className="p-1.5 rounded text-[#94A3B8] hover:text-white disabled:opacity-30 cursor-pointer"
            title="Desfazer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          {imageSrc && (
            <>
              <button
                onClick={() => void handleSendToVideo()}
                title="Enviar para o editor de vídeo"
                className="hidden sm:flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1F2432] hover:bg-[#2A3142] text-[11.5px] font-medium text-white cursor-pointer"
              >
                <Film className="w-3.5 h-3.5 text-[#F5B942]" />
                <span>Usar em vídeo</span>
              </button>
              <button
                onClick={() => void handleShare()}
                className="p-1.5 rounded-lg bg-[#1F2432] hover:bg-[#2A3142] text-[#CBD5E1] hover:text-white cursor-pointer"
                title="Compartilhar"
              >
                <Share2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => void handleDownload()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#DB2777] hover:bg-[#EC4899] text-white text-[12px] font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Salvar</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Canvas Stage */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-4 overflow-hidden relative">
        {!imageSrc ? (
          <div className="flex flex-col items-center gap-4 text-center max-w-xs">
            <div className="w-16 h-16 rounded-2xl bg-[#EC4899]/18 border border-[#EC4899]/40 flex items-center justify-center">
              <ImagePlus className="w-8 h-8 text-[#F472B6]" />
            </div>
            <div>
              <h2 className="text-[16px] font-bold text-white">Escolha uma foto da galeria</h2>
              <p className="text-[12px] text-[#8B95A8] mt-1">
                Recorte, aplique filtros, textos, adesivos e bordas com salvamento em alta qualidade.
              </p>
            </div>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-5 py-2.5 rounded-xl bg-[#DB2777] hover:bg-[#EC4899] text-white text-[13px] font-semibold shadow-lg cursor-pointer"
            >
              Selecionar foto
            </button>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={() => {
              dragRef.current = null;
            }}
            className="max-w-full max-h-full rounded-lg shadow-2xl border border-[#252A36] touch-none"
          />
        )}

        {statusMsg && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-md bg-[#1D2430] border border-[#EC4899]/60 text-[11.5px] font-medium text-white shadow-xl">
            {statusMsg}
          </div>
        )}
      </div>

      {/* Bottom Controls Drawer */}
      {imageSrc && (
        <div className="shrink-0 bg-[#141720] border-t border-[#252A36]">
          <div className="max-h-[210px] overflow-y-auto p-3.5 space-y-3">
            {activeTab === 'crop' && (
              <div className="space-y-3">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {(['free', '1:1', '4:5', '9:16', '16:9', '3:4'] as PhotoAspect[]).map((ar) => (
                    <button
                      key={ar}
                      onClick={() => commit((p) => ({ ...p, aspect: ar }))}
                      className={`px-3 py-1.5 rounded-lg text-[11.5px] font-medium border shrink-0 cursor-pointer ${
                        state.aspect === ar
                          ? 'border-[#EC4899] bg-[#EC4899]/18 text-[#F472B6]'
                          : 'border-[#252A36] bg-[#0E1016] text-[#CBD5E1]'
                      }`}
                    >
                      {ar === 'free' ? 'Livre' : ar}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => commit((p) => ({ ...p, rotation: (p.rotation - 90) % 360 }))}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0E1016] border border-[#252A36] text-[11.5px] text-[#E2E8F0] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> -90°
                  </button>
                  <button
                    onClick={() => commit((p) => ({ ...p, rotation: (p.rotation + 90) % 360 }))}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0E1016] border border-[#252A36] text-[11.5px] text-[#E2E8F0] cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" /> +90°
                  </button>
                  <button
                    onClick={() => commit((p) => ({ ...p, flipX: !p.flipX }))}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11.5px] cursor-pointer ${
                      state.flipX
                        ? 'border-[#EC4899] text-[#F472B6] bg-[#EC4899]/15'
                        : 'border-[#252A36] bg-[#0E1016] text-[#E2E8F0]'
                    }`}
                  >
                    <FlipHorizontal className="w-3.5 h-3.5" /> Horizontal
                  </button>
                  <button
                    onClick={() => commit((p) => ({ ...p, flipY: !p.flipY }))}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11.5px] cursor-pointer ${
                      state.flipY
                        ? 'border-[#EC4899] text-[#F472B6] bg-[#EC4899]/15'
                        : 'border-[#252A36] bg-[#0E1016] text-[#E2E8F0]'
                    }`}
                  >
                    <FlipVertical className="w-3.5 h-3.5" /> Vertical
                  </button>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#CBD5E1]">
                    <span>Endireitar</span>
                    <span className="font-mono text-[#EC4899]">{state.straighten}°</span>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    step={1}
                    value={state.straighten}
                    onChange={(e) => setState((p) => ({ ...p, straighten: Number(e.target.value) }))}
                    className="studio-slider"
                  />
                </div>
              </div>
            )}

            {activeTab === 'filter' && (
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {PHOTO_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => commit((p) => ({ ...p, filterId: f.id }))}
                    className={`shrink-0 w-[72px] rounded-lg overflow-hidden border transition-colors cursor-pointer ${
                      state.filterId === f.id
                        ? 'border-[#EC4899] ring-1 ring-[#EC4899]/60'
                        : 'border-[#252A36]'
                    }`}
                  >
                    <div className="h-12 w-full" style={{ background: f.swatch }} />
                    <p className="text-[10.5px] py-1 text-center text-[#E2E8F0] bg-[#0E1016] truncate px-1">
                      {f.label}
                    </p>
                  </button>
                ))}
              </div>
            )}

            {activeTab === 'adjust' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5">
                {[
                  { key: 'brightness', label: 'Brilho', min: -1, max: 1 },
                  { key: 'contrast', label: 'Contraste', min: -1, max: 1 },
                  { key: 'saturation', label: 'Saturação', min: -1, max: 1 },
                  { key: 'temperature', label: 'Temperatura', min: -1, max: 1 },
                  { key: 'vignette', label: 'Vinheta', min: 0, max: 1 },
                  { key: 'blur', label: 'Desfoque', min: 0, max: 1 },
                ].map((s) => (
                  <div key={s.key} className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#CBD5E1]">{s.label}</span>
                      <span className="font-mono text-[#EC4899]">
                        {Math.round(state[s.key as keyof PhotoState] as number * 100)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={0.02}
                      value={state[s.key as keyof PhotoState] as number}
                      onChange={(e) =>
                        setState((p) => ({ ...p, [s.key]: Number(e.target.value) }))
                      }
                      className="studio-slider"
                    />
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'text' && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newText}
                    onChange={(e) => setNewText(e.target.value)}
                    placeholder="Digite seu texto..."
                    className="flex-1 bg-[#0E1016] border border-[#252A36] focus:border-[#EC4899] rounded-lg px-3 py-1.5 text-[12.5px] text-white outline-none"
                  />
                  <input
                    type="color"
                    value={newTextColor}
                    onChange={(e) => setNewTextColor(e.target.value)}
                    className="w-9 h-8 rounded bg-transparent border border-[#252A36] cursor-pointer"
                  />
                  <button
                    onClick={() => {
                      if (!newText.trim()) return;
                      const id = `txt-${Date.now()}`;
                      commit((p) => ({
                        ...p,
                        overlays: [
                          ...p.overlays,
                          { id, kind: 'text', content: newText.trim(), x: 0.5, y: 0.5, size: 52, color: newTextColor, bold: true, bg: false },
                        ],
                      }));
                      setSelectedOverlayId(id);
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-[#DB2777] text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Adicionar
                  </button>
                </div>
                {selectedOverlayId && (
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] text-[#94A3B8]">Tamanho</span>
                    <input
                      type="range"
                      min={20}
                      max={110}
                      value={state.overlays.find((o) => o.id === selectedOverlayId)?.size ?? 52}
                      onChange={(e) =>
                        setState((p) => ({
                          ...p,
                          overlays: p.overlays.map((o) =>
                            o.id === selectedOverlayId ? { ...o, size: Number(e.target.value) } : o
                          ),
                        }))
                      }
                      className="studio-slider flex-1"
                    />
                    <button
                      onClick={() => {
                        commit((p) => ({
                          ...p,
                          overlays: p.overlays.filter((o) => o.id !== selectedOverlayId),
                        }));
                        setSelectedOverlayId(null);
                      }}
                      className="p-1.5 rounded bg-[#2A1519] text-[#FCA5A5] cursor-pointer"
                      title="Remover item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'sticker' && (
              <div className="grid grid-cols-8 gap-2">
                {STICKERS.map((em) => (
                  <button
                    key={em}
                    onClick={() => {
                      const id = `stk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
                      commit((p) => ({
                        ...p,
                        overlays: [
                          ...p.overlays,
                          { id, kind: 'sticker', content: em, x: 0.5, y: 0.5, size: 48, color: '#fff' },
                        ],
                      }));
                      setSelectedOverlayId(id);
                    }}
                    className="h-10 rounded-lg bg-[#0E1016] hover:bg-[#1E2230] border border-[#252A36] text-[22px] flex items-center justify-center cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {activeTab === 'border' && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#CBD5E1]">Espessura da borda</span>
                    <span className="font-mono text-[#EC4899]">{state.borderSize}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={state.borderSize}
                    onChange={(e) => setState((p) => ({ ...p, borderSize: Number(e.target.value) }))}
                    className="studio-slider"
                  />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {BG_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      onClick={() => commit((p) => ({ ...p, borderColor: hex }))}
                      style={{ backgroundColor: hex }}
                      className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                        state.borderColor === hex ? 'border-[#EC4899] scale-110' : 'border-white/20'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    value={state.borderColor}
                    onChange={(e) => setState((p) => ({ ...p, borderColor: e.target.value }))}
                    className="w-8 h-7 rounded bg-transparent border border-[#252A36] cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Bottom Tool Tabs */}
          <nav className="h-14 border-t border-[#252A36] bg-[#101218] flex items-center justify-around px-1 overflow-x-auto">
            {(
              [
                ['crop', 'Recorte', Crop],
                ['filter', 'Filtros', Sparkles],
                ['adjust', 'Ajustes', SlidersHorizontal],
                ['text', 'Texto', Type],
                ['sticker', 'Adesivos', Smile],
                ['border', 'Bordas', Frame],
              ] as Array<[PhotoTab, string, typeof Crop]>
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`min-w-[56px] h-11 rounded-lg flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  activeTab === id
                    ? 'bg-[#EC4899]/18 text-[#F472B6]'
                    : 'text-[#8B95A8] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] font-medium leading-none">{label}</span>
              </button>
            ))}
            <button
              onClick={() => fileInputRef.current?.click()}
              className="min-w-[56px] h-11 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[#8B95A8] hover:text-white cursor-pointer"
            >
              <ImagePlus className="w-4 h-4" />
              <span className="text-[10px] font-medium leading-none">Trocar</span>
            </button>
          </nav>
        </div>
      )}
    </div>
  );
}
