import { type EditorProject, type MediaAsset } from '../types/editor';

export const BUILTIN_MEDIA_ASSETS: MediaAsset[] = [];

export function createStarterProject(): EditorProject {
  return {
    id: 'proj-empty',
    name: 'Novo Projeto',
    aspectRatio: '16:9',
    fps: 30,
    updatedAt: Date.now(),
    tracks: [
      { id: 'track-text-1', name: 'Legendas / Texto', type: 'text', muted: false, hidden: false, locked: false, height: 48 },
      { id: 'track-overlay-1', name: 'Sobreposição (V2)', type: 'overlay', muted: false, hidden: false, locked: false, height: 58 },
      { id: 'track-video-1', name: 'Vídeo Principal (V1)', type: 'video', muted: false, hidden: false, locked: false, height: 64 },
      { id: 'track-audio-1', name: 'Áudio 1 (Voz)', type: 'audio', muted: false, hidden: false, locked: false, height: 48 },
      { id: 'track-audio-2', name: 'Trilha Sonora', type: 'audio', muted: false, hidden: false, locked: false, height: 48 },
    ],
    clips: [],
  };
}
