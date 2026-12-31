import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FolderOpen,
  Home,
  Redo2,
  RotateCcw,
  Save,
  Undo2,
  X,
} from 'lucide-react';
import { ASPECT_RATIO_LABELS, type AspectRatioId } from '../types/editor';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  projectName: string;
  onRenameProject: (name: string) => void;
  aspectRatio: AspectRatioId;
  onChangeAspectRatio: (ar: AspectRatioId) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSaveProject: () => void;
  onResetProject: () => void;
  onOpenExport: () => void;
  savedLabel: string | null;
  onOpenImport: () => void;
  onGoHome?: () => void;
  onExitWithoutSaving?: () => void;
}

const ASPECT_OPTIONS: AspectRatioId[] = ['9:16', '16:9', '1:1', '4:5', '3:4', 'free'];

export function TopBar({
  projectName,
  onRenameProject,
  aspectRatio,
  onChangeAspectRatio,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSaveProject,
  onResetProject,
  onOpenExport,
  savedLabel,
  onOpenImport,
  onGoHome,
  onExitWithoutSaving,
}: TopBarProps) {
  const [ratioMenuOpen, setRatioMenuOpen] = useState(false);
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const ratioRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!ratioMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (ratioRef.current && !ratioRef.current.contains(e.target as Node)) {
        setRatioMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [ratioMenuOpen]);

  return (
    <>
      <header className="h-12 shrink-0 bg-[#101010] lg:bg-[#15181F] border-b border-white/10 lg:border-[#252A36] px-2.5 sm:px-4 flex items-center justify-between gap-1.5 sm:gap-5 z-30">
        {/* Zone 1: Exit / Home + Brand Logo + Editable Project Name */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          {onGoHome && (
            <>
              <button
                onClick={() => setExitModalOpen(true)}
                title="Sair do editor"
                aria-label="Sair do editor"
                className="lg:hidden p-1.5 rounded-full text-white/90 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
              <button
                onClick={onGoHome}
                title="Voltar ao início e projetos salvos"
                className="hidden lg:flex p-1.5 rounded-md text-[#94A3B8] hover:text-white hover:bg-[#232836] transition-colors cursor-pointer shrink-0"
              >
                <Home className="w-4 h-4" />
              </button>
            </>
          )}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <img
              src="/assets/aistudio/image_117abb79.png"
              alt="Tracy Edit"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover border border-[#F5B942]/60 bg-black shrink-0"
            />
            <span className="font-[var(--font-display)] font-bold text-[13px] sm:text-[15px] tracking-tight text-white whitespace-nowrap hidden min-[440px]:inline">
              Tracy <span className="text-[#F5B942]">Edit</span>
            </span>
          </div>

          <span className="text-[#3B445A] select-none hidden md:inline">/</span>

          <input
            type="text"
            value={projectName}
            onChange={(e) => onRenameProject(e.target.value)}
            aria-label="Nome do projeto"
            className="hidden md:block bg-transparent hover:bg-[#1B1F28] focus:bg-[#1B1F28] border border-transparent focus:border-[#EC4899]/60 rounded px-2 py-1 text-[13px] font-medium text-[#E2E8F0] outline-none w-44 lg:w-52 truncate transition-colors"
          />
          {savedLabel && (
            <span className="hidden xl:inline text-[11px] text-[#94A3B8] whitespace-nowrap shrink-0">
              {savedLabel}
            </span>
          )}
        </div>

        {/* Zone 2: Studio Controls (Aspect Ratio, Undo/Redo, Import, Save) */}
        <div className="flex items-center gap-1 sm:gap-3 shrink-0">
          {/* Desktop aspect ratio selector */}
          <div className="hidden md:flex items-center gap-0.5 p-0.5 bg-[#0E1014] border border-[#252A36] rounded-md">
            {ASPECT_OPTIONS.map((ar) => (
              <button
                key={ar}
                onClick={() => onChangeAspectRatio(ar)}
                title={ASPECT_RATIO_LABELS[ar]}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  aspectRatio === ar
                    ? 'bg-[#232836] text-[#EC4899]'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {ar === 'free' ? 'Livre' : ar}
              </button>
            ))}
          </div>

          {/* Mobile crisp format button (ex: 9:16) with quick dropdown */}
          <div ref={ratioRef} className="relative md:hidden">
            <button
              onClick={() => setRatioMenuOpen((v) => !v)}
              title="Formato do vídeo"
              aria-label={`Formato do vídeo: ${aspectRatio}`}
              className="flex items-center gap-1 px-2 py-1 rounded-full bg-white/8 border border-white/15 hover:border-[#EC4899]/70 text-[11px] font-semibold text-[#F472B6] tabular-nums cursor-pointer whitespace-nowrap"
            >
              <span>{aspectRatio === 'free' ? 'Livre' : aspectRatio}</span>
              <ChevronDown className="w-3 h-3 text-white/60" />
            </button>

            {ratioMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-36 rounded-xl bg-[#1A1A1F] border border-white/12 shadow-2xl py-1 z-50">
                {ASPECT_OPTIONS.map((ar) => (
                  <button
                    key={ar}
                    onClick={() => {
                      onChangeAspectRatio(ar);
                      setRatioMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left text-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                      aspectRatio === ar
                        ? 'bg-[#EC4899]/20 text-[#F472B6] font-semibold'
                        : 'text-[#E2E8F0] hover:bg-white/8'
                    }`}
                  >
                    <span>{ar === 'free' ? 'Livre' : ar}</span>
                    <span className="text-[10px] text-white/50">
                      {ar === '16:9'
                        ? 'YouTube'
                        : ar === '9:16'
                          ? 'Reels'
                          : ar === '1:1'
                            ? 'Post'
                            : ar === '4:5'
                              ? 'Feed'
                              : ar === '3:4'
                                ? 'Vertical'
                                : 'Flex'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="hidden md:block h-4 w-px bg-[#252A36]" />

          <div className="flex items-center gap-0.5">
            <button
              onClick={onUndo}
              disabled={!canUndo}
              title="Desfazer (Ctrl+Z)"
              aria-label="Desfazer"
              className="p-1.5 rounded-full text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={onRedo}
              disabled={!canRedo}
              title="Refazer (Ctrl+Shift+Z)"
              aria-label="Refazer"
              className="p-1.5 rounded-full text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          <div className="hidden sm:block h-4 w-px bg-[#252A36]" />

          <button
            onClick={onOpenImport}
            title="Importar arquivos de mídia"
            className="hidden sm:flex items-center gap-1.5 px-2 py-1.5 text-[12px] font-medium text-[#CBD5E1] hover:text-white hover:bg-[#232836] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Importar</span>
          </button>

          <button
            onClick={onSaveProject}
            title="Salvar projeto no navegador"
            className="hidden sm:flex items-center gap-1.5 px-2 py-1.5 text-[12px] font-medium text-[#CBD5E1] hover:text-white hover:bg-[#232836] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Salvar</span>
          </button>

          <button
            onClick={onResetProject}
            title="Novo projeto em branco"
            className="hidden lg:flex p-1.5 rounded text-[#94A3B8] hover:text-white hover:bg-[#232836] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Zone 3: Install App + Primary Export CTA */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden sm:block">
            <PWAInstallButton />
          </div>
          <button
            onClick={onOpenExport}
            className="flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full lg:rounded-md bg-[#EC4899] hover:bg-[#DB2777] text-white font-semibold text-[11.5px] sm:text-[12.5px] shadow-[0_0_16px_rgba(236,72,153,0.35)] lg:shadow-none transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 stroke-[2.4]" />
            <span>Exportar</span>
          </button>
        </div>
      </header>

      {/* Mobile Exit Confirmation Modal */}
      {exitModalOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[90] bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          onClick={() => setExitModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#18181B] border border-white/12 p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1 text-center">
              <h2 className="text-[16px] font-bold text-white">Sair do editor?</h2>
              <p className="text-[12.5px] text-white/60 leading-snug">
                Deseja salvar as alterações de “{projectName}” antes de voltar?
              </p>
            </div>
            <div className="space-y-2 pt-1">
              <button
                onClick={() => {
                  setExitModalOpen(false);
                  onGoHome?.();
                }}
                className="w-full py-2.5 rounded-xl bg-[#EC4899] hover:bg-[#DB2777] text-white font-semibold text-[13.5px] transition-colors cursor-pointer"
              >
                Salvar e sair
              </button>
              <button
                onClick={() => {
                  setExitModalOpen(false);
                  if (onExitWithoutSaving) {
                    onExitWithoutSaving();
                  } else {
                    onGoHome?.();
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-white/8 hover:bg-white/14 text-white/85 font-medium text-[13.5px] transition-colors cursor-pointer"
              >
                Sair sem salvar
              </button>
              <button
                onClick={() => setExitModalOpen(false)}
                className="w-full py-2 rounded-xl text-white/55 hover:text-white text-[13px] font-medium transition-colors cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
