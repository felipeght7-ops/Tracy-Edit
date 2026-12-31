import { Download, FolderOpen, Redo2, RotateCcw, Save, Undo2 } from 'lucide-react';
import { ASPECT_RATIO_LABELS, type AspectRatioId } from '../types/editor';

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
}

const ASPECT_OPTIONS: AspectRatioId[] = ['16:9', '9:16', '1:1', '4:5'];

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
}: TopBarProps) {
  return (
    <header className="h-12 shrink-0 bg-[#15181F] border-b border-[#252A36] px-2.5 sm:px-4 flex items-center justify-between gap-2 sm:gap-5 z-30">
      {/* Zone 1: Round Brand Logo + Wordmark + Editable Project Name */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <img
            src="/assets/aistudio/image_117abb79.png"
            alt="Tracy Edit"
            className="w-8 h-8 rounded-full object-cover border border-[#F5B942]/60 bg-black shrink-0"
          />
          <span className="font-[var(--font-display)] font-bold text-[14px] sm:text-[15px] tracking-tight text-white whitespace-nowrap">
            Tracy <span className="text-[#F5B942]">Edit</span>
          </span>
        </div>

        <span className="text-[#3B445A] select-none hidden md:inline">/</span>

        <input
          type="text"
          value={projectName}
          onChange={(e) => onRenameProject(e.target.value)}
          aria-label="Nome do projeto"
          className="hidden md:block bg-transparent hover:bg-[#1B1F28] focus:bg-[#1B1F28] border border-transparent focus:border-[#00C8B3]/60 rounded px-2 py-1 text-[13px] font-medium text-[#E2E8F0] outline-none w-44 lg:w-52 truncate transition-colors"
        />
        {savedLabel && (
          <span className="hidden xl:inline text-[11px] text-[#94A3B8] whitespace-nowrap shrink-0">
            {savedLabel}
          </span>
        )}
      </div>

      {/* Zone 2: Studio Controls (Aspect Ratio, Undo/Redo, Import, Save) */}
      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        <div className="hidden md:flex items-center gap-0.5 p-0.5 bg-[#0E1014] border border-[#252A36] rounded-md">
          {ASPECT_OPTIONS.map((ar) => (
            <button
              key={ar}
              onClick={() => onChangeAspectRatio(ar)}
              title={ASPECT_RATIO_LABELS[ar]}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                aspectRatio === ar
                  ? 'bg-[#232836] text-[#00C8B3]'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              {ar}
            </button>
          ))}
        </div>

        <div className="hidden md:block h-4 w-px bg-[#252A36]" />

        <div className="flex items-center gap-0.5">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            title="Desfazer (Ctrl+Z)"
            className="p-1.5 rounded text-[#94A3B8] hover:text-white hover:bg-[#232836] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            title="Refazer (Ctrl+Shift+Z)"
            className="p-1.5 rounded text-[#94A3B8] hover:text-white hover:bg-[#232836] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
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
          className="hidden md:block p-1.5 rounded text-[#64748B] hover:text-[#CBD5E1] hover:bg-[#232836] transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Zone 3: Primary Export CTA */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onOpenExport}
          className="flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-md bg-[#00C8B3] hover:bg-[#00E0C8] text-[#081314] font-semibold text-[12px] sm:text-[12.5px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 stroke-[2.4]" />
          <span>Exportar</span>
        </button>
      </div>
    </header>
  );
}
