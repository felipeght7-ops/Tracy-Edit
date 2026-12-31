import type { EffectPresetId, TextAnimationId, TransitionId } from '../types/editor';

export interface EffectMeta {
  id: EffectPresetId;
  name: string;
  category: 'Cor' | 'Cinema' | 'Estilizado';
  description: string;
  swatch: string;
}

export const EFFECTS_CATALOG: EffectMeta[] = [
  { id: 'none', name: 'Original', category: 'Cor', description: 'Sem filtro aplicado', swatch: 'linear-gradient(135deg, #334155, #1e293b)' },
  { id: 'cinematic', name: 'Cinema 35mm', category: 'Cinema', description: 'Contraste suave e sombras profundas', swatch: 'linear-gradient(135deg, #0f172a, #475569, #d97706)' },
  { id: 'teal_orange', name: 'Teal & Orange', category: 'Cinema', description: 'Clássico hollywoodiano azul/âmbar', swatch: 'linear-gradient(135deg, #0d9488, #1e293b, #ea580c)' },
  { id: 'vintage', name: 'Vintage 16mm', category: 'Cinema', description: 'Tons quentes desbotados de filme', swatch: 'linear-gradient(135deg, #92400e, #d6a46c, #292524)' },
  { id: 'noir', name: 'Noir P&B', category: 'Cinema', description: 'Preto e branco de alto contraste', swatch: 'linear-gradient(135deg, #f8fafc, #475569, #09090b)' },
  { id: 'warm_gold', name: 'Hora Dourada', category: 'Cor', description: 'Brilho quente natural de pôr do sol', swatch: 'linear-gradient(135deg, #f59e0b, #fbbf24, #78350f)' },
  { id: 'nordic_cold', name: 'Frio Nórdico', category: 'Cor', description: 'Atmosfera azulada e nítida', swatch: 'linear-gradient(135deg, #38bdf8, #1e3a5f, #0f172a)' },
  { id: 'vapor', name: 'Noite Neon', category: 'Estilizado', description: 'Realces violeta e ciano vibrantes', swatch: 'linear-gradient(135deg, #06b6d4, #6366f1, #ec4899)' },
  { id: 'glitch', name: 'Glitch RGB', category: 'Estilizado', description: 'Separação digital de canais RGB', swatch: 'linear-gradient(135deg, #ef4444, #0f172a, #06b6d4)' },
  { id: 'chromatic', name: 'Aberração Óptica', category: 'Estilizado', description: 'Bordas com dispersão de lente', swatch: 'linear-gradient(135deg, #f43f5e, #334155, #14b8a6)' },
  { id: 'film_grain', name: 'Grão de Filme', category: 'Cinema', description: 'Textura orgânica de película', swatch: 'linear-gradient(135deg, #52525b, #27272a, #71717a)' },
  { id: 'blur_soft', name: 'Sonho (Blur)', category: 'Estilizado', description: 'Desfoque suave atmosférico', swatch: 'linear-gradient(135deg, #94a3b8, #475569, #cbd5e1)' },
  { id: 'pixelate', name: 'Pixelado', category: 'Estilizado', description: 'Estilo mosaico retrô 8-bit', swatch: 'linear-gradient(135deg, #00c8b3, #1e293b, #38bdf8)' },
  { id: 'zoom_pulse', name: 'Pulso Dinâmico', category: 'Estilizado', description: 'Respiração sutil no ritmo', swatch: 'linear-gradient(135deg, #ff5c35, #1e293b, #00c8b3)' },
];

export interface TransitionMeta {
  id: TransitionId;
  name: string;
  description: string;
  swatch: string;
}

export const TRANSITIONS_CATALOG: TransitionMeta[] = [
  { id: 'none', name: 'Corte Seco', description: 'Sem transição', swatch: 'linear-gradient(90deg, #334155 50%, #1e293b 50%)' },
  { id: 'dissolve', name: 'Dissolver', description: 'Fusão suave entre clipes', swatch: 'linear-gradient(90deg, #0d9488, #1e293b, #f59e0b)' },
  { id: 'fade_black', name: 'Fade Preto', description: 'Escurece suavemente para preto', swatch: 'linear-gradient(90deg, #334155, #000000, #334155)' },
  { id: 'fade_white', name: 'Fade Branco', description: 'Transição clara para branco', swatch: 'linear-gradient(90deg, #334155, #f8fafc, #334155)' },
  { id: 'wipe_left', name: 'Varredura Esq.', description: 'Revela da direita para esquerda', swatch: 'linear-gradient(90deg, #00c8b3 45%, #1e293b 55%)' },
  { id: 'wipe_right', name: 'Varredura Dir.', description: 'Revela da esquerda para direita', swatch: 'linear-gradient(90deg, #1e293b 45%, #00c8b3 55%)' },
  { id: 'wipe_up', name: 'Varredura Cima', description: 'Revela de baixo para cima', swatch: 'linear-gradient(0deg, #00c8b3 45%, #1e293b 55%)' },
  { id: 'slide_left', name: 'Deslizar', description: 'Movimento lateral de câmera', swatch: 'linear-gradient(90deg, #0f172a, #00c8b3, #38bdf8)' },
  { id: 'zoom_in', name: 'Zoom Entrada', description: 'Aproximação cinematográfica', swatch: 'radial-gradient(circle, #00c8b3, #1e293b)' },
  { id: 'iris', name: 'Íris Circular', description: 'Abertura circular clássica', swatch: 'radial-gradient(circle, #f8fafc 25%, #0f172a 70%)' },
  { id: 'flash', name: 'Flash Rápido', description: 'Clarão de corte dinâmico', swatch: 'linear-gradient(90deg, #1e293b, #fef3c7, #ffffff, #1e293b)' },
];

export const TEXT_PRESETS: Array<{
  id: string;
  label: string;
  sample: string;
  fontSize: number;
  color: string;
  bgColor: string;
  bgOpacity: number;
  outlineColor: string;
  outlineWidth: number;
  animation: TextAnimationId;
  bold: boolean;
  y: number;
}> = [
  {
    id: 'headline',
    label: 'Título Principal',
    sample: 'SEU TÍTULO AQUI',
    fontSize: 82,
    color: '#FFFFFF',
    bgColor: '#000000',
    bgOpacity: 0,
    outlineColor: '#000000',
    outlineWidth: 3,
    animation: 'pop',
    bold: true,
    y: 0,
  },
  {
    id: 'subtitle_cap',
    label: 'Legenda Moderna',
    sample: 'Legenda limpa e fácil de ler',
    fontSize: 48,
    color: '#FFFFFF',
    bgColor: '#000000',
    bgOpacity: 0.65,
    outlineColor: '#000000',
    outlineWidth: 0,
    animation: 'fade',
    bold: true,
    y: 0.36,
  },
  {
    id: 'yellow_viral',
    label: 'Reels / Shorts Amarelo',
    sample: 'ATENÇÃO A ESSA DICA',
    fontSize: 60,
    color: '#FFE135',
    bgColor: '#000000',
    bgOpacity: 0,
    outlineColor: '#000000',
    outlineWidth: 6,
    animation: 'pop',
    bold: true,
    y: 0.28,
  },
  {
    id: 'lower_third',
    label: 'Identificação (Lower Third)',
    sample: 'Felipe · Criador de Conteúdo',
    fontSize: 38,
    color: '#FFFFFF',
    bgColor: '#0F172A',
    bgOpacity: 0.85,
    outlineColor: '#EC4899',
    outlineWidth: 0,
    animation: 'slide_up',
    bold: false,
    y: 0.35,
  },
  {
    id: 'minimal_quote',
    label: 'Frase Minimalista',
    sample: 'Uma nova perspectiva.',
    fontSize: 52,
    color: '#F1F5F9',
    bgColor: '#000000',
    bgOpacity: 0,
    outlineColor: '#000000',
    outlineWidth: 0,
    animation: 'typewriter',
    bold: false,
    y: 0,
  },
];

export const TEXT_FONTS = [
  'Plus Jakarta Sans',
  'DM Sans',
  'JetBrains Mono',
  'Georgia',
  'Impact',
  'Arial Black',
];
