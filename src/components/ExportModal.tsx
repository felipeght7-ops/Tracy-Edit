import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, FileText, Loader2, Share2, X } from 'lucide-react';
import { exportProjectVideo } from '../lib/exportEngine';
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

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  projectName: string;
  aspectRatio: AspectRatioId;
  defaultFps: 24 | 30 | 60;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  assets: Record<string, MediaAsset>;
  totalDuration: number;
  onExportSrt: () => void;
  hasCaptions: boolean;
}

const RES_OPTIONS: Array<{ id: ExportResolutionId; label: string; detail: string }> = [
  { id: '480p', label: '480p SD', detail: 'Super leve (WhatsApp)' },
  { id: '720p', label: '720p HD', detail: 'Rápido para prévia' },
  { id: '1080p', label: '1080p Full HD', detail: 'Padrão YouTube / Reels' },
  { id: '2k', label: '2K QHD', detail: 'Alta nitidez' },
  { id: '4k', label: '4K Ultra HD', detail: 'Qualidade máxima' },
];

export function ExportModal({
  open,
  onClose,
  projectName,
  aspectRatio,
  defaultFps,
  tracks,
  clips,
  assets,
  totalDuration,
  onExportSrt,
  hasCaptions,
}: ExportModalProps) {
  const defaultName =
    projectName.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'tracy-edit';
  const [filename, setFilename] = useState(defaultName);
  const [resolution, setResolution] = useState<ExportResolutionId>('2k');
  const [fps, setFps] = useState<24 | 30 | 60>(defaultFps);
  const [format, setFormat] = useState<ExportFormatId>('mp4');
  const [quality, setQuality] = useState<ExportQualityId>('high');

  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState({
    phase: '',
    percent: 0,
    currentFrame: 0,
    totalFrames: 0,
    etaSeconds: 0,
    engine: '',
  });
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const [resultExt, setResultExt] = useState<string>('mp4');
  const [resultSizeMb, setResultSizeMb] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open) {
      setFilename(defaultName);
      setErrorMsg(null);
    }
  }, [open, defaultName]);

  useEffect(() => {
    return () => {
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    };
  }, [resultUrl]);

  if (!open) return null;

  const dims = getExportDimensions(aspectRatio, resolution);
  const bitrateMbps =
    (resolution === '4k' ? 45 : resolution === '2k' ? 24 : resolution === '1080p' ? 12 : resolution === '720p' ? 6 : 2.5) *
    (quality === 'studio' ? 1.45 : quality === 'high' ? 1 : 0.72) *
    (fps === 60 ? 1.35 : 1);
  const estMb = Math.max(0.5, (bitrateMbps * Math.max(1, totalDuration)) / 8);

  const handleStart = async () => {
    setErrorMsg(null);
    if (resultUrl) {
      URL.revokeObjectURL(resultUrl);
      setResultUrl(null);
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setIsExporting(true);

    try {
      const res = await exportProjectVideo({
        filename: filename.trim() || 'tracy-edit',
        resolution,
        aspectRatio,
        fps,
        format,
        quality,
        tracks,
        clips,
        assets,
        totalDuration: Math.max(1, totalDuration),
        signal: ctrl.signal,
        onProgress: setProgress,
      });

      const url = URL.createObjectURL(res.blob);
      setResultUrl(url);
      setResultBlob(res.blob);
      setResultExt(res.extension);
      setResultSizeMb(res.blob.size / (1024 * 1024));

      // Auto-trigger download
      const a = document.createElement('a');
      a.href = url;
      a.download = `${filename.trim() || 'tracy-edit'}-${resolution}.${res.extension}`;
      a.click();
    } catch (err) {
      if (!ctrl.signal.aborted) {
        setErrorMsg(err instanceof Error ? err.message : 'Não foi possível exportar o vídeo.');
      }
    } finally {
      setIsExporting(false);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-[520px] rounded-lg bg-[#15181F] border border-[#2C3344] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#252A36] flex items-center justify-between">
          <div>
            <h2 className="text-[15px] font-semibold text-white">Exportar vídeo</h2>
            <p className="text-[11.5px] text-[#8B95A8] tabular-nums">
              {dims.width}×{dims.height} · {fps} fps · {totalDuration.toFixed(1)}s
            </p>
          </div>
          <button
            onClick={() => {
              if (isExporting) handleCancel();
              onClose();
            }}
            className="p-1.5 rounded text-[#8B95A8] hover:text-white hover:bg-[#232836] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {!isExporting && !resultUrl && (
            <>
              <div className="space-y-1.5">
                <label className="text-[11.5px] font-medium text-[#CBD5E1]">
                  Nome do arquivo
                </label>
                <input
                  type="text"
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  className="w-full bg-[#0E1014] border border-[#252A36] focus:border-[#EC4899] rounded-md px-3 py-2 text-[13px] text-white outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11.5px] font-medium text-[#CBD5E1]">
                  Resolução (Download até 2K / Exportação 4K)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {RES_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => setResolution(opt.id)}
                      className={`text-left px-3 py-2.5 rounded-md border transition-colors cursor-pointer ${
                        resolution === opt.id
                          ? 'border-[#EC4899] bg-[#EC4899]/10 text-white'
                          : 'border-[#252A36] bg-[#101218] text-[#CBD5E1] hover:border-[#475569]'
                      }`}
                    >
                      <p className="text-[12.5px] font-semibold">{opt.label}</p>
                      <p className="text-[10.5px] text-[#8B95A8]">{opt.detail}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[#CBD5E1]">Formato</span>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value as ExportFormatId)}
                    className="w-full bg-[#0E1014] border border-[#252A36] rounded px-2.5 py-2 text-[12px] text-white outline-none"
                  >
                    <option value="mp4">MP4 (H.264)</option>
                    <option value="webm">WebM (VP9)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[#CBD5E1]">Taxa (FPS)</span>
                  <select
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value) as 24 | 30 | 60)}
                    className="w-full bg-[#0E1014] border border-[#252A36] rounded px-2.5 py-2 text-[12px] text-white outline-none"
                  >
                    <option value={24}>24 fps</option>
                    <option value={30}>30 fps</option>
                    <option value={60}>60 fps</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[#CBD5E1]">Qualidade</span>
                  <select
                    value={quality}
                    onChange={(e) => setQuality(e.target.value as ExportQualityId)}
                    className="w-full bg-[#0E1014] border border-[#252A36] rounded px-2.5 py-2 text-[12px] text-white outline-none"
                  >
                    <option value="standard">Padrão</option>
                    <option value="high">Alta</option>
                    <option value="studio">Máxima</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-between text-[11.5px] text-[#94A3B8] pt-1 border-t border-[#252A36]">
                <span>Tamanho estimado</span>
                <span className="font-mono tabular-nums text-[#E2E8F0]">
                  ~{estMb.toFixed(1)} MB · {bitrateMbps.toFixed(0)} Mbps
                </span>
              </div>
            </>
          )}

          {isExporting && (
            <div className="py-5 space-y-4">
              <div className="flex items-center gap-3">
                <Loader2 className="w-5 h-5 text-[#EC4899] animate-spin shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-white truncate">
                    {progress.phase || 'Iniciando renderização...'}
                  </p>
                  <p className="text-[11px] text-[#8B95A8] tabular-nums">
                    Quadro {progress.currentFrame} de {progress.totalFrames}
                    {progress.etaSeconds > 0 ? ` · ~${Math.ceil(progress.etaSeconds)}s restantes` : ''}
                  </p>
                </div>
                <span className="font-mono text-[14px] font-semibold text-[#EC4899] tabular-nums">
                  {progress.percent}%
                </span>
              </div>

              <div className="w-full h-2 rounded-full bg-[#0E1014] overflow-hidden">
                <div
                  className="h-full bg-[#EC4899] transition-all duration-150"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>

              <p className="text-[11px] text-[#64748B]">
                Motor ativo: {progress.engine || 'WebGL2'}. Mantenha esta aba aberta até concluir.
              </p>
            </div>
          )}

          {resultUrl && !isExporting && (
            <div className="py-4 space-y-3 text-center">
              <CheckCircle2 className="w-10 h-10 text-[#EC4899] mx-auto" />
              <div>
                <p className="text-[14px] font-semibold text-white">Exportação concluída</p>
                <p className="text-[12px] text-[#94A3B8] tabular-nums mt-0.5">
                  {dims.width}×{dims.height} · {resultExt.toUpperCase()} · {resultSizeMb.toFixed(1)} MB
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  onClick={async () => {
                    if (!resultBlob) return;
                    const outName = `${filename.trim() || 'tracy-edit'}-${resolution}.${resultExt}`;
                    const file = new File([resultBlob], outName, { type: resultBlob.type || 'video/mp4' });
                    if (navigator.share && navigator.canShare?.({ files: [file] })) {
                      try {
                        await navigator.share({ files: [file], title: projectName });
                        return;
                      } catch {
                        // user canceled
                      }
                    }
                    const a = document.createElement('a');
                    a.href = resultUrl;
                    a.download = outName;
                    a.click();
                  }}
                  className="px-4 py-2 rounded-md bg-[#EC4899] hover:bg-[#F472B6] text-white font-semibold text-[12.5px] inline-flex items-center gap-2 cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  Compartilhar
                </button>
                <a
                  href={resultUrl}
                  download={`${filename.trim() || 'tracy-edit'}-${resolution}.${resultExt}`}
                  className="px-4 py-2 rounded-md bg-[#DB2777] hover:bg-[#EC4899] text-white font-semibold text-[12.5px] inline-flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  Baixar
                </a>
                <button
                  onClick={() => {
                    setResultUrl(null);
                    setResultBlob(null);
                  }}
                  className="px-3.5 py-2 rounded-md border border-[#252A36] hover:border-[#475569] text-[12.5px] text-[#CBD5E1] cursor-pointer"
                >
                  Nova exportação
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <p className="text-[12px] text-[#FCA5A5] bg-[#450A0A]/60 border border-[#7F1D1D] rounded px-3 py-2">
              {errorMsg}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#252A36] bg-[#101218] flex items-center justify-between gap-3">
          <button
            onClick={onExportSrt}
            disabled={!hasCaptions}
            className="flex items-center gap-1.5 text-[12px] text-[#94A3B8] hover:text-white disabled:opacity-35 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Baixar legendas (.SRT)
          </button>

          <div className="flex items-center gap-2">
            {isExporting ? (
              <button
                onClick={handleCancel}
                className="px-4 py-1.5 rounded-md border border-[#7F1D1D] text-[#FCA5A5] hover:bg-[#450A0A] text-[12.5px] font-medium cursor-pointer"
              >
                Cancelar
              </button>
            ) : (
              !resultUrl && (
                <>
                  <button
                    onClick={onClose}
                    className="px-3.5 py-1.5 rounded-md text-[#94A3B8] hover:text-white text-[12.5px] cursor-pointer"
                  >
                    Fechar
                  </button>
                  <button
                    onClick={() => void handleStart()}
                    className="px-5 py-1.5 rounded-md bg-[#DB2777] hover:bg-[#EC4899] text-white font-semibold text-[12.5px] cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 stroke-[2.4]" />
                    Iniciar {resolution.toUpperCase()}
                  </button>
                </>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
