import { useEffect, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  Check,
  Copy,
  Crop,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Gauge,
  Italic,
  Layers,
  Merge,
  Mic,
  Music,
  Palette,
  PictureInPicture2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Scissors,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Square,
  Sticker,
  Trash2,
  Type,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import {
  ASPECT_RATIO_LABELS,
  type AspectRatioId,
  type ClipMaskId,
  type ClipTextStyle,
  type EffectPresetId,
  type MediaAsset,
  type TextAnimationId,
  type TimelineClip,
  type TransitionId,
} from '../types/editor';
import { BUILTIN_AUDIO_LIBRARY, audioAssetFromBuiltin } from '../lib/audioSynth';
import {
  EFFECTS_CATALOG,
  TEXT_FONTS,
  TEXT_PRESETS,
  TRANSITIONS_CATALOG,
} from '../lib/effectsCatalog';
import type { SegmenterState } from '../lib/bgSegmenter';
import { VoiceRecorderPanel } from './VoiceRecorderPanel';

export type MobileToolId =
  | 'canvas'
  | 'music'
  | 'sticker'
  | 'text'
  | 'filter'
  | 'pip'
  | 'precut'
  | 'speed'
  | 'crop'
  | 'volume'
  | 'background'
  | 'effects'
  | 'animation';

interface MobileEditorDockProps {
  aspectRatio: AspectRatioId;
  onChangeAspectRatio: (ar: AspectRatioId) => void;
  selectedClip: TimelineClip | null;
  onClearSelectedClip: () => void;
  onUpdateClip: (clipId: string, updater: (c: TimelineClip) => TimelineClip) => void;
  onCommitHistory: () => void;
  onResolveVisualClipId: () => string | null;
  onSelectClip: (clipId: string | null) => void;
  onSplitAtPlayhead: () => void;
  onDeleteClip: (clipId: string) => void;
  onDuplicateSelected: () => void;
  onReplaceClip: (clipId: string) => void;
  onFreezeFrame: (clipId: string) => void;
  onDetachAudio: (clipId: string) => void;
  onMergeWithNext: (clipId: string) => void;
  onMakePip: (clipId: string) => void;
  onOpenImport: () => void;
  onAddAssetToTimeline: (asset: MediaAsset) => void;
  onAddTextPreset: (presetIndex: number) => void;
  onAddSticker: (emoji: string) => void;
  onTrimClip: (clipId: string, edge: 'left' | 'right', deltaSec: number) => void;
  onActivateBgRemoval: () => void;
  bgSegmenterState: SegmenterState;
  onEnsureSegmenter: () => void;
  imageAssets: MediaAsset[];
  onShowToast: (msg: string) => void;
}

const MAIN_TOOLS: Array<{ id: MobileToolId; label: string; icon: typeof Square }> = [
  { id: 'canvas', label: 'Canvas', icon: Square },
  { id: 'music', label: 'Música', icon: Music },
  { id: 'sticker', label: 'Adesivo', icon: Sticker },
  { id: 'text', label: 'Texto', icon: Type },
  { id: 'filter', label: 'Filtro', icon: Palette },
  { id: 'pip', label: 'PIP', icon: PictureInPicture2 },
  { id: 'precut', label: 'Pré-corte', icon: Scissors },
  { id: 'speed', label: 'Velocidade', icon: Gauge },
  { id: 'crop', label: 'Recortar', icon: Crop },
  { id: 'volume', label: 'Volume', icon: Volume2 },
  { id: 'background', label: 'Fundo', icon: Eraser },
  { id: 'effects', label: 'Efeitos', icon: Sparkles },
];

const ASPECT_OPTIONS: Array<{ id: AspectRatioId; short: string; sub: string }> = [
  { id: '9:16', short: '9:16', sub: 'Reels' },
  { id: '16:9', short: '16:9', sub: 'YouTube' },
  { id: '1:1', short: '1:1', sub: 'Post' },
  { id: '4:5', short: '4:5', sub: 'Feed' },
  { id: '3:4', short: '3:4', sub: 'Vertical' },
  { id: 'free', short: 'Livre', sub: 'Flex' },
];

const STICKER_EMOJIS = [
  '🔥', '❤️', '✨', '😍', '🎉', '⭐', '💖', '👑',
  '😂', '🙌', '💯', '🎬', '🎵', '🎶', '⚡', '🌈',
  '🦋', '🌸', '💥', '🚀', '💎', '📍', '✅', '👉',
];

const TEXT_COLORS = [
  '#FFFFFF', '#000000', '#EC4899', '#F472B6', '#F5B942',
  '#FFE135', '#EF4444', '#22C55E', '#38BDF8', '#A855F7',
];

const MASK_OPTIONS: Array<{ id: ClipMaskId; label: string }> = [
  { id: 'none', label: 'Livre' },
  { id: 'circle', label: 'Círculo' },
  { id: 'rounded', label: 'Arred.' },
  { id: 'diamond', label: 'Diamante' },
  { id: 'heart', label: 'Coração' },
];

const TEXT_ANIMS: Array<{ id: TextAnimationId; label: string }> = [
  { id: 'none', label: 'Nenhuma' },
  { id: 'fade', label: 'Fade' },
  { id: 'pop', label: 'Pop' },
  { id: 'slide_up', label: 'Subir' },
  { id: 'typewriter', label: 'Digitar' },
];

const SPEED_PRESETS = [0.5, 1, 1.5, 2, 3];

export function MobileEditorDock({
  aspectRatio,
  onChangeAspectRatio,
  selectedClip,
  onClearSelectedClip,
  onUpdateClip,
  onCommitHistory,
  onResolveVisualClipId,
  onSelectClip,
  onSplitAtPlayhead,
  onDeleteClip,
  onDuplicateSelected,
  onReplaceClip,
  onFreezeFrame,
  onDetachAudio,
  onMergeWithNext,
  onMakePip,
  onOpenImport,
  onAddAssetToTimeline,
  onAddTextPreset,
  onAddSticker,
  onTrimClip,
  onActivateBgRemoval,
  bgSegmenterState,
  onEnsureSegmenter,
  imageAssets,
  onShowToast,
}: MobileEditorDockProps) {
  const [activeTool, setActiveTool] = useState<MobileToolId | null>(null);
  const [forceMainMenu, setForceMainMenu] = useState(false);
  const [musicSubTab, setMusicSubTab] = useState<'tracks' | 'sfx' | 'mine' | 'record' | 'extract'>('tracks');
  const [textSubTab, setTextSubTab] = useState<'style' | 'color' | 'anim' | 'presets'>('style');
  const [effectCategory, setEffectCategory] = useState<'Todos' | 'Cinema' | 'Cor' | 'Estilizado'>('Todos');
  const [transitionSide, setTransitionSide] = useState<'in' | 'out'>('in');
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);

  // Reset main-menu override when selection changes
  useEffect(() => {
    setForceMainMenu(false);
  }, [selectedClip?.id]);

  const showClipContext = Boolean(selectedClip) && !forceMainMenu && !activeTool;

  const ensureVisualClip = (): string | null => {
    const id = onResolveVisualClipId();
    if (!id) {
      onShowToast('Adicione um vídeo ou foto primeiro.');
      return null;
    }
    if (selectedClip?.id !== id) onSelectClip(id);
    return id;
  };

  const openTool = (tool: MobileToolId) => {
    if (tool === 'background') {
      onActivateBgRemoval();
    }
    setActiveTool(tool);
  };

  const closeTool = () => {
    onCommitHistory();
    setActiveTool(null);
  };

  const patchText = (patch: Partial<ClipTextStyle>) => {
    if (!selectedClip || selectedClip.kind !== 'text' || !selectedClip.textStyle) return;
    onUpdateClip(selectedClip.id, (c) =>
      c.textStyle ? { ...c, textStyle: { ...c.textStyle, ...patch } } : c
    );
  };

  const handleAddBuiltinAudio = async (trackId: string) => {
    const meta = BUILTIN_AUDIO_LIBRARY.find((t) => t.id === trackId);
    if (!meta) return;
    setLoadingAudioId(trackId);
    try {
      const asset = await audioAssetFromBuiltin(meta);
      onAddAssetToTimeline(asset);
    } finally {
      setLoadingAudioId(null);
    }
  };

  const toolTitle = (t: MobileToolId): string => {
    switch (t) {
      case 'canvas': return 'Canvas e Proporção';
      case 'music': return 'Música e Áudio';
      case 'sticker': return 'Adesivos';
      case 'text': return 'Texto e Estilo';
      case 'filter': return 'Filtros e Cor';
      case 'pip': return 'PIP e Máscaras';
      case 'precut': return 'Pré-corte';
      case 'speed': return 'Velocidade';
      case 'crop': return 'Recortar e Girar';
      case 'volume': return 'Volume e Áudio';
      case 'background': return 'Remover Fundo';
      case 'effects': return 'Efeitos Visuais';
      case 'animation': return 'Animação / Transição';
    }
  };

  const renderPanelContent = () => {
    if (!activeTool) return null;

    if (activeTool === 'canvas') {
      const target = selectedClip && selectedClip.kind !== 'audio' ? selectedClip : null;
      return (
        <div className="space-y-3.5">
          <div className="grid grid-cols-3 gap-2">
            {ASPECT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                onClick={() => onChangeAspectRatio(opt.id)}
                title={ASPECT_RATIO_LABELS[opt.id]}
                className={`py-2.5 px-2 rounded-xl border text-center transition-colors cursor-pointer ${
                  aspectRatio === opt.id
                    ? 'bg-[#EC4899]/20 border-[#EC4899] text-white'
                    : 'bg-white/5 border-white/10 text-white/75 hover:bg-white/10'
                }`}
              >
                <div className="text-[13px] font-bold">{opt.short}</div>
                <div className="text-[10px] text-white/55">{opt.sub}</div>
              </button>
            ))}
          </div>
          {target && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] text-white/70">
                <span>Zoom / Enquadramento</span>
                <span className="tabular-nums">{Math.round(target.transform.scale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={3}
                step={0.02}
                value={target.transform.scale}
                onChange={(e) =>
                  onUpdateClip(target.id, (c) => ({
                    ...c,
                    transform: { ...c.transform, scale: Number(e.target.value) },
                  }))
                }
                className="studio-slider w-full"
              />
            </div>
          )}
        </div>
      );
    }

    if (activeTool === 'music') {
      const tracks = BUILTIN_AUDIO_LIBRARY.filter((a) => a.category === 'Trilhas' || a.category === 'Ambiente');
      const sfx = BUILTIN_AUDIO_LIBRARY.filter((a) => a.category === 'Efeitos Sonoros');
      return (
        <div className="space-y-3">
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                ['tracks', 'Músicas'],
                ['sfx', 'SFX'],
                ['mine', 'Minha'],
                ['record', 'Gravar'],
                ['extract', 'Extrair'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setMusicSubTab(id)}
                className={`px-3 py-1.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  musicSubTab === id
                    ? 'bg-[#EC4899] text-white'
                    : 'bg-white/8 text-white/70 hover:bg-white/14'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {musicSubTab === 'tracks' && (
            <div className="space-y-1.5">
              {tracks.map((a) => (
                <button
                  key={a.id}
                  onClick={() => void handleAddBuiltinAudio(a.id)}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/8 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold text-white truncate">{a.name}</div>
                    <div className="text-[10.5px] text-white/50">
                      {a.category} • {a.duration.toFixed(0)}s
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#EC4899] text-white text-[11px] font-semibold shrink-0">
                    {loadingAudioId === a.id ? '...' : 'Usar'}
                  </span>
                </button>
              ))}
            </div>
          )}

          {musicSubTab === 'sfx' && (
            <div className="grid grid-cols-2 gap-2">
              {sfx.map((a) => (
                <button
                  key={a.id}
                  onClick={() => void handleAddBuiltinAudio(a.id)}
                  className="px-3 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/8 text-left cursor-pointer"
                >
                  <div className="text-[12px] font-semibold text-white truncate">{a.name}</div>
                  <div className="text-[10px] text-[#F472B6] mt-0.5">
                    {loadingAudioId === a.id ? 'Gerando...' : `+ ${a.duration.toFixed(1)}s`}
                  </div>
                </button>
              ))}
            </div>
          )}

          {musicSubTab === 'mine' && (
            <button
              onClick={onOpenImport}
              className="w-full py-5 rounded-xl border border-dashed border-[#EC4899]/60 bg-[#EC4899]/10 text-white flex flex-col items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-5 h-5 text-[#F472B6]" />
              <span className="text-[13px] font-semibold">Importar música do celular</span>
              <span className="text-[11px] text-white/55">MP3, WAV, M4A, AAC</span>
            </button>
          )}

          {musicSubTab === 'record' && (
            <VoiceRecorderPanel onRecorded={onAddAssetToTimeline} />
          )}

          {musicSubTab === 'extract' && (
            <div className="space-y-2.5 text-center py-2">
              <p className="text-[12px] text-white/70">
                Separa o áudio do vídeo selecionado para editar e mixar na pista de áudio.
              </p>
              <button
                onClick={() => {
                  const vidId = selectedClip?.kind === 'video' ? selectedClip.id : ensureVisualClip();
                  if (vidId) {
                    onDetachAudio(vidId);
                    closeTool();
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-[#EC4899] hover:bg-[#DB2777] text-white font-semibold text-[13px] cursor-pointer"
              >
                Extrair áudio do vídeo
              </button>
            </div>
          )}
        </div>
      );
    }

    if (activeTool === 'sticker') {
      return (
        <div className="grid grid-cols-6 gap-2">
          {STICKER_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              onClick={() => {
                onAddSticker(emoji);
                closeTool();
              }}
              className="h-11 rounded-xl bg-white/6 hover:bg-white/15 active:scale-95 text-[24px] flex items-center justify-center transition-all cursor-pointer"
            >
              {emoji}
            </button>
          ))}
        </div>
      );
    }

    if (activeTool === 'text') {
      const ts = selectedClip?.kind === 'text' ? selectedClip.textStyle : undefined;
      return (
        <div className="space-y-3">
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                ['style', 'Estilo'],
                ['color', 'Cor'],
                ['anim', 'Animação'],
                ['presets', 'Modelos'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTextSubTab(id)}
                className={`px-3 py-1.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  textSubTab === id
                    ? 'bg-[#EC4899] text-white'
                    : 'bg-white/8 text-white/70'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {!ts && textSubTab !== 'presets' ? (
            <div className="space-y-2.5 py-1">
              <button
                onClick={() => onAddTextPreset(0)}
                className="w-full py-2.5 rounded-xl bg-[#EC4899] hover:bg-[#DB2777] text-white font-semibold text-[13px] cursor-pointer"
              >
                + Adicionar novo texto
              </button>
              <div className="grid grid-cols-2 gap-2">
                {TEXT_PRESETS.slice(1).map((p, idx) => (
                  <button
                    key={p.id}
                    onClick={() => onAddTextPreset(idx + 1)}
                    className="px-2.5 py-2 rounded-xl bg-white/6 border border-white/10 text-[11.5px] text-white/85 font-medium cursor-pointer truncate"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          ) : textSubTab === 'presets' ? (
            <div className="space-y-1.5">
              {TEXT_PRESETS.map((p, idx) => (
                <button
                  key={p.id}
                  onClick={() => onAddTextPreset(idx)}
                  className="w-full px-3 py-2.5 rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 text-left cursor-pointer"
                >
                  <div className="text-[12px] font-bold text-white">{p.label}</div>
                  <div className="text-[11px] text-white/55 truncate">{p.sample}</div>
                </button>
              ))}
            </div>
          ) : ts && selectedClip ? (
            <>
              {textSubTab === 'style' && (
                <div className="space-y-2.5">
                  <textarea
                    rows={2}
                    value={ts.text}
                    onChange={(e) => patchText({ text: e.target.value })}
                    placeholder="Digite seu texto..."
                    className="w-full rounded-xl bg-white/8 border border-white/15 px-3 py-2 text-[13px] text-white outline-none focus:border-[#EC4899] resize-none"
                  />
                  <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                    {TEXT_FONTS.map((f) => (
                      <button
                        key={f}
                        onClick={() => patchText({ fontFamily: f })}
                        style={{ fontFamily: f }}
                        className={`px-2.5 py-1.5 rounded-lg text-[11.5px] whitespace-nowrap shrink-0 border cursor-pointer ${
                          ts.fontFamily === f
                            ? 'bg-[#EC4899]/20 border-[#EC4899] text-white'
                            : 'bg-white/6 border-white/10 text-white/75'
                        }`}
                      >
                        {f.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => patchText({ bold: !ts.bold })}
                      className={`p-2 rounded-lg border cursor-pointer ${ts.bold ? 'bg-[#EC4899] border-[#EC4899] text-white' : 'bg-white/6 border-white/10 text-white/70'}`}
                      aria-label="Negrito"
                    >
                      <Bold className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => patchText({ italic: !ts.italic })}
                      className={`p-2 rounded-lg border cursor-pointer ${ts.italic ? 'bg-[#EC4899] border-[#EC4899] text-white' : 'bg-white/6 border-white/10 text-white/70'}`}
                      aria-label="Itálico"
                    >
                      <Italic className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => patchText({ shadow: !ts.shadow })}
                      className={`px-2.5 py-2 rounded-lg text-[11px] font-semibold border cursor-pointer ${ts.shadow ? 'bg-[#EC4899]/25 border-[#EC4899] text-white' : 'bg-white/6 border-white/10 text-white/70'}`}
                    >
                      Sombra
                    </button>
                    <div className="flex-1" />
                    {(['left', 'center', 'right'] as const).map((al) => {
                      const AIcon = al === 'left' ? AlignLeft : al === 'center' ? AlignCenter : AlignRight;
                      return (
                        <button
                          key={al}
                          onClick={() => patchText({ align: al })}
                          className={`p-2 rounded-lg border cursor-pointer ${ts.align === al ? 'bg-white/20 border-white/40 text-white' : 'bg-white/6 border-white/10 text-white/60'}`}
                        >
                          <AIcon className="w-3.5 h-3.5" />
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10.5px] text-white/65">
                        <span>Tamanho</span>
                        <span>{ts.fontSize}</span>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={160}
                        value={ts.fontSize}
                        onChange={(e) => patchText({ fontSize: Number(e.target.value) })}
                        className="studio-slider w-full"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10.5px] text-white/65">
                        <span>Espaçamento</span>
                        <span>{ts.letterSpacing ?? 0}</span>
                      </div>
                      <input
                        type="range"
                        min={-4}
                        max={24}
                        value={ts.letterSpacing ?? 0}
                        onChange={(e) => patchText({ letterSpacing: Number(e.target.value) })}
                        className="studio-slider w-full"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10.5px] text-white/65">
                      <span>Duração na timeline</span>
                      <span>{selectedClip.duration.toFixed(1)}s</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={20}
                      step={0.1}
                      value={selectedClip.duration}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({ ...c, duration: Number(e.target.value) }))
                      }
                      className="studio-slider w-full"
                    />
                  </div>
                </div>
              )}

              {textSubTab === 'color' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-white/65">Cor do texto</span>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {TEXT_COLORS.map((col) => (
                        <button
                          key={col}
                          onClick={() => patchText({ color: col })}
                          style={{ backgroundColor: col }}
                          className={`w-7 h-7 rounded-full shrink-0 border-2 cursor-pointer ${
                            ts.color.toUpperCase() === col ? 'border-[#EC4899] scale-110' : 'border-white/25'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10.5px] text-white/65">
                        <span>Contorno</span>
                        <span>{ts.outlineWidth}px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={12}
                        value={ts.outlineWidth}
                        onChange={(e) => patchText({ outlineWidth: Number(e.target.value) })}
                        className="studio-slider w-full"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10.5px] text-white/65">
                        <span>Fundo</span>
                        <span>{Math.round(ts.bgOpacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={ts.bgOpacity}
                        onChange={(e) => patchText({ bgOpacity: Number(e.target.value) })}
                        className="studio-slider w-full"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10.5px] text-white/65">
                      <span>Opacidade</span>
                      <span>{Math.round(selectedClip.transform.opacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={selectedClip.transform.opacity}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          transform: { ...c.transform, opacity: Number(e.target.value) },
                        }))
                      }
                      className="studio-slider w-full"
                    />
                  </div>
                </div>
              )}

              {textSubTab === 'anim' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-white/70">Entrada</span>
                    <div className="grid grid-cols-5 gap-1.5">
                      {TEXT_ANIMS.map((an) => (
                        <button
                          key={an.id}
                          onClick={() => patchText({ animation: an.id })}
                          className={`py-2 px-1 rounded-lg text-[10.5px] font-medium border cursor-pointer ${
                            ts.animation === an.id
                              ? 'bg-[#EC4899]/25 border-[#EC4899] text-white'
                              : 'bg-white/6 border-white/10 text-white/70'
                          }`}
                        >
                          {an.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-white/70">Saída</span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {TEXT_ANIMS.slice(0, 4).map((an) => (
                        <button
                          key={an.id}
                          onClick={() => patchText({ animationOut: an.id })}
                          className={`py-2 px-1 rounded-lg text-[10.5px] font-medium border cursor-pointer ${
                            (ts.animationOut ?? 'fade') === an.id
                              ? 'bg-[#EC4899]/25 border-[#EC4899] text-white'
                              : 'bg-white/6 border-white/10 text-white/70'
                          }`}
                        >
                          {an.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      );
    }

    if (activeTool === 'filter') {
      const target = selectedClip && (selectedClip.kind === 'video' || selectedClip.kind === 'image') ? selectedClip : null;
      return (
        <div className="space-y-3">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {EFFECTS_CATALOG.map((ef) => {
              const isAct = target?.effect === ef.id;
              return (
                <button
                  key={ef.id}
                  onClick={() => {
                    const id = ensureVisualClip();
                    if (id) onUpdateClip(id, (c) => ({ ...c, effect: ef.id as EffectPresetId }));
                  }}
                  className={`shrink-0 w-[62px] flex flex-col items-center gap-1 cursor-pointer`}
                >
                  <div
                    style={{ background: ef.swatch }}
                    className={`w-12 h-12 rounded-xl border-2 transition-transform ${
                      isAct ? 'border-[#EC4899] scale-105' : 'border-white/15'
                    }`}
                  />
                  <span className={`text-[10px] truncate w-full text-center ${isAct ? 'text-[#F472B6] font-semibold' : 'text-white/70'}`}>
                    {ef.name.split(' ')[0]}
                  </span>
                </button>
              );
            })}
          </div>
          {target && (
            <div className="space-y-2.5">
              <div className="space-y-1">
                <div className="flex justify-between text-[10.5px] text-white/65">
                  <span>Intensidade do filtro</span>
                  <span>{Math.round(target.effectIntensity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={target.effectIntensity}
                  onChange={(e) => onUpdateClip(target.id, (c) => ({ ...c, effectIntensity: Number(e.target.value) }))}
                  className="studio-slider w-full"
                />
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                {(
                  [
                    ['exposure', 'Brilho', -1, 1],
                    ['contrast', 'Contraste', -1, 1],
                    ['saturation', 'Saturação', -1, 1],
                    ['temperature', 'Temperatura', -1, 1],
                    ['sharpness', 'Nitidez', 0, 1],
                    ['vignette', 'Vinheta', 0, 1],
                  ] as const
                ).map(([key, label, min, max]) => (
                  <div key={key} className="space-y-0.5">
                    <div className="flex justify-between text-[10px] text-white/60">
                      <span>{label}</span>
                      <span>{Math.round((target.color[key] ?? 0) * 100)}</span>
                    </div>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={0.05}
                      value={target.color[key] ?? 0}
                      onChange={(e) =>
                        onUpdateClip(target.id, (c) => ({
                          ...c,
                          color: { ...c.color, [key]: Number(e.target.value) },
                        }))
                      }
                      className="studio-slider w-full"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (activeTool === 'pip') {
      const target = selectedClip && (selectedClip.kind === 'video' || selectedClip.kind === 'image') ? selectedClip : null;
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onOpenImport}
              className="py-2.5 px-3 rounded-xl bg-[#EC4899] hover:bg-[#DB2777] text-white font-semibold text-[12px] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Importar camada
            </button>
            <button
              onClick={() => {
                const id = ensureVisualClip();
                if (id) onMakePip(id);
              }}
              className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/16 border border-white/12 text-white font-semibold text-[12px] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Layers className="w-4 h-4 text-[#F472B6]" />
              Virar PiP
            </button>
          </div>
          {target && (
            <>
              <div className="space-y-1.5">
                <span className="text-[11px] text-white/65">Máscara</span>
                <div className="grid grid-cols-5 gap-1.5">
                  {MASK_OPTIONS.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => onUpdateClip(target.id, (c) => ({ ...c, mask: m.id }))}
                      className={`py-2 px-1 rounded-lg text-[10.5px] font-medium border cursor-pointer ${
                        (target.mask ?? 'none') === m.id
                          ? 'bg-[#EC4899]/25 border-[#EC4899] text-white'
                          : 'bg-white/6 border-white/10 text-white/70'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[10.5px] text-white/65">
                  <span>Opacidade</span>
                  <span>{Math.round(target.transform.opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={target.transform.opacity}
                  onChange={(e) =>
                    onUpdateClip(target.id, (c) => ({
                      ...c,
                      transform: { ...c.transform, opacity: Number(e.target.value) },
                    }))
                  }
                  className="studio-slider w-full"
                />
              </div>
            </>
          )}
        </div>
      );
    }

    if (activeTool === 'precut') {
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onSplitAtPlayhead}
              className="py-2.5 rounded-xl bg-[#EC4899] text-white font-semibold text-[12.5px] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Scissors className="w-4 h-4" />
              Dividir na agulha
            </button>
            <button
              onClick={() => selectedClip && onMergeWithNext(selectedClip.id)}
              disabled={!selectedClip}
              className="py-2.5 rounded-xl bg-white/10 border border-white/12 text-white font-semibold text-[12.5px] flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
            >
              <Merge className="w-4 h-4" />
              Mesclar
            </button>
          </div>
          {selectedClip && (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5 rounded-xl bg-white/5 p-2.5">
                <div className="text-[10.5px] text-white/60 text-center">Aparar início</div>
                <div className="flex justify-center gap-2">
                  <button
                    onClick={() => onTrimClip(selectedClip.id, 'left', -0.2)}
                    className="px-2.5 py-1 rounded-lg bg-white/10 text-white text-[11.5px] font-bold cursor-pointer"
                  >
                    -0.2s
                  </button>
                  <button
                    onClick={() => onTrimClip(selectedClip.id, 'left', 0.2)}
                    className="px-2.5 py-1 rounded-lg bg-white/10 text-white text-[11.5px] font-bold cursor-pointer"
                  >
                    +0.2s
                  </button>
                </div>
              </div>
              <div className="space-y-1.5 rounded-xl bg-white/5 p-2.5">
                <div className="text-[10.5px] text-white/60 text-center">Aparar fim</div>
                <div className="flex justify-center gap-2">
                  <button
                    onClick={() => onTrimClip(selectedClip.id, 'right', -0.2)}
                    className="px-2.5 py-1 rounded-lg bg-white/10 text-white text-[11.5px] font-bold cursor-pointer"
                  >
                    -0.2s
                  </button>
                  <button
                    onClick={() => onTrimClip(selectedClip.id, 'right', 0.2)}
                    className="px-2.5 py-1 rounded-lg bg-white/10 text-white text-[11.5px] font-bold cursor-pointer"
                  >
                    +0.2s
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      );
    }

    if (activeTool === 'speed') {
      const target = selectedClip && selectedClip.kind !== 'text' ? selectedClip : null;
      if (!target) {
        return <p className="text-[12px] text-white/60 text-center py-4">Selecione um vídeo ou áudio na linha do tempo.</p>;
      }
      return (
        <div className="space-y-3.5">
          <div className="flex justify-between items-center">
            <span className="text-[12px] text-white/75">Velocidade</span>
            <span className="text-[16px] font-bold text-[#F472B6] tabular-nums">{target.speed.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min={0.25}
            max={4}
            step={0.05}
            value={target.speed}
            onChange={(e) => {
              const spd = Number(e.target.value);
              onUpdateClip(target.id, (c) => {
                const srcLen = c.duration * c.speed;
                return { ...c, speed: spd, duration: Math.max(0.25, srcLen / spd) };
              });
            }}
            className="studio-slider w-full"
          />
          <div className="grid grid-cols-5 gap-1.5">
            {SPEED_PRESETS.map((sp) => (
              <button
                key={sp}
                onClick={() =>
                  onUpdateClip(target.id, (c) => {
                    const srcLen = c.duration * c.speed;
                    return { ...c, speed: sp, duration: Math.max(0.25, srcLen / sp) };
                  })
                }
                className={`py-2 rounded-lg text-[12px] font-semibold border cursor-pointer ${
                  Math.abs(target.speed - sp) < 0.05
                    ? 'bg-[#EC4899] border-[#EC4899] text-white'
                    : 'bg-white/6 border-white/10 text-white/80'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
          {target.kind === 'video' && (
            <button
              onClick={() => onUpdateClip(target.id, (c) => ({ ...c, reversed: !c.reversed }))}
              className={`w-full py-2.5 rounded-xl text-[12.5px] font-semibold border cursor-pointer ${
                target.reversed
                  ? 'bg-[#EC4899]/25 border-[#EC4899] text-[#FCE7F3]'
                  : 'bg-white/6 border-white/12 text-white/85'
              }`}
            >
              {target.reversed ? 'Vídeo invertido (Reverso ativo)' : 'Inverter vídeo (Reverso)'}
            </button>
          )}
        </div>
      );
    }

    if (activeTool === 'crop') {
      const target = selectedClip && selectedClip.kind !== 'audio' ? selectedClip : null;
      if (!target) {
        return <p className="text-[12px] text-white/60 text-center py-4">Selecione um vídeo, foto ou texto na timeline.</p>;
      }
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-4 gap-1.5">
            <button
              onClick={() => onUpdateClip(target.id, (c) => ({ ...c, transform: { ...c.transform, rotation: (c.transform.rotation + 90) % 360 } }))}
              className="py-2 rounded-xl bg-white/8 text-white flex flex-col items-center gap-1 text-[10.5px] cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              Girar 90°
            </button>
            <button
              onClick={() => onUpdateClip(target.id, (c) => ({ ...c, transform: { ...c.transform, flipX: !c.transform.flipX } }))}
              className={`py-2 rounded-xl flex flex-col items-center gap-1 text-[10.5px] cursor-pointer ${target.transform.flipX ? 'bg-[#EC4899] text-white' : 'bg-white/8 text-white'}`}
            >
              <FlipHorizontal2 className="w-4 h-4" />
              Esp. H
            </button>
            <button
              onClick={() => onUpdateClip(target.id, (c) => ({ ...c, transform: { ...c.transform, flipY: !c.transform.flipY } }))}
              className={`py-2 rounded-xl flex flex-col items-center gap-1 text-[10.5px] cursor-pointer ${target.transform.flipY ? 'bg-[#EC4899] text-white' : 'bg-white/8 text-white'}`}
            >
              <FlipVertical2 className="w-4 h-4" />
              Esp. V
            </button>
            <button
              onClick={() => onUpdateClip(target.id, (c) => ({ ...c, transform: { ...c.transform, x: 0, y: 0, scale: 1, rotation: 0, flipX: false, flipY: false } }))}
              className="py-2 rounded-xl bg-white/8 text-white/80 flex flex-col items-center gap-1 text-[10.5px] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Resetar
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex justify-between text-[10.5px] text-white/65">
                <span>Escala</span>
                <span>{Math.round(target.transform.scale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={3}
                step={0.02}
                value={target.transform.scale}
                onChange={(e) => onUpdateClip(target.id, (c) => ({ ...c, transform: { ...c.transform, scale: Number(e.target.value) } }))}
                className="studio-slider w-full"
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[10.5px] text-white/65">
                <span>Rotação</span>
                <span>{Math.round(target.transform.rotation)}°</span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={target.transform.rotation}
                onChange={(e) => onUpdateClip(target.id, (c) => ({ ...c, transform: { ...c.transform, rotation: Number(e.target.value) } }))}
                className="studio-slider w-full"
              />
            </div>
          </div>
        </div>
      );
    }

    if (activeTool === 'volume') {
      const target = selectedClip && (selectedClip.kind === 'video' || selectedClip.kind === 'audio') ? selectedClip : null;
      if (!target) {
        return <p className="text-[12px] text-white/60 text-center py-4">Selecione um vídeo ou áudio para ajustar o volume.</p>;
      }
      return (
        <div className="space-y-3">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => onUpdateClip(target.id, (c) => ({ ...c, audio: { ...c.audio, muted: !c.audio.muted } }))}
              className={`p-2 rounded-xl cursor-pointer ${target.audio.muted ? 'bg-red-500/25 text-red-400' : 'bg-white/10 text-white'}`}
            >
              {target.audio.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={target.audio.muted ? 0 : target.audio.volume}
              onChange={(e) => {
                const v = Number(e.target.value);
                onUpdateClip(target.id, (c) => ({ ...c, audio: { ...c.audio, volume: v, muted: v === 0 } }));
              }}
              className="studio-slider flex-1"
            />
            <span className="text-[12px] font-bold text-[#F472B6] w-11 text-right tabular-nums">
              {target.audio.muted ? '0%' : `${Math.round(target.audio.volume * 100)}%`}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex justify-between text-[10.5px] text-white/65">
                <span>Fade In</span>
                <span>{target.audio.fadeIn.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min={0}
                max={3}
                step={0.1}
                value={target.audio.fadeIn}
                onChange={(e) => onUpdateClip(target.id, (c) => ({ ...c, audio: { ...c.audio, fadeIn: Number(e.target.value) } }))}
                className="studio-slider w-full"
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[10.5px] text-white/65">
                <span>Fade Out</span>
                <span>{target.audio.fadeOut.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min={0}
                max={3}
                step={0.1}
                value={target.audio.fadeOut}
                onChange={(e) => onUpdateClip(target.id, (c) => ({ ...c, audio: { ...c.audio, fadeOut: Number(e.target.value) } }))}
                className="studio-slider w-full"
              />
            </div>
          </div>
        </div>
      );
    }

    if (activeTool === 'background') {
      const target = selectedClip && (selectedClip.kind === 'video' || selectedClip.kind === 'image') ? selectedClip : null;
      const bg = target?.bgRemoval;
      const applyBg = (patch: Partial<TimelineClip['bgRemoval']>) => {
        const id = ensureVisualClip();
        if (id) onUpdateClip(id, (c) => ({ ...c, bgRemoval: { ...c.bgRemoval, ...patch } }));
      };
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { label: 'Sem fundo', desc: 'Transparente', patch: { enabled: true, mode: 'smart' as const, replaceMode: 'transparent' as const } },
                { label: 'Desfoque', desc: 'Fundo borrado', patch: { enabled: true, mode: 'smart' as const, replaceMode: 'blur' as const } },
                { label: 'Tela verde', desc: 'Chroma Key', patch: { enabled: true, mode: 'chroma' as const, keyColor: '#00cc44', replaceMode: 'transparent' as const } },
                { label: 'Desativar', desc: 'Original', patch: { enabled: false } },
              ]
            ).map((btn) => {
              const active =
                btn.label === 'Desativar'
                  ? !bg?.enabled
                  : bg?.enabled &&
                    bg.mode === btn.patch.mode &&
                    (btn.patch.replaceMode ? bg.replaceMode === btn.patch.replaceMode : true);
              return (
                <button
                  key={btn.label}
                  onClick={() => {
                    if (btn.patch.mode === 'smart') onEnsureSegmenter();
                    applyBg(btn.patch);
                  }}
                  className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#EC4899]/22 border-[#EC4899] text-white'
                      : 'bg-white/6 border-white/10 text-white/80'
                  }`}
                >
                  <div className="text-[12.5px] font-bold">{btn.label}</div>
                  <div className="text-[10px] text-white/55">{btn.desc}</div>
                </button>
              );
            })}
          </div>
          {bg?.enabled && bg.mode === 'smart' && bgSegmenterState === 'loading' && (
            <p className="text-[11px] text-[#F472B6]">Carregando recorte inteligente...</p>
          )}
          {bg?.enabled && bg.mode === 'chroma' && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-[10.5px] text-white/65">
                <span>Sensibilidade Chroma</span>
                <span>{Math.round(bg.similarity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.85}
                step={0.02}
                value={bg.similarity}
                onChange={(e) => applyBg({ similarity: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>
          )}
          {imageAssets.length > 0 && bg?.enabled && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {imageAssets.map((img) => (
                <button
                  key={img.id}
                  onClick={() => applyBg({ enabled: true, replaceMode: 'image', replaceImageSrc: img.src })}
                  className="w-12 h-9 rounded-lg overflow-hidden border border-white/20 shrink-0 cursor-pointer"
                >
                  <img src={img.src} alt={img.name} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (activeTool === 'effects') {
      const cats = ['Todos', 'Cinema', 'Cor', 'Estilizado'] as const;
      const list =
        effectCategory === 'Todos'
          ? EFFECTS_CATALOG
          : EFFECTS_CATALOG.filter((e) => e.category === effectCategory);
      const target = selectedClip && (selectedClip.kind === 'video' || selectedClip.kind === 'image') ? selectedClip : null;
      return (
        <div className="space-y-2.5">
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {cats.map((c) => (
              <button
                key={c}
                onClick={() => setEffectCategory(c)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  effectCategory === c ? 'bg-[#EC4899] text-white' : 'bg-white/8 text-white/70'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {list.map((ef) => {
              const active = target?.effect === ef.id;
              return (
                <button
                  key={ef.id}
                  onClick={() => {
                    const id = ensureVisualClip();
                    if (id) onUpdateClip(id, (c) => ({ ...c, effect: ef.id as EffectPresetId }));
                  }}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                >
                  <div
                    style={{ background: ef.swatch }}
                    className={`w-full aspect-[4/3] rounded-lg border-2 ${active ? 'border-[#EC4899]' : 'border-white/15'}`}
                  />
                  <span className={`text-[9.5px] truncate w-full text-center ${active ? 'text-[#F472B6] font-semibold' : 'text-white/70'}`}>
                    {ef.name.split(' ')[0]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    if (activeTool === 'animation') {
      const target = selectedClip && (selectedClip.kind === 'video' || selectedClip.kind === 'image') ? selectedClip : null;
      const curTr = target ? (transitionSide === 'in' ? target.transitionIn : target.transitionOut) : null;
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1.5">
            {(['in', 'out'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setTransitionSide(s)}
                className={`py-1.5 rounded-lg text-[12px] font-semibold cursor-pointer ${
                  transitionSide === s ? 'bg-[#EC4899] text-white' : 'bg-white/8 text-white/70'
                }`}
              >
                {s === 'in' ? 'Entrada' : 'Saída'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {TRANSITIONS_CATALOG.map((tr) => {
              const active = curTr?.type === tr.id;
              return (
                <button
                  key={tr.id}
                  onClick={() => {
                    const id = ensureVisualClip();
                    if (!id) return;
                    onUpdateClip(id, (c) =>
                      transitionSide === 'in'
                        ? { ...c, transitionIn: { type: tr.id as TransitionId, duration: c.transitionIn.duration || 0.5 } }
                        : { ...c, transitionOut: { type: tr.id as TransitionId, duration: c.transitionOut.duration || 0.5 } }
                    );
                  }}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                >
                  <div
                    style={{ background: tr.swatch }}
                    className={`w-full aspect-[4/3] rounded-lg border-2 ${active ? 'border-[#EC4899]' : 'border-white/15'}`}
                  />
                  <span className={`text-[9.5px] truncate w-full text-center ${active ? 'text-[#F472B6] font-semibold' : 'text-white/70'}`}>
                    {tr.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="lg:hidden shrink-0 z-40">
      {/* Sliding bottom sheet when a tool is active */}
      {activeTool && (
        <div className="fixed inset-x-0 bottom-0 z-50 bg-[#121215] border-t border-white/12 rounded-t-2xl shadow-[0_-20px_50px_rgba(0,0,0,0.8)] flex flex-col max-h-[54vh]">
          <div className="h-11 px-3 border-b border-white/10 flex items-center justify-between shrink-0">
            <button
              onClick={closeTool}
              className="flex items-center gap-1 text-[12px] font-medium text-white/70 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar
            </button>
            <span className="text-[12.5px] font-bold text-white">{toolTitle(activeTool)}</span>
            <button
              onClick={closeTool}
              className="w-8 h-8 rounded-full bg-[#EC4899] text-white flex items-center justify-center cursor-pointer"
              aria-label="Confirmar"
            >
              <Check className="w-4 h-4 stroke-[2.8]" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3.5 pb-6">{renderPanelContent()}</div>
        </div>
      )}

      {/* Main 12-tool bar OR Contextual Clip Action Bar */}
      <nav
        aria-label={showClipContext ? 'Ações do clipe selecionado' : 'Ferramentas de edição'}
        className="h-[62px] bg-[#101010] border-t border-white/10 flex items-center gap-1 px-1.5 overflow-x-auto"
      >
        {showClipContext && selectedClip ? (
          <>
            <button
              onClick={() => {
                setForceMainMenu(true);
                onClearSelectedClip();
              }}
              className="min-w-[52px] h-12 rounded-xl flex flex-col items-center justify-center gap-0.5 shrink-0 px-1.5 text-white/70 hover:text-white bg-white/6 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="text-[9.5px] font-medium leading-none">Tools</span>
            </button>

            <div className="w-px h-7 bg-white/12 mx-0.5 shrink-0" />

            {(
              [
                { label: 'Dividir', icon: Scissors, onClick: onSplitAtPlayhead },
                { label: 'Excluir', icon: Trash2, onClick: () => onDeleteClip(selectedClip.id), danger: true },
                { label: 'Duplicar', icon: Copy, onClick: onDuplicateSelected },
                ...(selectedClip.kind !== 'text'
                  ? [{ label: 'Substituir', icon: RefreshCw, onClick: () => onReplaceClip(selectedClip.id) }]
                  : []),
                { label: 'Cortar', icon: SlidersHorizontal, onClick: () => openTool('precut') },
                ...(selectedClip.kind !== 'text'
                  ? [{ label: 'Velocidade', icon: Gauge, onClick: () => openTool('speed') }]
                  : []),
                ...(selectedClip.kind === 'video' || selectedClip.kind === 'audio'
                  ? [{ label: 'Volume', icon: Volume2, onClick: () => openTool('volume') }]
                  : []),
                ...(selectedClip.kind !== 'audio'
                  ? [
                      { label: 'Animação', icon: Wand2, onClick: () => openTool(selectedClip.kind === 'text' ? 'text' : 'animation') },
                      { label: 'Filtro', icon: Palette, onClick: () => openTool('filter') },
                      { label: 'Recortar', icon: Crop, onClick: () => openTool('crop') },
                    ]
                  : []),
                ...(selectedClip.kind === 'video'
                  ? [
                      { label: 'Congelar', icon: Snowflake, onClick: () => onFreezeFrame(selectedClip.id) },
                      {
                        label: 'Inverter',
                        icon: RotateCcw,
                        onClick: () => onUpdateClip(selectedClip.id, (c) => ({ ...c, reversed: !c.reversed })),
                      },
                      { label: 'Áudio', icon: Mic, onClick: () => onDetachAudio(selectedClip.id) },
                    ]
                  : []),
                ...(selectedClip.kind !== 'audio'
                  ? [
                      {
                        label: 'Girar',
                        icon: RotateCw,
                        onClick: () =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            transform: { ...c.transform, rotation: (c.transform.rotation + 90) % 360 },
                          })),
                      },
                      {
                        label: 'Espelhar',
                        icon: FlipHorizontal2,
                        onClick: () =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            transform: { ...c.transform, flipX: !c.transform.flipX },
                          })),
                      },
                    ]
                  : []),
              ] as Array<{ label: string; icon: typeof Scissors; onClick: () => void; danger?: boolean }>
            ).map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.label}
                  onClick={act.onClick}
                  className={`min-w-[54px] h-12 rounded-xl flex flex-col items-center justify-center gap-1 shrink-0 px-1.5 transition-colors cursor-pointer ${
                    act.danger
                      ? 'text-red-400 hover:bg-red-500/15'
                      : 'text-white/85 hover:bg-white/10 active:text-[#F472B6]'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                  <span className="text-[9.5px] font-medium leading-none whitespace-nowrap">
                    {act.label}
                  </span>
                </button>
              );
            })}
          </>
        ) : (
          MAIN_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                onClick={() => openTool(tool.id)}
                className="min-w-[56px] h-12 rounded-xl flex flex-col items-center justify-center gap-1 shrink-0 px-1.5 text-white/85 hover:text-[#F472B6] active:bg-white/10 transition-colors cursor-pointer"
              >
                <Icon className="w-[19px] h-[19px]" />
                <span className="text-[9.5px] font-medium leading-none whitespace-nowrap">
                  {tool.label}
                </span>
              </button>
            );
          })
        )}
      </nav>
    </div>
  );
}
