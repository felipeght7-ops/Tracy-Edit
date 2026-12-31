import { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Edit3,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Play,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatRelativeDate,
  type SavedProjectMeta,
  type StudioSettings,
} from '../lib/projectStore';
import { ASPECT_RATIO_LABELS, formatTimecode, type AspectRatioId } from '../types/editor';
import { PWAInstallButton } from './PWAInstallButton';

export interface ProjectTemplate {
  id: string;
  name: string;
  ratio: AspectRatioId;
  fps: 24 | 30 | 60;
  subtitle: string;
  accent: string;
  badge: string;
}

const TEMPLATES: ProjectTemplate[] = [
  {
    id: 'reels-viral',
    name: 'Reels & TikTok',
    ratio: '9:16',
    fps: 60,
    subtitle: 'Vertical fluido para vídeos curtos',
    accent: 'from-[#831843] via-[#BE185D] to-[#EC4899]',
    badge: '9:16',
  },
  {
    id: 'youtube-pro',
    name: 'YouTube Cinema',
    ratio: '16:9',
    fps: 30,
    subtitle: 'Widescreen para vlogs e canais',
    accent: 'from-[#1E1B4B] via-[#4C1D95] to-[#EC4899]',
    badge: '16:9',
  },
  {
    id: 'insta-feed',
    name: 'Feed Instagram',
    ratio: '4:5',
    fps: 30,
    subtitle: 'Proporção ideal para engajamento',
    accent: 'from-[#701A75] via-[#C026D3] to-[#F5B942]',
    badge: '4:5',
  },
  {
    id: 'square-post',
    name: 'Post Quadrado',
    ratio: '1:1',
    fps: 30,
    subtitle: 'Anúncios e carrosséis rápidos',
    accent: 'from-[#0F172A] via-[#831843] to-[#F472B6]',
    badge: '1:1',
  },
  {
    id: 'vertical-34',
    name: 'Portrait 3:4',
    ratio: '3:4',
    fps: 30,
    subtitle: 'Corte vertical clássico de retrato',
    accent: 'from-[#3B0764] via-[#DB2777] to-[#FB7185]',
    badge: '3:4',
  },
  {
    id: 'free-studio',
    name: 'Formato Livre',
    ratio: 'free',
    fps: 30,
    subtitle: 'Enquadramento flexível no estúdio',
    accent: 'from-[#18181B] via-[#3F3F46] to-[#EC4899]',
    badge: 'Livre',
  },
];

const TUTORIALS = [
  {
    title: '1. Corte rápido e limpeza de pausas',
    body: 'Importe seu vídeo pela galeria, posicione a agulha e toque em Dividir. Você também pode pedir para a Assistente Tracy cortar respirações e silêncios automaticamente.',
  },
  {
    title: '2. Transições entre cortes',
    body: 'Abra Transições para ver a pré-visualização animada. No computador, arraste para o botão [+] entre dois clipes; no celular, toque na transição e depois no [+].',
  },
  {
    title: '3. Remover fundo com Desfoque ou Tela verde',
    body: 'Toque na aba Fundo e o recorte é ativado imediatamente. Escolha entre Sem fundo, Desfoque, Tela verde ou Imagem de fundo.',
  },
  {
    title: '4. Narração, músicas e mixagem',
    body: 'Na aba Áudio você pode ouvir e adicionar trilhas livres, importar músicas do celular ou gravar sua voz direto na linha do tempo.',
  },
  {
    title: '5. Exportação em até 4K',
    body: 'Toque em Exportar para escolher 480p, 720p, 1080p, 2K ou 4K, selecionar 24/30/60 FPS, conferir o tamanho estimado e compartilhar nas redes.',
  },
];

interface HomeScreenProps {
  savedProjects: SavedProjectMeta[];
  settings: StudioSettings;
  onUpdateSettings: (next: StudioSettings) => void;
  onClearAllProjects: () => void;
  onNewVideoFromGallery: (ratio?: AspectRatioId, fps?: 24 | 30 | 60) => void;
  onNewBlankVideo: (ratio?: AspectRatioId, fps?: 24 | 30 | 60, name?: string) => void;
  onOpenPhotoEditor: () => void;
  onOpenSavedProject: (id: string) => void;
  onDuplicateProject: (id: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onDeleteProject: (id: string) => void;
  onResumeCurrent: () => void;
  hasActiveSession: boolean;
}

export function HomeScreen({
  savedProjects,
  settings,
  onUpdateSettings,
  onClearAllProjects,
  onNewVideoFromGallery,
  onNewBlankVideo,
  onOpenPhotoEditor,
  onOpenSavedProject,
  onDuplicateProject,
  onRenameProject,
  onDeleteProject,
  onResumeCurrent,
  hasActiveSession,
}: HomeScreenProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tutorialsOpen, setTutorialsOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [projectFilter, setProjectFilter] = useState('');

  const visibleProjects = useMemo(() => {
    const q = projectFilter.trim().toLowerCase();
    if (!q) return savedProjects;
    return savedProjects.filter((p) => p.name.toLowerCase().includes(q));
  }, [savedProjects, projectFilter]);

  const startRename = (proj: SavedProjectMeta) => {
    setRenamingId(proj.id);
    setRenameDraft(proj.name);
  };

  const commitRename = () => {
    if (renamingId && renameDraft.trim()) {
      onRenameProject(renamingId, renameDraft.trim());
    }
    setRenamingId(null);
  };

  return (
    <div className="min-h-screen w-full bg-[#090A0E] text-[#F1F5F9] flex flex-col overflow-x-hidden">
      {/* Sticky Minimal Header */}
      <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 bg-[#090A0E]/90 backdrop-blur-md border-b border-[#1E222D] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/assets/aistudio/image_117abb79.png"
            alt="Tracy Edit"
            className="w-9 h-9 rounded-full object-cover border-2 border-[#F5B942]/70 bg-black shrink-0"
          />
          <div className="leading-tight min-w-0">
            <h1 className="font-display font-bold text-[16px] tracking-tight text-white truncate">
              Tracy <span className="text-[#F5B942]">Edit</span>
            </h1>
            <p className="text-[10.5px] text-[#8B95A8] truncate">Estúdio criativo mobile</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton />
          <button
            onClick={() => setTutorialsOpen(true)}
            title="Tutoriais e novidades"
            className="p-2 rounded-lg bg-[#141720] hover:bg-[#1E2230] border border-[#232836] text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
          </button>
          <button
            onClick={() => setSettingsOpen(true)}
            title="Configurações"
            className="p-2 rounded-lg bg-[#141720] hover:bg-[#1E2230] border border-[#232836] text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-7 pb-14">
        {/* Hero Creation Cards */}
        <section className="space-y-3">
          {hasActiveSession && (
            <button
              onClick={onResumeCurrent}
              className="w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#1A1320] hover:bg-[#24172B] border border-[#EC4899]/40 transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#EC4899]/20 flex items-center justify-center shrink-0">
                  <Play className="w-4 h-4 text-[#F472B6] fill-current ml-0.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold text-white truncate">
                    Continuar edição atual
                  </p>
                  <p className="text-[11px] text-[#F9A8D4]/80 truncate">
                    Voltar imediatamente para a linha do tempo
                  </p>
                </div>
              </div>
              <span className="text-[11.5px] font-semibold text-[#F472B6] shrink-0">Abrir →</span>
            </button>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Primary CTA: New Video from Gallery */}
            <button
              onClick={() => onNewVideoFromGallery(settings.defaultAspectRatio, settings.defaultFps)}
              className="sm:col-span-2 group relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#DB2777] via-[#BE185D] to-[#701A75] p-5 sm:p-6 text-left shadow-[0_18px_45px_rgba(219,39,119,0.28)] border border-[#F472B6]/40 hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer"
            >
              <div className="absolute -right-8 -top-10 w-36 h-36 rounded-full bg-[#F5B942]/20 blur-2xl pointer-events-none" />
              <div className="relative z-10 flex items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/90">
                    <Film className="w-3.5 h-3.5" />
                    Editor de Vídeo Pro
                  </div>
                  <h2 className="font-display text-[22px] sm:text-[26px] font-extrabold text-white leading-tight">
                    Novo Projeto
                  </h2>
                  <p className="text-[12.5px] text-white/85 max-w-xs leading-snug">
                    Selecione vídeos e fotos da galeria e abra direto na linha do tempo.
                  </p>
                </div>
                <div className="w-14 h-14 rounded-2xl bg-white/18 backdrop-blur-xs border border-white/30 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <Plus className="w-7 h-7 text-white stroke-[2.6]" />
                </div>
              </div>
            </button>

            {/* Secondary Cards: Photo Editor & Blank Canvas */}
            <div className="grid grid-cols-2 sm:grid-cols-1 gap-3">
              <button
                onClick={onOpenPhotoEditor}
                className="group rounded-2xl bg-[#131620] hover:bg-[#191D2A] border border-[#252A36] hover:border-[#EC4899]/60 p-4 text-left transition-all cursor-pointer flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <p className="text-[14px] font-bold text-white flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-[#F472B6] shrink-0" />
                    <span className="truncate">Editar Foto</span>
                  </p>
                  <p className="text-[11px] text-[#8B95A8] mt-0.5 truncate">
                    Filtros, recorte e texto
                  </p>
                </div>
              </button>

              <button
                onClick={() => onNewBlankVideo(settings.defaultAspectRatio, settings.defaultFps)}
                className="group rounded-2xl bg-[#131620] hover:bg-[#191D2A] border border-[#252A36] hover:border-[#F5B942]/60 p-4 text-left transition-all cursor-pointer flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <p className="text-[14px] font-bold text-white flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-[#F5B942] shrink-0" />
                    <span className="truncate">Em Branco</span>
                  </p>
                  <p className="text-[11px] text-[#8B95A8] mt-0.5 truncate">
                    Começar do zero
                  </p>
                </div>
              </button>
            </div>
          </div>
        </section>

        {/* Templates & Aspect Ratios */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#EC4899]" />
              Modelos e Formatos
            </h3>
            <span className="text-[11px] text-[#64748B]">Toque para criar</span>
          </div>
          <div className="flex gap-2.5 overflow-x-auto pb-1.5 snap-x">
            {TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                onClick={() => onNewBlankVideo(tpl.ratio, tpl.fps, tpl.name)}
                className="snap-start shrink-0 w-[148px] sm:w-[162px] rounded-xl overflow-hidden bg-[#131620] border border-[#252A36] hover:border-[#EC4899]/70 transition-all text-left cursor-pointer group"
              >
                <div className={`h-20 bg-gradient-to-br ${tpl.accent} p-2.5 flex flex-col justify-between relative`}>
                  <span className="self-start text-[10px] font-bold px-2 py-0.5 rounded bg-black/45 text-white backdrop-blur-xs">
                    {tpl.badge}
                  </span>
                  <span className="text-[10px] font-medium text-white/90">{tpl.fps} FPS</span>
                </div>
                <div className="p-2.5">
                  <p className="text-[12.5px] font-semibold text-white truncate group-hover:text-[#F472B6] transition-colors">
                    {tpl.name}
                  </p>
                  <p className="text-[10.5px] text-[#8B95A8] line-clamp-1 mt-0.5">
                    {tpl.subtitle}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Recent Projects & Saved Gallery */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[14px] font-bold text-white flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-[#F5B942]" />
              Projetos Salvos
              <span className="text-[11px] font-normal text-[#64748B] tabular-nums">
                ({savedProjects.length})
              </span>
            </h3>
            {savedProjects.length > 2 && (
              <input
                type="text"
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                placeholder="Buscar projeto..."
                className="bg-[#131620] border border-[#252A36] focus:border-[#EC4899] rounded-lg px-3 py-1 text-[12px] text-white outline-none placeholder:text-[#64748B] w-44"
              />
            )}
          </div>

          {visibleProjects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#2A3040] bg-[#101219] px-5 py-10 text-center space-y-2">
              <Film className="w-7 h-7 mx-auto text-[#475569]" />
              <p className="text-[13px] font-medium text-[#CBD5E1]">
                {savedProjects.length === 0
                  ? 'Nenhum projeto salvo ainda'
                  : 'Nenhum projeto encontrado na busca'}
              </p>
              <p className="text-[11.5px] text-[#64748B] max-w-xs mx-auto">
                Suas edições são salvas automaticamente no dispositivo para você continuar quando quiser.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleProjects.map((proj) => (
                <div
                  key={proj.id}
                  className="rounded-xl overflow-hidden bg-[#131620] border border-[#252A36] hover:border-[#EC4899]/60 transition-colors flex flex-col"
                >
                  <button
                    onClick={() => onOpenSavedProject(proj.id)}
                    className="relative aspect-video w-full bg-[#0C0E14] overflow-hidden cursor-pointer group text-left"
                  >
                    {proj.thumbnail ? (
                      <img
                        src={proj.thumbnail}
                        alt={proj.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-[#1B1322] via-[#131620] to-[#0C0E14] flex items-center justify-center">
                        <Film className="w-8 h-8 text-[#EC4899]/60" />
                      </div>
                    )}
                    <div className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-white tabular-nums">
                      {formatTimecode(proj.duration).slice(0, 5)}
                    </div>
                    <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/70 text-[9.5px] font-semibold text-[#F472B6]">
                      {proj.aspectRatio === 'free' ? 'Livre' : proj.aspectRatio}
                    </div>
                  </button>

                  <div className="p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {renamingId === proj.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename();
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            className="w-full bg-[#0E1014] border border-[#EC4899] rounded px-2 py-0.5 text-[12px] text-white outline-none"
                          />
                          <button
                            onClick={commitRename}
                            className="p-1 rounded bg-[#DB2777] text-white cursor-pointer"
                            title="Confirmar nome"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => onOpenSavedProject(proj.id)}
                          className="text-left w-full cursor-pointer"
                        >
                          <p className="text-[13px] font-semibold text-white truncate hover:text-[#F472B6] transition-colors">
                            {proj.name}
                          </p>
                          <p className="text-[10.5px] text-[#8B95A8] tabular-nums">
                            {formatRelativeDate(proj.updatedAt)} · {proj.clipCount} clipe{proj.clipCount === 1 ? '' : 's'}
                          </p>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        onClick={() => startRename(proj)}
                        title="Renomear projeto"
                        className="p-1.5 rounded text-[#8B95A8] hover:text-white hover:bg-[#1F2432] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onDuplicateProject(proj.id)}
                        title="Duplicar projeto"
                        className="p-1.5 rounded text-[#8B95A8] hover:text-white hover:bg-[#1F2432] cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onDeleteProject(proj.id)}
                        title="Excluir projeto"
                        className="p-1.5 rounded text-[#8B95A8] hover:text-[#F87171] hover:bg-[#1F2432] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Quick Tutorials Preview Strip */}
        <section className="rounded-2xl bg-[#131620] border border-[#252A36] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EC4899]/18 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 text-[#F472B6]" />
            </div>
            <div>
              <h4 className="text-[13.5px] font-bold text-white">Tutoriais e Novidades</h4>
              <p className="text-[11.5px] text-[#8B95A8]">
                Aprenda cortes rápidos, transições animadas, remoção de fundo e narração em minutos.
              </p>
            </div>
          </div>
          <button
            onClick={() => setTutorialsOpen(true)}
            className="px-4 py-2 rounded-lg bg-[#1F2432] hover:bg-[#2A3142] border border-[#323A4E] text-[12px] font-semibold text-white whitespace-nowrap cursor-pointer"
          >
            Ver dicas
          </button>
        </section>
      </main>

      {/* Settings Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#141720] border border-[#2A3040] shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#232836] flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-white">Configurações</h3>
              <button
                onClick={() => setSettingsOpen(false)}
                className="p-1.5 rounded text-[#8B95A8] hover:text-white hover:bg-[#232836] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <label className="block space-y-1.5">
                <span className="text-[12px] font-medium text-[#CBD5E1]">Proporção padrão</span>
                <select
                  value={settings.defaultAspectRatio}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      defaultAspectRatio: e.target.value as AspectRatioId,
                    })
                  }
                  className="w-full bg-[#0C0E14] border border-[#252A36] rounded-lg px-3 py-2 text-[13px] text-white outline-none focus:border-[#EC4899]"
                >
                  {(Object.keys(ASPECT_RATIO_LABELS) as AspectRatioId[]).map((ar) => (
                    <option key={ar} value={ar}>
                      {ASPECT_RATIO_LABELS[ar]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-[12px] font-medium text-[#CBD5E1]">Taxa de quadros padrão</span>
                <select
                  value={settings.defaultFps}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      defaultFps: Number(e.target.value) as 24 | 30 | 60,
                    })
                  }
                  className="w-full bg-[#0C0E14] border border-[#252A36] rounded-lg px-3 py-2 text-[13px] text-white outline-none focus:border-[#EC4899]"
                >
                  <option value={24}>24 FPS (Cinema)</option>
                  <option value={30}>30 FPS (Padrão)</option>
                  <option value={60}>60 FPS (Fluido)</option>
                </select>
              </label>

              <div className="flex items-center justify-between pt-1">
                <div>
                  <p className="text-[12.5px] font-medium text-white">Salvamento automático</p>
                  <p className="text-[11px] text-[#8B95A8]">Salva suas alterações no aparelho</p>
                </div>
                <button
                  onClick={() =>
                    onUpdateSettings({ ...settings, autoSave: !settings.autoSave })
                  }
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                    settings.autoSave ? 'bg-[#EC4899]' : 'bg-[#2C3344]'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      settings.autoSave ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="pt-3 border-t border-[#232836] flex items-center justify-between">
                <span className="text-[11.5px] text-[#94A3B8]">
                  {savedProjects.length} projeto(s) armazenado(s)
                </span>
                <button
                  onClick={() => {
                    onClearAllProjects();
                    setSettingsOpen(false);
                  }}
                  disabled={savedProjects.length === 0}
                  className="px-3 py-1.5 rounded-lg border border-[#7F1D1D] text-[#FCA5A5] hover:bg-[#450A0A]/60 disabled:opacity-35 text-[11.5px] font-medium cursor-pointer"
                >
                  Limpar salvos
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tutorials Modal */}
      {tutorialsOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[85vh] rounded-2xl bg-[#141720] border border-[#2A3040] shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#232836] flex items-center justify-between shrink-0">
              <h3 className="text-[15px] font-bold text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#EC4899]" />
                Tutoriais e Novidades
              </h3>
              <button
                onClick={() => setTutorialsOpen(false)}
                className="p-1.5 rounded text-[#8B95A8] hover:text-white hover:bg-[#232836] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 overflow-y-auto">
              {TUTORIALS.map((item) => (
                <div
                  key={item.title}
                  className="rounded-xl bg-[#0E1017] border border-[#232836] p-3.5 space-y-1"
                >
                  <p className="text-[13px] font-semibold text-[#F472B6]">{item.title}</p>
                  <p className="text-[12px] text-[#CBD5E1] leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
