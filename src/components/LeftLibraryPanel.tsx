import React, { useEffect, useRef, useState } from 'react';
import {
  Captions,
  Download,
  Eraser,
  Film,
  ImagePlus,
  Layers,
  Loader2,
  Music,
  Play,
  Plus,
  Search,
  Sparkles,
  Square,
  Trash2,
  Type,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  BUILTIN_AUDIO_LIBRARY,
  audioAssetFromBuiltin,
  synthesizeBuiltinAudio,
  type BuiltinAudioTrack,
} from '../lib/audioSynth';
import { EFFECTS_CATALOG, TEXT_PRESETS, TRANSITIONS_CATALOG } from '../lib/effectsCatalog';
import type { SegmenterState } from '../lib/bgSegmenter';
import {
  type BackgroundReplaceMode,
  type EffectPresetId,
  type LeftTabId,
  type MediaAsset,
  type TimelineClip,
  type TransitionId,
  formatTimecode,
} from '../types/editor';

interface LeftLibraryPanelProps {
  activeTab: LeftTabId;
  onSelectTab: (tab: LeftTabId) => void;
  assets: MediaAsset[];
  onImportFiles: (files: FileList | File[]) => void;
  onAddAssetToTimeline: (asset: MediaAsset) => void;
  onDragAssetStart: (asset: MediaAsset) => void;
  onAddTextPreset: (presetIndex: number) => void;
  selectedClip: TimelineClip | null;
  onApplyEffect: (effect: EffectPresetId) => void;
  onSetEffectIntensity: (val: number) => void;
  onApplyTransition: (side: 'in' | 'out', type: TransitionId, duration: number) => void;
  onUpdateBgRemoval: (patch: Partial<TimelineClip['bgRemoval']>) => void;
  bgSegmenterState: SegmenterState;
  onEnsureSegmenter: () => void;
  // Captions
  captionClips: TimelineClip[];
  onGenerateAutoCaptions: (language: string) => Promise<void>;
  isTranscribing: boolean;
  transcriptionError: string | null;
  onImportSrt: (file: File) => void;
  onExportSrt: () => void;
  onUpdateClipText: (clipId: string, text: string) => void;
  onDeleteClip: (clipId: string) => void;
  onSeek: (time: number) => void;
  onSelectClip: (clipId: string) => void;
  imageAssets: MediaAsset[];
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  mobileSheetMode?: boolean;
}

const RAIL_ITEMS: Array<{ id: LeftTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'media', label: 'Mídia', icon: Film },
  { id: 'audio', label: 'Áudio', icon: Music },
  { id: 'text', label: 'Texto', icon: Type },
  { id: 'captions', label: 'Legendas', icon: Captions },
  { id: 'effects', label: 'Efeitos', icon: Sparkles },
  { id: 'transitions', label: 'Transições', icon: Layers },
  { id: 'background', label: 'Fundo', icon: Eraser },
];

const CHROMA_SWATCHES = ['#00cc44', '#1ad14c', '#0055ff', '#00aaff', '#ff00aa', '#ffffff'];

export function LeftLibraryPanel({
  activeTab,
  onSelectTab,
  assets,
  onImportFiles,
  onAddAssetToTimeline,
  onDragAssetStart,
  onAddTextPreset,
  selectedClip,
  onApplyEffect,
  onSetEffectIntensity,
  onApplyTransition,
  onUpdateBgRemoval,
  bgSegmenterState,
  onEnsureSegmenter,
  captionClips,
  onGenerateAutoCaptions,
  isTranscribing,
  transcriptionError,
  onImportSrt,
  onExportSrt,
  onUpdateClipText,
  onDeleteClip,
  onSeek,
  onSelectClip,
  imageAssets,
  fileInputRef,
  mobileSheetMode = false,
}: LeftLibraryPanelProps) {
  const [mediaFilter, setMediaFilter] = useState<'all' | 'video' | 'image' | 'audio'>('all');
  const [audioCategory, setAudioCategory] = useState<'Todos' | 'Trilhas' | 'Efeitos Sonoros' | 'Ambiente'>('Todos');
  const [audioSearch, setAudioSearch] = useState('');
  const [previewAudioId, setPreviewAudioId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const previewPlayerRef = useRef<HTMLAudioElement | null>(null);
  const [transSide, setTransSide] = useState<'in' | 'out'>('in');
  const [transDuration, setTransDuration] = useState(0.5);
  const [effectCategory, setEffectCategory] = useState<'Todos' | 'Cinema' | 'Cor' | 'Estilizado'>('Todos');
  const [captionLang, setCaptionLang] = useState('pt-BR');
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    return () => {
      previewPlayerRef.current?.pause();
    };
  }, []);

  const filteredAssets = assets.filter((a) =>
    mediaFilter === 'all' ? true : a.kind === mediaFilter
  );

  const filteredBuiltinAudio = BUILTIN_AUDIO_LIBRARY.filter((item) => {
    const matchCat = audioCategory === 'Todos' || item.category === audioCategory;
    const matchQ =
      !audioSearch.trim() ||
      item.name.toLowerCase().includes(audioSearch.toLowerCase()) ||
      item.category.toLowerCase().includes(audioSearch.toLowerCase());
    return matchCat && matchQ;
  });

  const handlePreviewAudio = async (track: BuiltinAudioTrack) => {
    if (previewAudioId === track.id) {
      previewPlayerRef.current?.pause();
      setPreviewAudioId(null);
      return;
    }
    try {
      setLoadingAudioId(track.id);
      const { url } = await synthesizeBuiltinAudio(track);
      if (!previewPlayerRef.current) {
        previewPlayerRef.current = new Audio();
      }
      previewPlayerRef.current.pause();
      previewPlayerRef.current.src = url;
      previewPlayerRef.current.onended = () => setPreviewAudioId(null);
      await previewPlayerRef.current.play();
      setPreviewAudioId(track.id);
    } finally {
      setLoadingAudioId(null);
    }
  };

  const handleAddBuiltinAudio = async (track: BuiltinAudioTrack) => {
    try {
      setLoadingAudioId(track.id);
      const asset = await audioAssetFromBuiltin(track);
      onAddAssetToTimeline(asset);
    } finally {
      setLoadingAudioId(null);
    }
  };

  const isVisualSelected =
    selectedClip && (selectedClip.kind === 'video' || selectedClip.kind === 'image');

  return (
    <aside
      className={
        mobileSheetMode
          ? 'flex flex-col w-full h-full bg-[#15181F] select-none overflow-hidden'
          : 'flex h-full shrink-0 bg-[#15181F] border-r border-[#252A36] select-none'
      }
    >
      {/* Vertical Tool Rail (Desktop only) */}
      {!mobileSheetMode && (
        <nav
          aria-label="Ferramentas do editor"
          className="w-[68px] shrink-0 bg-[#101218] border-r border-[#252A36] flex flex-col items-center py-2 gap-1 overflow-y-auto"
        >
          {RAIL_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => onSelectTab(id)}
                className={`w-[58px] py-2 rounded-md flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1D2430] text-[#00C8B3]'
                    : 'text-[#8B95A8] hover:text-white hover:bg-[#181C25]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] font-medium leading-none whitespace-nowrap">
                  {label}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Contextual Library Drawer */}
      <div
        className={
          mobileSheetMode
            ? 'w-full flex-1 flex flex-col min-h-0 overflow-hidden'
            : 'w-[290px] xl:w-[316px] shrink-0 flex flex-col h-full overflow-hidden'
        }
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="video/*,audio/*,image/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onImportFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />

        {/* Panel Heading */}
        <div className="h-11 px-4 border-b border-[#252A36] flex items-center justify-between shrink-0">
          <h2 className="text-[13px] font-semibold text-white">
            {RAIL_ITEMS.find((i) => i.id === activeTab)?.label}
          </h2>
          {activeTab === 'media' && (
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 text-[11.5px] font-medium text-[#00C8B3] hover:text-[#00E0C8] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Adicionar
            </button>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* ==================== MÍDIA ==================== */}
          {activeTab === 'media' && (
            <>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  if (e.dataTransfer.files.length > 0) {
                    onImportFiles(e.dataTransfer.files);
                  }
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`border border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors ${
                  isDragOver
                    ? 'border-[#00C8B3] bg-[#00C8B3]/10'
                    : 'border-[#2D3548] bg-[#101218] hover:border-[#475569]'
                }`}
              >
                <Upload className="w-5 h-5 mx-auto mb-1.5 text-[#00C8B3]" />
                <p className="text-[12px] font-medium text-[#E2E8F0]">
                  Importar vídeo, áudio ou imagem
                </p>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Arraste arquivos ou clique para buscar
                </p>
              </div>

              <div className="flex items-center gap-1 p-0.5 bg-[#0E1014] rounded-md">
                {(['all', 'video', 'image', 'audio'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setMediaFilter(f)}
                    className={`flex-1 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      mediaFilter === f
                        ? 'bg-[#232836] text-white'
                        : 'text-[#8B95A8] hover:text-white'
                    }`}
                  >
                    {f === 'all' ? 'Tudo' : f === 'video' ? 'Vídeo' : f === 'image' ? 'Img' : 'Áudio'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {filteredAssets.map((asset) => (
                  <div
                    key={asset.id}
                    draggable
                    onDragStart={() => onDragAssetStart(asset)}
                    className="group relative rounded-md overflow-hidden bg-[#101218] border border-[#252A36] hover:border-[#00C8B3]/70 transition-colors"
                  >
                    <div className="aspect-video w-full bg-[#0B0D12] overflow-hidden relative">
                      {asset.kind === 'audio' ? (
                        <div className="w-full h-full flex items-center justify-center bg-[#18202B] text-[#00C8B3]">
                          <Music className="w-6 h-6" />
                        </div>
                      ) : asset.thumbnail || asset.kind === 'image' ? (
                        <img
                          src={asset.thumbnail || asset.src}
                          alt={asset.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <video
                          src={asset.src}
                          muted
                          className="w-full h-full object-cover"
                        />
                      )}
                      <button
                        onClick={() => onAddAssetToTimeline(asset)}
                        title="Adicionar à timeline"
                        className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded bg-[#00C8B3] text-[#081314] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        <Plus className="w-4 h-4 stroke-[2.5]" />
                      </button>
                    </div>
                    <div className="px-2 py-1.5">
                      <p className="text-[11px] font-medium text-[#E2E8F0] truncate">
                        {asset.name}
                      </p>
                      <p className="text-[10px] text-[#64748B] tabular-nums">
                        {asset.kind === 'video' ? 'Vídeo' : asset.kind === 'image' ? 'Imagem' : 'Áudio'}
                        <span className="mx-1">·</span>
                        {formatTimecode(asset.duration).slice(0, 5)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              {filteredAssets.length === 0 && (
                <p className="text-[12px] text-[#64748B] text-center py-8 px-2 leading-relaxed">
                  {mediaFilter === 'all'
                    ? 'Nenhum arquivo ainda. Importe seus vídeos, imagens ou áudios acima para começar.'
                    : 'Nenhum arquivo nesta categoria.'}
                </p>
              )}
            </>
          )}

          {/* ==================== ÁUDIO ==================== */}
          {activeTab === 'audio' && (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={audioSearch}
                  onChange={(e) => setAudioSearch(e.target.value)}
                  placeholder="Buscar trilhas ou SFX..."
                  className="w-full pl-8 pr-3 py-1.5 bg-[#0E1014] border border-[#252A36] focus:border-[#00C8B3] rounded-md text-[12px] text-white outline-none placeholder:text-[#64748B]"
                />
              </div>

              <div className="flex items-center gap-1 flex-wrap">
                {(['Todos', 'Trilhas', 'Efeitos Sonoros', 'Ambiente'] as const).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setAudioCategory(cat)}
                    className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      audioCategory === cat
                        ? 'bg-[#232836] text-[#00C8B3]'
                        : 'text-[#8B95A8] hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="divide-y divide-[#252A36] border border-[#252A36] rounded-md overflow-hidden bg-[#101218]">
                {filteredBuiltinAudio.map((track) => {
                  const playing = previewAudioId === track.id;
                  const loading = loadingAudioId === track.id;
                  return (
                    <div
                      key={track.id}
                      className="flex items-center gap-2.5 px-2.5 py-2.5 hover:bg-[#1B1F28] transition-colors"
                    >
                      <button
                        onClick={() => void handlePreviewAudio(track)}
                        title={playing ? 'Parar prévia' : 'Ouvir prévia'}
                        className={`w-8 h-8 rounded shrink-0 flex items-center justify-center transition-colors cursor-pointer ${
                          playing
                            ? 'bg-[#00C8B3] text-[#091214]'
                            : 'bg-[#1D2230] text-[#E2E8F0] hover:bg-[#2B3345]'
                        }`}
                      >
                        {loading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : playing ? (
                          <Square className="w-3 h-3 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-medium text-[#E2E8F0] truncate">
                          {track.name}
                        </p>
                        <p className="text-[10.5px] text-[#64748B] tabular-nums truncate">
                          {track.category}
                          <span className="mx-1">·</span>
                          {track.duration.toFixed(1)}s
                          {track.bpm ? ` · ${track.bpm} BPM` : ''}
                        </p>
                      </div>

                      <button
                        onClick={() => void handleAddBuiltinAudio(track)}
                        title="Adicionar à timeline"
                        className="p-1.5 rounded bg-[#1B1F28] hover:bg-[#00C8B3] text-[#CBD5E1] hover:text-[#081314] transition-colors cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2 rounded-md border border-[#252A36] hover:border-[#00C8B3] text-[12px] font-medium text-[#CBD5E1] hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Importar áudio do computador
              </button>
            </>
          )}

          {/* ==================== TEXTO ==================== */}
          {activeTab === 'text' && (
            <div className="space-y-2.5">
              <p className="text-[11.5px] text-[#94A3B8]">
                Clique em um modelo para inserir na agulha da timeline.
              </p>
              {TEXT_PRESETS.map((preset, idx) => (
                <button
                  key={preset.id}
                  onClick={() => onAddTextPreset(idx)}
                  className="w-full text-left rounded-md bg-[#101218] border border-[#252A36] hover:border-[#00C8B3] p-3 transition-colors cursor-pointer group"
                >
                  <div className="h-12 rounded bg-[#0B0D12] flex items-center justify-center px-3 mb-2 overflow-hidden">
                    <span
                      style={{
                        color: preset.color,
                        backgroundColor:
                          preset.bgOpacity > 0 ? preset.bgColor : 'transparent',
                        fontWeight: preset.bold ? 700 : 500,
                      }}
                      className="px-2 py-0.5 rounded text-[13px] truncate max-w-full"
                    >
                      {preset.sample}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-medium text-[#E2E8F0]">
                      {preset.label}
                    </span>
                    <span className="text-[11px] text-[#00C8B3] opacity-0 group-hover:opacity-100 transition-opacity">
                      + Inserir
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* ==================== LEGENDAS AUTOMÁTICAS ==================== */}
          {activeTab === 'captions' && (
            <div className="space-y-3">
              <div className="rounded-lg border border-[#252A36] bg-[#101218] p-3 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Wand2 className="w-4 h-4 text-[#00C8B3]" />
                  <h3 className="text-[12.5px] font-semibold text-white">
                    Legendas automáticas
                  </h3>
                </div>
                <p className="text-[11.5px] text-[#94A3B8] leading-relaxed">
                  Selecione um clipe de vídeo ou áudio na timeline e gere legendas sincronizadas automaticamente a partir da fala.
                </p>

                <div className="space-y-1">
                  <label className="text-[11px] text-[#94A3B8]">Idioma do áudio</label>
                  <select
                    value={captionLang}
                    onChange={(e) => setCaptionLang(e.target.value)}
                    className="w-full bg-[#15181F] border border-[#252A36] rounded px-2.5 py-1.5 text-[12px] text-white outline-none focus:border-[#00C8B3]"
                  >
                    <option value="pt-BR">Português (Brasil)</option>
                    <option value="en-US">Inglês (US)</option>
                    <option value="es-ES">Espanhol</option>
                    <option value="fr-FR">Francês</option>
                  </select>
                </div>

                <button
                  onClick={() => void onGenerateAutoCaptions(captionLang)}
                  disabled={isTranscribing}
                  className="w-full py-2 rounded-md bg-[#00C8B3] hover:bg-[#00E0C8] disabled:opacity-50 text-[#081314] font-semibold text-[12px] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {isTranscribing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Transcrevendo áudio...
                    </>
                  ) : (
                    <>
                      <Captions className="w-3.5 h-3.5" />
                      Gerar legendas do clipe
                    </>
                  )}
                </button>

                {transcriptionError && (
                  <p className="text-[11px] text-[#FCA5A5] bg-[#450A0A]/60 border border-[#7F1D1D] rounded px-2.5 py-2">
                    {transcriptionError}
                  </p>
                )}
              </div>

              <div className="flex gap-2">
                <input
                  ref={srtInputRef}
                  type="file"
                  accept=".srt,.vtt,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportSrt(file);
                    e.target.value = '';
                  }}
                />
                <button
                  onClick={() => srtInputRef.current?.click()}
                  className="flex-1 py-1.5 rounded border border-[#252A36] hover:border-[#475569] text-[11.5px] font-medium text-[#CBD5E1] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  Importar SRT
                </button>
                <button
                  onClick={onExportSrt}
                  disabled={captionClips.length === 0}
                  className="flex-1 py-1.5 rounded border border-[#252A36] hover:border-[#475569] disabled:opacity-35 text-[11.5px] font-medium text-[#CBD5E1] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  Baixar SRT
                </button>
              </div>

              {/* Active captions list */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                  <span>Textos e legendas na timeline</span>
                  <span className="tabular-nums">{captionClips.length}</span>
                </div>
                {captionClips.length === 0 ? (
                  <p className="text-[11.5px] text-[#64748B] py-4 text-center">
                    Nenhuma legenda ainda.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {captionClips.map((clip) => (
                      <div
                        key={clip.id}
                        className={`rounded-md border p-2 bg-[#101218] transition-colors ${
                          selectedClip?.id === clip.id
                            ? 'border-[#00C8B3]'
                            : 'border-[#252A36]'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <button
                            onClick={() => {
                              onSeek(clip.start);
                              onSelectClip(clip.id);
                            }}
                            className="text-[10.5px] font-mono tabular-nums text-[#00C8B3] hover:underline cursor-pointer"
                          >
                            {formatTimecode(clip.start)} — {formatTimecode(clip.start + clip.duration)}
                          </button>
                          <button
                            onClick={() => onDeleteClip(clip.id)}
                            title="Remover legenda"
                            className="text-[#64748B] hover:text-[#F87171] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={clip.textStyle?.text ?? ''}
                          onChange={(e) => onUpdateClipText(clip.id, e.target.value)}
                          className="w-full bg-[#15181F] border border-[#252A36] focus:border-[#00C8B3] rounded px-2 py-1 text-[11.5px] text-white outline-none resize-none"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== EFEITOS GPU ==================== */}
          {activeTab === 'effects' && (
            <div className="space-y-3">
              {!isVisualSelected && (
                <p className="text-[11.5px] text-[#94A3B8] bg-[#101218] border border-[#252A36] rounded-md px-3 py-2">
                  Selecione um clipe de vídeo ou imagem na timeline para aplicar efeitos WebGL2.
                </p>
              )}

              <div className="flex items-center gap-1 flex-wrap">
                {(['Todos', 'Cinema', 'Cor', 'Estilizado'] as const).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setEffectCategory(cat)}
                    className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                      effectCategory === cat
                        ? 'bg-[#232836] text-[#00C8B3]'
                        : 'text-[#8B95A8] hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {isVisualSelected && selectedClip.effect !== 'none' && (
                <div className="bg-[#101218] border border-[#252A36] rounded-md p-2.5 space-y-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#CBD5E1]">Intensidade do efeito</span>
                    <span className="font-mono tabular-nums text-[#00C8B3]">
                      {Math.round(selectedClip.effectIntensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={selectedClip.effectIntensity}
                    onChange={(e) => onSetEffectIntensity(Number(e.target.value))}
                    className="studio-slider"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                {EFFECTS_CATALOG.filter(
                  (e) => effectCategory === 'Todos' || e.category === effectCategory
                ).map((ef) => {
                  const active = isVisualSelected && selectedClip.effect === ef.id;
                  return (
                    <button
                      key={ef.id}
                      onClick={() => onApplyEffect(ef.id)}
                      className={`text-left rounded-md overflow-hidden border transition-colors cursor-pointer ${
                        active
                          ? 'border-[#00C8B3] bg-[#1D2430]'
                          : 'border-[#252A36] bg-[#101218] hover:border-[#475569]'
                      }`}
                    >
                      <div className="h-12 w-full" style={{ background: ef.swatch }} />
                      <div className="px-2 py-1.5">
                        <p className="text-[11px] font-medium text-[#E2E8F0] truncate">
                          {ef.name}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== TRANSIÇÕES ==================== */}
          {activeTab === 'transitions' && (
            <div className="space-y-3">
              {!isVisualSelected && (
                <p className="text-[11.5px] text-[#94A3B8] bg-[#101218] border border-[#252A36] rounded-md px-3 py-2">
                  Selecione um clipe de vídeo ou imagem na timeline para aplicar transições.
                </p>
              )}

              <div className="flex items-center gap-1 p-0.5 bg-[#0E1014] rounded-md">
                <button
                  onClick={() => setTransSide('in')}
                  className={`flex-1 py-1.5 text-[11.5px] font-medium rounded cursor-pointer transition-colors ${
                    transSide === 'in'
                      ? 'bg-[#232836] text-[#00C8B3]'
                      : 'text-[#8B95A8] hover:text-white'
                  }`}
                >
                  Entrada
                </button>
                <button
                  onClick={() => setTransSide('out')}
                  className={`flex-1 py-1.5 text-[11.5px] font-medium rounded cursor-pointer transition-colors ${
                    transSide === 'out'
                      ? 'bg-[#232836] text-[#00C8B3]'
                      : 'text-[#8B95A8] hover:text-white'
                  }`}
                >
                  Saída
                </button>
              </div>

              <div className="space-y-1.5 bg-[#101218] border border-[#252A36] rounded-md p-2.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#CBD5E1]">Duração da transição</span>
                  <span className="font-mono tabular-nums text-[#00C8B3]">
                    {transDuration.toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={2.0}
                  step={0.05}
                  value={transDuration}
                  onChange={(e) => setTransDuration(Number(e.target.value))}
                  className="studio-slider"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                {TRANSITIONS_CATALOG.map((tr) => {
                  const current = isVisualSelected
                    ? transSide === 'in'
                      ? selectedClip.transitionIn.type
                      : selectedClip.transitionOut.type
                    : null;
                  const active = current === tr.id;
                  return (
                    <button
                      key={tr.id}
                      onClick={() => onApplyTransition(transSide, tr.id, transDuration)}
                      className={`text-left rounded-md overflow-hidden border transition-colors cursor-pointer ${
                        active
                          ? 'border-[#00C8B3] bg-[#1D2430]'
                          : 'border-[#252A36] bg-[#101218] hover:border-[#475569]'
                      }`}
                    >
                      <div className="h-11 w-full" style={{ background: tr.swatch }} />
                      <div className="px-2 py-1.5">
                        <p className="text-[11px] font-medium text-[#E2E8F0] truncate">
                          {tr.name}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== REMOVER FUNDO ==================== */}
          {activeTab === 'background' && (
            <div className="space-y-3">
              {!isVisualSelected ? (
                <p className="text-[11.5px] text-[#94A3B8] bg-[#101218] border border-[#252A36] rounded-md px-3 py-2.5 leading-relaxed">
                  Selecione um clipe de vídeo ou imagem (como o clipe &ldquo;Apresentador&rdquo; na pista V2) para remover o fundo em tempo real via GPU.
                </p>
              ) : (
                <>
                  <div className="flex items-center justify-between bg-[#101218] border border-[#252A36] rounded-md p-3">
                    <div>
                      <p className="text-[12.5px] font-semibold text-white">
                        Remover fundo
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        Processamento local WebGL2 / WASM
                      </p>
                    </div>
                    <button
                      onClick={() =>
                        onUpdateBgRemoval({ enabled: !selectedClip.bgRemoval.enabled })
                      }
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                        selectedClip.bgRemoval.enabled ? 'bg-[#00C8B3]' : 'bg-[#2C3344]'
                      }`}
                      aria-label="Ativar remoção de fundo"
                    >
                      <div
                        className={`w-5 h-5 rounded-full bg-white transition-transform ${
                          selectedClip.bgRemoval.enabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Removal mode */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] text-[#94A3B8] font-medium">
                      Método de recorte
                    </label>
                    <div className="flex items-center gap-1 p-0.5 bg-[#0E1014] rounded-md">
                      <button
                        onClick={() => onUpdateBgRemoval({ mode: 'chroma', enabled: true })}
                        className={`flex-1 py-1.5 text-[11.5px] font-medium rounded cursor-pointer transition-colors ${
                          selectedClip.bgRemoval.mode === 'chroma'
                            ? 'bg-[#232836] text-[#00C8B3]'
                            : 'text-[#8B95A8] hover:text-white'
                        }`}
                      >
                        Chroma Key
                      </button>
                      <button
                        onClick={() => {
                          onEnsureSegmenter();
                          onUpdateBgRemoval({ mode: 'smart', enabled: true });
                        }}
                        className={`flex-1 py-1.5 text-[11.5px] font-medium rounded cursor-pointer transition-colors ${
                          selectedClip.bgRemoval.mode === 'smart'
                            ? 'bg-[#232836] text-[#00C8B3]'
                            : 'text-[#8B95A8] hover:text-white'
                        }`}
                      >
                        Auto (IA WASM)
                      </button>
                    </div>
                  </div>

                  {selectedClip.bgRemoval.mode === 'smart' && (
                    <div className="text-[11px] text-[#94A3B8] bg-[#101218] border border-[#252A36] rounded px-2.5 py-2">
                      {bgSegmenterState === 'loading' && 'Carregando modelo de segmentação WASM...'}
                      {bgSegmenterState === 'ready' && 'Segmentação de pessoa ativa via WebGL/WASM.'}
                      {bgSegmenterState === 'fallback' &&
                        'Modelo externo indisponível — usando recorte suave por cor de borda.'}
                      {bgSegmenterState === 'idle' &&
                        'Clique em Auto (IA WASM) para iniciar o recorte automático.'}
                    </div>
                  )}

                  {selectedClip.bgRemoval.mode === 'chroma' && (
                    <div className="space-y-2.5 bg-[#101218] border border-[#252A36] rounded-md p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[11.5px] text-[#CBD5E1]">Cor de fundo</span>
                        <input
                          type="color"
                          value={selectedClip.bgRemoval.keyColor}
                          onChange={(e) => onUpdateBgRemoval({ keyColor: e.target.value })}
                          className="w-7 h-7 rounded cursor-pointer bg-transparent border border-[#252A36]"
                        />
                      </div>

                      <div className="flex items-center gap-1.5">
                        {CHROMA_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            onClick={() => onUpdateBgRemoval({ keyColor: hex, enabled: true })}
                            style={{ backgroundColor: hex }}
                            className={`w-6 h-6 rounded border cursor-pointer ${
                              selectedClip.bgRemoval.keyColor.toLowerCase() === hex.toLowerCase()
                                ? 'border-white scale-110'
                                : 'border-[#252A36]'
                            }`}
                            title={hex}
                          />
                        ))}
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-[#CBD5E1]">Tolerância</span>
                          <span className="font-mono tabular-nums text-[#00C8B3]">
                            {Math.round(selectedClip.bgRemoval.similarity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={0.8}
                          step={0.01}
                          value={selectedClip.bgRemoval.similarity}
                          onChange={(e) =>
                            onUpdateBgRemoval({ similarity: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-[#CBD5E1]">Suavidade das bordas</span>
                          <span className="font-mono tabular-nums text-[#00C8B3]">
                            {Math.round(selectedClip.bgRemoval.smoothness * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.01}
                          max={0.45}
                          step={0.01}
                          value={selectedClip.bgRemoval.smoothness}
                          onChange={(e) =>
                            onUpdateBgRemoval({ smoothness: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-[#CBD5E1]">Remoção de reflexo (Spill)</span>
                          <span className="font-mono tabular-nums text-[#00C8B3]">
                            {Math.round(selectedClip.bgRemoval.spill * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={selectedClip.bgRemoval.spill}
                          onChange={(e) =>
                            onUpdateBgRemoval({ spill: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </div>
                    </div>
                  )}

                  {/* Replacement background */}
                  <div className="space-y-2 bg-[#101218] border border-[#252A36] rounded-md p-3">
                    <span className="text-[11.5px] font-medium text-[#CBD5E1]">
                      Substituir fundo por
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          ['transparent', 'Transparente'],
                          ['color', 'Cor sólida'],
                          ['blur', 'Desfoque'],
                          ['image', 'Imagem'],
                        ] as Array<[BackgroundReplaceMode, string]>
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          onClick={() => onUpdateBgRemoval({ replaceMode: mode })}
                          className={`py-1.5 text-[11px] font-medium rounded border cursor-pointer transition-colors ${
                            selectedClip.bgRemoval.replaceMode === mode
                              ? 'border-[#00C8B3] bg-[#1D2430] text-[#00C8B3]'
                              : 'border-[#252A36] bg-[#15181F] text-[#94A3B8] hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {selectedClip.bgRemoval.replaceMode === 'color' && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-[#94A3B8]">Cor de preenchimento</span>
                        <input
                          type="color"
                          value={selectedClip.bgRemoval.replaceColor || '#111827'}
                          onChange={(e) => onUpdateBgRemoval({ replaceColor: e.target.value })}
                          className="w-8 h-7 rounded cursor-pointer bg-transparent border border-[#252A36]"
                        />
                      </div>
                    )}

                    {selectedClip.bgRemoval.replaceMode === 'image' && (
                      <div className="grid grid-cols-3 gap-1.5 pt-1">
                        {imageAssets.map((img) => (
                          <button
                            key={img.id}
                            onClick={() => onUpdateBgRemoval({ replaceImageSrc: img.id })}
                            className={`aspect-video rounded overflow-hidden border cursor-pointer ${
                              selectedClip.bgRemoval.replaceImageSrc === img.id
                                ? 'border-[#00C8B3]'
                                : 'border-[#252A36]'
                            }`}
                          >
                            <img
                              src={img.src}
                              alt={img.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                        {imageAssets.length === 0 && (
                          <div className="col-span-3 flex items-center gap-1.5 text-[11px] text-[#64748B]">
                            <ImagePlus className="w-3.5 h-3.5" />
                            Importe uma imagem na aba Mídia.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
