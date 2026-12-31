import type { AspectRatioId, EditorProject } from '../types/editor';

export interface SavedProjectMeta {
  id: string;
  name: string;
  aspectRatio: AspectRatioId;
  fps: 24 | 30 | 60;
  clipCount: number;
  duration: number;
  thumbnail?: string;
  updatedAt: number;
}

export interface StudioSettings {
  defaultAspectRatio: AspectRatioId;
  defaultFps: 24 | 30 | 60;
  autoSave: boolean;
}

const PROJECTS_INDEX_KEY = 'tracy_edit_projects_index_v1';
const PROJECT_DATA_PREFIX = 'tracy_edit_proj_data_';
const SETTINGS_KEY = 'tracy_edit_settings_v1';
const LEGACY_STORAGE_KEY = 'tracy_edit_project_v2';

export function computeProjectDuration(project: EditorProject): number {
  let maxEnd = 0;
  for (const c of project.clips) {
    maxEnd = Math.max(maxEnd, c.start + c.duration);
  }
  return maxEnd;
}

export function loadStudioSettings(): StudioSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StudioSettings>;
      return {
        defaultAspectRatio: parsed.defaultAspectRatio || '9:16',
        defaultFps: parsed.defaultFps === 24 || parsed.defaultFps === 60 ? parsed.defaultFps : 30,
        autoSave: parsed.autoSave !== false,
      };
    }
  } catch {
    // ignore
  }
  return {
    defaultAspectRatio: '9:16',
    defaultFps: 30,
    autoSave: true,
  };
}

export function saveStudioSettings(settings: StudioSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function listSavedProjects(): SavedProjectMeta[] {
  try {
    const raw = localStorage.getItem(PROJECTS_INDEX_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SavedProjectMeta[];
      if (Array.isArray(parsed)) {
        return parsed.sort((a, b) => b.updatedAt - a.updatedAt);
      }
    }
    // Migrate legacy single project if it has clips
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as EditorProject;
      if (legacy && Array.isArray(legacy.clips) && legacy.clips.length > 0) {
        saveProjectToStore(legacy);
        return listSavedProjects();
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function loadProjectFromStore(id: string): EditorProject | null {
  try {
    const raw = localStorage.getItem(PROJECT_DATA_PREFIX + id);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EditorProject;
    if (parsed && Array.isArray(parsed.tracks) && Array.isArray(parsed.clips)) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveProjectToStore(project: EditorProject, thumbnail?: string): SavedProjectMeta | null {
  try {
    const now = Date.now();
    const toSave: EditorProject = { ...project, updatedAt: now };
    localStorage.setItem(PROJECT_DATA_PREFIX + project.id, JSON.stringify(toSave));
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(toSave));

    const existing = listSavedProjectsRaw();
    const prevMeta = existing.find((m) => m.id === project.id);
    const meta: SavedProjectMeta = {
      id: project.id,
      name: project.name || 'Projeto sem título',
      aspectRatio: project.aspectRatio,
      fps: project.fps,
      clipCount: project.clips.length,
      duration: computeProjectDuration(project),
      thumbnail: thumbnail || prevMeta?.thumbnail,
      updatedAt: now,
    };
    const nextList = [meta, ...existing.filter((m) => m.id !== project.id)].slice(0, 40);
    localStorage.setItem(PROJECTS_INDEX_KEY, JSON.stringify(nextList));
    return meta;
  } catch {
    return null;
  }
}

function listSavedProjectsRaw(): SavedProjectMeta[] {
  try {
    const raw = localStorage.getItem(PROJECTS_INDEX_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SavedProjectMeta[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export function duplicateProjectInStore(id: string): EditorProject | null {
  const source = loadProjectFromStore(id);
  if (!source) return null;
  const existingMeta = listSavedProjectsRaw().find((m) => m.id === id);
  const newId = `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const copy: EditorProject = {
    ...source,
    id: newId,
    name: `${source.name} (Cópia)`,
    updatedAt: Date.now(),
  };
  saveProjectToStore(copy, existingMeta?.thumbnail);
  return copy;
}

export function renameProjectInStore(id: string, newName: string): void {
  const clean = newName.trim() || 'Projeto sem título';
  const proj = loadProjectFromStore(id);
  if (proj) {
    proj.name = clean;
    proj.updatedAt = Date.now();
    try {
      localStorage.setItem(PROJECT_DATA_PREFIX + id, JSON.stringify(proj));
    } catch {
      // ignore
    }
  }
  const list = listSavedProjectsRaw().map((m) =>
    m.id === id ? { ...m, name: clean, updatedAt: Date.now() } : m
  );
  try {
    localStorage.setItem(PROJECTS_INDEX_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function deleteProjectFromStore(id: string): void {
  try {
    localStorage.removeItem(PROJECT_DATA_PREFIX + id);
    const list = listSavedProjectsRaw().filter((m) => m.id !== id);
    localStorage.setItem(PROJECTS_INDEX_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function clearAllSavedProjects(): void {
  try {
    const list = listSavedProjectsRaw();
    for (const m of list) {
      localStorage.removeItem(PROJECT_DATA_PREFIX + m.id);
    }
    localStorage.removeItem(PROJECTS_INDEX_KEY);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function formatRelativeDate(ts: number): string {
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'Agora mesmo';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Há ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `Há ${diffH}h`;
  const diffD = Math.floor(diffH / 24);
  if (diffD < 7) return `Há ${diffD} dia${diffD > 1 ? 's' : ''}`;
  return new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}
