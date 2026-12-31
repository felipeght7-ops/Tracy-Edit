import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Loader2,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

export interface TracyAction {
  type: string;
  audioId?: string;
  assetId?: string;
  text?: string;
  color?: string;
  positionY?: number;
  fontSize?: number;
  animation?: string;
  bgOpacity?: number;
  effectId?: string;
  intensity?: number;
  transitionId?: string;
  side?: 'in' | 'out';
  duration?: number;
  enabled?: boolean;
  mode?: 'chroma' | 'smart';
  keyColor?: string;
  replaceMode?: 'transparent' | 'color' | 'blur' | 'image';
  replaceColor?: string;
  aspectRatio?: '16:9' | '9:16' | '1:1' | '4:5';
  timeSeconds?: number;
  volume?: number;
  speed?: number;
  tabId?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'tracy';
  text: string;
  summary?: string;
}

interface TracyAssistantProps {
  context: {
    selectedClipName?: string | null;
    selectedClipKind?: string | null;
    aspectRatio: string;
    currentTime: number;
    totalDuration: number;
  };
  onExecuteActions: (actions: TracyAction[]) => Promise<string[]>;
}

const QUICK_PROMPTS = [
  'Cortar respirações',
  'Mixar áudio',
  'Vertical 9:16',
  'Remover fundo verde',
  'Legendas automáticas',
];

function stripAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Instant client-side fast path for direct Portuguese editing commands.
 * Eliminates the 2-5s AI round-trip for common actions while falling back
 * to Gemini on complex or compound natural-language requests.
 */
function parseSingleQuickCommand(raw: string): { reply: string; actions: TracyAction[] } | null {
  const original = raw.trim();
  const q = stripAccents(original);
  if (!q) return null;

  // 0a. Autonomous silence / breath cutting
  if (/(cort|tir|remov|apag|limp|elimin).*(respirac|paus|silenc|ar\s+morto|vacuo|espaco)/.test(q) || /jump\s*cut|cortar\s+silencio|cortar\s+respiracao/.test(q)) {
    return {
      reply: 'Analisando o áudio para cortar respirações e pausas agora!',
      actions: [{ type: 'cut_silences' }],
    };
  }

  // 0b. Autonomous multi-track audio mixing & voice polish
  if (/(mix|equilibr|nivel|melhor|trat|limp|master|ajust|equaliz).*(audio|som|voz|trilha|musica)/.test(q) || /abaix.*music.*voz|destac.*voz|mixar\s+audio|auto\s*mix/.test(q)) {
    return {
      reply: 'Pronto! Mixei o áudio destacando a voz e equilibrando a trilha.',
      actions: [{ type: 'auto_mix_audio' }],
    };
  }

  // 0c. Direct volume control
  const volPctMatch = q.match(/(?:volume|som|audio).*?(\d{1,3})\s*%/);
  if (volPctMatch) {
    const pct = Math.max(0, Math.min(200, Number(volPctMatch[1])));
    return {
      reply: `Pronto! Ajustei o volume para ${pct}%.`,
      actions: [{ type: 'set_volume', volume: pct / 100 }],
    };
  }
  if (/(mut|sem\s+som|silenci).*(clipe|audio|video)/.test(q) || /^mutar$/.test(q)) {
    return {
      reply: 'Pronto! Mutei o clipe selecionado.',
      actions: [{ type: 'set_volume', volume: 0 }],
    };
  }
  if (/(aument|sub).*(volume|som|audio)/.test(q)) {
    return {
      reply: 'Pronto! Aumentei o volume.',
      actions: [{ type: 'set_volume', volume: 1.35 }],
    };
  }
  if (/(abaix|diminu|reduz).*(volume|som|audio)/.test(q)) {
    return {
      reply: 'Pronto! Abaixei o volume.',
      actions: [{ type: 'set_volume', volume: 0.45 }],
    };
  }

  // 0d. Playback speed control
  const speedNumMatch = q.match(/(?:velocidade|speed|aceler|deix).*?(\d+(?:[.,]\d+)?)\s*x/);
  if (speedNumMatch) {
    const spd = Math.max(0.25, Math.min(4, Number(speedNumMatch[1].replace(',', '.'))));
    return {
      reply: `Pronto! Velocidade ajustada para ${spd}x.`,
      actions: [{ type: 'set_speed', speed: spd }],
    };
  }
  if (/camera\s+lenta|slow\s*motion|mais\s+devagar/.test(q)) {
    return {
      reply: 'Pronto! Ativei câmera lenta (0.5x).',
      actions: [{ type: 'set_speed', speed: 0.5 }],
    };
  }
  if (/aceler|mais\s+rapid/.test(q)) {
    return {
      reply: 'Pronto! Acelerei o clipe para 1.5x.',
      actions: [{ type: 'set_speed', speed: 1.5 }],
    };
  }

  // 1. Add text ("adicione texto X", "coloque texto X", "texto: X", "escreva X")
  const textMatch = original.match(
    /^(?:adicion(?:e|ar)|coloc(?:a|ar|que)|insir(?:a|ir)|cri(?:e|ar)|escrev(?:a|er)|bot(?:e|ar))?\s*(?:o\s+|um\s+)?(?:texto|titulo|frase)\s*[:\-]?\s+["“]?(.+?)["”]?$/i
  );
  if (textMatch && textMatch[1]?.trim()) {
    const label = textMatch[1].trim();
    return {
      reply: `Pronto! Adicionei o texto "${label}".`,
      actions: [{ type: 'add_text', text: label, animation: 'pop' }],
    };
  }

  // 2. Background removal / green screen
  if (/(desativ|deslig|tirar\s+efeito\s+de\s+fundo|voltar\s+fundo|restaurar\s+fundo)/.test(q) && /fundo|chroma/.test(q)) {
    return {
      reply: 'Pronto! Restaurei o fundo original do clipe.',
      actions: [{ type: 'set_bg_removal', enabled: false }],
    };
  }
  if (/(adicion|coloc|bot|pint|aplic|por|poe).*(fundo\s+verde|tela\s+verde|chroma)/.test(q)) {
    return {
      reply: 'Pronto! Coloquei o fundo verde no vídeo.',
      actions: [
        {
          type: 'set_bg_removal',
          enabled: true,
          mode: 'chroma',
          keyColor: '#00cc44',
          replaceMode: 'color',
          replaceColor: '#00cc44',
        },
      ],
    };
  }
  if (/(remov|tir|apag|recort|limp|transparent).*(fundo\s+verde|tela\s+verde|chroma)/.test(q) || /^remover fundo verde$/.test(q)) {
    return {
      reply: 'Pronto! Removi o fundo verde do vídeo.',
      actions: [
        {
          type: 'set_bg_removal',
          enabled: true,
          mode: 'chroma',
          keyColor: '#1ad14c',
          replaceMode: 'transparent',
        },
      ],
    };
  }
  if (/(remov|tir|apag|recort).*(fundo)/.test(q)) {
    return {
      reply: 'Pronto! Ativei a remoção de fundo inteligente.',
      actions: [
        {
          type: 'set_bg_removal',
          enabled: true,
          mode: 'smart',
          replaceMode: 'transparent',
        },
      ],
    };
  }

  // 3. Audio tracks & SFX
  const audioRules: Array<[RegExp, string, string]> = [
    [/lo[\s-]*fi|calma|relaxant|vlog/, 'aud-lofi-horizon', 'Horizonte Lo-Fi'],
    [/cinema|epica|epic|dramat|acao|trilha/, 'aud-cinema-pulse', 'Pulso Cinematográfico'],
    [/eletron|tech|animad|batida|rapida/, 'aud-tech-drive', 'Ritmo Eletrônico'],
    [/violao|acustic|quente|alegre|suave/, 'aud-warm-acoustic', 'Acorde Quente'],
    [/whoosh|vush/, 'aud-sfx-whoosh', 'Whoosh'],
    [/impacto|boom|grave|pancada/, 'aud-sfx-impact', 'Impacto'],
    [/\bpop\b|clique|click/, 'aud-sfx-pop', 'Pop'],
    [/riser|subida/, 'aud-sfx-riser', 'Riser'],
    [/chuva|rain/, 'aud-amb-rain', 'Chuva suave'],
    [/teclado|digit/, 'aud-amb-typing', 'Teclado'],
  ];
  if (/(music|audio|som|trilha|sfx|efeito\s+sonoro|lo[\s-]*fi|whoosh|impacto|riser|chuva|violao|eletron|teclado)/.test(q) && !/(efeito\s+cinema)/.test(q)) {
    for (const [re, audioId, label] of audioRules) {
      if (re.test(q)) {
        return {
          reply: `Pronto! Adicionei "${label}" na sua timeline.`,
          actions: [{ type: 'add_audio', audioId }],
        };
      }
    }
  }

  // 4. Visual GPU effects
  const effectRules: Array<[RegExp, string, string]> = [
    [/sem\s+efeito|remover\s+efeito|tirar\s+efeito/, 'none', 'Sem efeito'],
    [/teal|laranja|azulado/, 'teal_orange', 'Teal & Orange'],
    [/cinema|cinematograf/, 'cinematic', 'Cinema'],
    [/vintage|retro|antigo/, 'vintage', 'Vintage'],
    [/noir|preto\s+e\s+branco|p&b|pb/, 'noir', 'Preto e Branco'],
    [/dourad|warm|quente/, 'warm_gold', 'Dourado'],
    [/nordic|frio|gelado/, 'nordic_cold', 'Frio Nórdico'],
    [/vapor|neon/, 'vapor', 'Vapor Neon'],
    [/glitch|falha/, 'glitch', 'Glitch'],
    [/cromatic|aberrac/, 'chromatic', 'Cromático'],
    [/grao|film\s*grain/, 'film_grain', 'Grão de Filme'],
    [/blur|desfoqu|suave/, 'blur_soft', 'Desfoque'],
    [/pixel/, 'pixelate', 'Pixelado'],
    [/zoom\s*pulse|puls/, 'zoom_pulse', 'Zoom Pulse'],
  ];
  if (/(efeito|filtro|estilo|cor\s)/.test(q) || /^(cinema|vintage|noir|glitch|vapor|preto e branco)$/.test(q)) {
    for (const [re, effectId, label] of effectRules) {
      if (re.test(q)) {
        return {
          reply: effectId === 'none' ? 'Pronto! Removi o efeito do clipe.' : `Pronto! Apliquei o efeito ${label}.`,
          actions: [{ type: 'apply_effect', effectId }],
        };
      }
    }
  }

  // 5. Transitions
  const transRules: Array<[RegExp, string, string]> = [
    [/sem\s+transic|remover\s+transic|tirar\s+transic/, 'none', 'Sem transição'],
    [/dissolv|fusao/, 'dissolve', 'Dissolver'],
    [/fade\s*branc|branc/, 'fade_white', 'Fade Branco'],
    [/fade|escur|pret/, 'fade_black', 'Fade Preto'],
    [/wipe\s*direit/, 'wipe_right', 'Wipe Direita'],
    [/wipe\s*cim/, 'wipe_up', 'Wipe Cima'],
    [/wipe/, 'wipe_left', 'Wipe Esquerda'],
    [/slide|desliz/, 'slide_left', 'Slide'],
    [/iris|circul/, 'iris', 'Íris'],
    [/flash|clarao/, 'flash', 'Flash'],
    [/zoom/, 'zoom_in', 'Zoom'],
  ];
  if (/transic/.test(q)) {
    for (const [re, transitionId, label] of transRules) {
      if (re.test(q)) {
        const side = /saida|final|sair/.test(q) ? 'out' : 'in';
        return {
          reply: transitionId === 'none' ? 'Transição removida!' : `Pronto! Apliquei transição ${label}.`,
          actions: [{ type: 'apply_transition', transitionId, side }],
        };
      }
    }
  }

  // 6. Aspect ratio
  if (/(9\s*:\s*16|vertical|reels|tiktok|shorts|stories)/.test(q)) {
    return {
      reply: 'Pronto! Mudei o formato para vertical 9:16.',
      actions: [{ type: 'set_aspect_ratio', aspectRatio: '9:16' }],
    };
  }
  if (/(16\s*:\s*9|horizontal|youtube|widescreen)/.test(q)) {
    return {
      reply: 'Pronto! Mudei o formato para horizontal 16:9.',
      actions: [{ type: 'set_aspect_ratio', aspectRatio: '16:9' }],
    };
  }
  if (/(1\s*:\s*1|quadrad)/.test(q)) {
    return {
      reply: 'Pronto! Mudei o formato para quadrado 1:1.',
      actions: [{ type: 'set_aspect_ratio', aspectRatio: '1:1' }],
    };
  }
  if (/(4\s*:\s*5|feed|retrato)/.test(q)) {
    return {
      reply: 'Pronto! Mudei o formato para 4:5.',
      actions: [{ type: 'set_aspect_ratio', aspectRatio: '4:5' }],
    };
  }

  // 7. Transport & direct editor actions
  if (/^(divid|cort)(a|ir|e)?(\s+(aqui|clipe|video))?$/.test(q)) {
    return { reply: 'Pronto! Dividi o clipe na agulha.', actions: [{ type: 'split' }] };
  }
  if (/^(play|reproduz|tocar|toca|iniciar|continuar|solta)/.test(q)) {
    return { reply: 'Reproduzindo seu vídeo!', actions: [{ type: 'play' }] };
  }
  if (/^(paus|parar|para|stop)/.test(q)) {
    return { reply: 'Vídeo pausado.', actions: [{ type: 'pause' }] };
  }
  if (/^(desfaz|desfazer|voltar|undo)/.test(q)) {
    return { reply: 'Desfeito!', actions: [{ type: 'undo' }] };
  }
  if (/^(refaz|refazer|redo)/.test(q)) {
    return { reply: 'Refeito!', actions: [{ type: 'redo' }] };
  }
  if (/(exclu|apag|delet|remov).*(clipe|selecionad|esse|este)/.test(q)) {
    return { reply: 'Pronto! Removi o clipe selecionado.', actions: [{ type: 'delete_selected' }] };
  }
  if (/duplic/.test(q)) {
    return { reply: 'Pronto! Dupliquei o clipe.', actions: [{ type: 'duplicate_selected' }] };
  }
  if (/(export|baixar\s+video|salvar\s+video|renderiz|download)/.test(q)) {
    return { reply: 'Abrindo a janela de exportação!', actions: [{ type: 'open_export' }] };
  }
  if (/(gerar|criar|fazer).*(legenda)/.test(q) || /^legendas?\s+automaticas?$/.test(q)) {
    return { reply: 'Iniciando as legendas automáticas agora!', actions: [{ type: 'generate_captions' }] };
  }
  if (/(ir|voltar).*(inicio|comeco|zero)/.test(q)) {
    return { reply: 'Voltei ao início do vídeo.', actions: [{ type: 'seek', timeSeconds: 0 }] };
  }
  if (/abrir\s+/.test(q)) {
    if (/midia/.test(q)) return { reply: 'Abrindo Mídia.', actions: [{ type: 'open_tab', tabId: 'media' }] };
    if (/audio|music/.test(q)) return { reply: 'Abrindo Áudio.', actions: [{ type: 'open_tab', tabId: 'audio' }] };
    if (/texto/.test(q)) return { reply: 'Abrindo Texto.', actions: [{ type: 'open_tab', tabId: 'text' }] };
    if (/legenda/.test(q)) return { reply: 'Abrindo Legendas.', actions: [{ type: 'open_tab', tabId: 'captions' }] };
    if (/efeito/.test(q)) return { reply: 'Abrindo Efeitos.', actions: [{ type: 'open_tab', tabId: 'effects' }] };
    if (/transic/.test(q)) return { reply: 'Abrindo Transições.', actions: [{ type: 'open_tab', tabId: 'transitions' }] };
    if (/fundo/.test(q)) return { reply: 'Abrindo Fundo.', actions: [{ type: 'open_tab', tabId: 'background' }] };
  }

  return null;
}

function parseQuickCommand(raw: string): { reply: string; actions: TracyAction[] } | null {
  const original = raw.trim();
  if (!original) return null;

  // Try direct single-clause match first
  const single = parseSingleQuickCommand(original);
  if (single) return single;

  // Try instant compound parsing for 2-3 chained clauses ("música animada e mude para reels")
  const parts = original
    .split(/\s+(?:e\s+(?:tamb[eé]m\s+)?|depois\s+|,\s*)/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2 && parts.length <= 3) {
    const parsedParts = parts.map((p) => parseSingleQuickCommand(p));
    if (parsedParts.every((p): p is { reply: string; actions: TracyAction[] } => p !== null)) {
      const actions = parsedParts.flatMap((p) => p.actions);
      const reply = parsedParts
        .map((p) => p.reply.replace(/^Pronto!\s*/i, '').replace(/[.!]+$/, ''))
        .join(' e ');
      return {
        reply: `Pronto! ${reply}.`,
        actions,
      };
    }
  }

  return null;
}

interface SpeechRecResultItem {
  isFinal?: boolean;
  0: { transcript: string };
}

interface SpeechRecInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<SpeechRecResultItem> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecInstance;
    webkitSpeechRecognition?: new () => SpeechRecInstance;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function pickPortugueseFemaleVoice(): SpeechSynthesisVoice | undefined {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find(
      (v) =>
        v.lang.toLowerCase().startsWith('pt') &&
        /luciana|maria|fernanda|francisca|camila|vitoria|vitória|thalita|heloisa|leticia|female|google português/i.test(
          v.name
        )
    ) || voices.find((v) => v.lang.toLowerCase().startsWith('pt'))
  );
}

function speakWithBrowserFallback(text: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        resolve();
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'pt-BR';
      utter.rate = 1.12;
      utter.pitch = 1.08;
      const ptFemale = pickPortugueseFemaleVoice();
      if (ptFemale) utter.voice = ptFemale;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      utter.onend = finish;
      utter.onerror = finish;
      window.speechSynthesis.speak(utter);
      setTimeout(finish, Math.max(4000, text.length * 100));
    } catch {
      resolve();
    }
  });
}

export function TracyAssistant({ context, onExecuteActions }: TracyAssistantProps) {
  const [open, setOpen] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [input, setInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'tracy',
      text: 'Oi! Sou a Tracy. Peça para cortar respirações, mixar áudio, mudar para 9:16, remover fundo verde ou gerar legendas!',
    },
  ]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recRef = useRef<SpeechRecInstance | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const lastTranscriptRef = useRef('');
  const committedRef = useRef(false);
  const speakSeqRef = useRef(0);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  busyRef.current = isThinking;

  // Pre-load browser speechSynthesis voices for instant fallback
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.getVoices();
    const onVoices = () => window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', onVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', onVoices);
    };
  }, []);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, open]);

  useEffect(() => {
    return () => {
      speakSeqRef.current += 1;
      ttsAbortRef.current?.abort();
      audioRef.current?.pause();
      recRef.current?.abort?.();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const unlockAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.preload = 'auto';
    }
  }, []);

  const stopVoice = useCallback(() => {
    speakSeqRef.current += 1;
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speakFemale = useCallback(
    async (text: string) => {
      if (!voiceEnabled || !text.trim()) return;
      stopVoice();
      const seq = ++speakSeqRef.current;
      setIsSpeaking(true);
      // Speak immediately using native Portuguese female voice for instant zero-lag response
      await speakWithBrowserFallback(text);
      if (seq === speakSeqRef.current) setIsSpeaking(false);
    },
    [voiceEnabled, stopVoice]
  );

  const appendTracyMessage = useCallback((text: string, summary?: string) => {
    setMessages((prev) => [
      ...prev.slice(-30),
      {
        id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        role: 'tracy',
        text,
        summary,
      },
    ]);
  }, []);

  const sendCommand = useCallback(
    async (rawText: string) => {
      const cmd = rawText.trim();
      if (!cmd || busyRef.current) return;

      unlockAudio();
      setInput('');
      setMessages((prev) => [
        ...prev.slice(-30),
        { id: `u-${Date.now()}`, role: 'user', text: cmd },
      ]);
      setIsThinking(true);

      try {
        // 1. Instant local fast-path (0ms network latency)
        const quick = parseQuickCommand(cmd);
        if (quick) {
          const executed = await onExecuteActions(quick.actions);
          const hasDynamicResult = quick.actions.some(
            (a) => a.type === 'cut_silences' || a.type === 'auto_mix_audio'
          );
          const reply =
            executed.length === 0
              ? 'Adicione um vídeo ou áudio na timeline primeiro para eu editar.'
              : hasDynamicResult
                ? executed.join(' · ')
                : quick.reply;
          appendTracyMessage(
            reply,
            executed.length > 0 ? executed.join(' · ') : undefined
          );
          setIsThinking(false);
          void speakFemale(reply);
          return;
        }

        // 2. Smart server AI fallback for complex/natural commands
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        const resp = await fetch('/api/assistant/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: cmd, context }),
          signal: controller.signal,
        });
        clearTimeout(timer);

        const data = (await resp.json()) as {
          reply?: string;
          actions?: TracyAction[];
          error?: string;
        };

        if (!resp.ok) {
          throw new Error(data.error || 'Erro ao processar seu comando.');
        }

        const actions = Array.isArray(data.actions) ? data.actions : [];
        const executed = await onExecuteActions(actions);
        const reply =
          data.reply?.trim() ||
          (executed.length > 0
            ? `Pronto! ${executed.join(', ')}.`
            : 'Entendido! Como posso ajudar mais na edição?');

        appendTracyMessage(
          reply,
          executed.length > 0 ? executed.join(' · ') : undefined
        );
        void speakFemale(reply);
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        const msg = isAbort
          ? 'A resposta demorou demais. Tente um comando curto como "música lo-fi" ou "efeito cinema".'
          : err instanceof Error
            ? err.message
            : 'Não consegui executar agora. Tente novamente.';
        appendTracyMessage(msg);
      } finally {
        setIsThinking(false);
      }
    },
    [context, onExecuteActions, speakFemale, appendTracyMessage, unlockAudio]
  );

  const sendCommandRef = useRef(sendCommand);
  sendCommandRef.current = sendCommand;

  const toggleListen = useCallback(() => {
    unlockAudio();
    if (isListening) {
      recRef.current?.stop();
      setIsListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      appendTracyMessage(
        'Seu navegador não suporta microfone direto. Digite seu comando abaixo que eu faço rapidinho!'
      );
      return;
    }

    stopVoice();
    lastTranscriptRef.current = '';
    committedRef.current = false;

    const rec = new Ctor();
    rec.lang = 'pt-BR';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.continuous = false;

    rec.onresult = (ev) => {
      let full = '';
      let hasFinal = false;
      for (let i = 0; i < ev.results.length; i++) {
        const res = ev.results[i];
        full += res[0]?.transcript || '';
        if (res.isFinal) hasFinal = true;
      }
      const clean = full.trim();
      if (!clean) return;
      lastTranscriptRef.current = clean;
      setInput(clean);

      if (hasFinal && !committedRef.current) {
        committedRef.current = true;
        setIsListening(false);
        void sendCommandRef.current(clean);
      }
    };

    rec.onerror = (ev) => {
      setIsListening(false);
      const code = ev?.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        appendTracyMessage(
          'Permissão do microfone negada. Libere o microfone no navegador ou digite o comando.'
        );
      } else if (code === 'audio-capture') {
        appendTracyMessage('Nenhum microfone foi encontrado neste aparelho.');
      } else if (code === 'no-speech') {
        appendTracyMessage('Não ouvi nenhum comando. Toque no microfone e fale perto dele.');
      } else if (code === 'network') {
        appendTracyMessage('Falha de rede no reconhecimento de voz. Tente digitar o comando.');
      }
    };

    rec.onend = () => {
      setIsListening(false);
      const pending = lastTranscriptRef.current.trim();
      if (pending && !committedRef.current) {
        committedRef.current = true;
        void sendCommandRef.current(pending);
      }
    };

    recRef.current = rec;
    try {
      rec.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      appendTracyMessage('Não foi possível abrir o microfone agora. Tente novamente.');
    }
  }, [isListening, stopVoice, appendTracyMessage, unlockAudio]);

  return (
    <div className="fixed bottom-[66px] right-3 lg:bottom-4 lg:right-4 z-40 flex flex-col items-end gap-2 pointer-events-none">
      {/* Expanded floating assistant window */}
      {open && (
        <div className="pointer-events-auto w-[calc(100vw-1.5rem)] sm:w-[336px] max-w-[360px] h-[54vh] max-h-[420px] min-h-[300px] rounded-2xl bg-[#15181F]/97 backdrop-blur-md border border-[#F5B942]/45 shadow-[0_24px_64px_rgba(0,0,0,0.72)] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="h-12 px-3 border-b border-[#252A36] flex items-center justify-between gap-2 shrink-0 bg-[#101218]">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/assets/aistudio/image_117abb79.png"
                alt="Assistente Tracy"
                className="w-8 h-8 rounded-full object-cover border border-[#F5B942]/70 bg-black shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[12.5px] font-semibold text-white leading-tight truncate">
                  Assistente <span className="text-[#F5B942]">Tracy</span>
                </p>
                <p className="text-[10.5px] text-[#8B95A8] leading-tight truncate">
                  {isListening
                    ? 'Ouvindo você...'
                    : isThinking
                      ? 'Aplicando no vídeo...'
                      : isSpeaking
                        ? 'Falando...'
                        : 'Rápida · Voz e comandos'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => {
                  if (voiceEnabled) stopVoice();
                  setVoiceEnabled((v) => !v);
                }}
                title={voiceEnabled ? 'Desativar voz da Tracy' : 'Ativar voz da Tracy'}
                className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                  voiceEnabled
                    ? 'text-[#F5B942] hover:bg-[#232836]'
                    : 'text-[#64748B] hover:text-white hover:bg-[#232836]'
                }`}
              >
                {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                onClick={() => {
                  stopVoice();
                  setOpen(false);
                }}
                title="Minimizar assistente"
                className="p-1.5 rounded-full text-[#8B95A8] hover:text-white hover:bg-[#232836] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div ref={listRef} className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-3 py-2 text-[12px] leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[#DB2777] text-white font-medium'
                      : 'bg-[#1D222D] text-[#E2E8F0] border border-[#2B3242]'
                  }`}
                >
                  <p>{m.text}</p>
                  {m.summary && (
                    <p className="mt-1 pt-1 border-t border-[#313A4D] text-[10.5px] text-[#EC4899]">
                      {m.summary}
                    </p>
                  )}
                </div>
                {m.role === 'tracy' && (
                  <button
                    onClick={() => {
                      unlockAudio();
                      void speakFemale(m.text);
                    }}
                    className="mt-0.5 px-1 text-[10px] text-[#64748B] hover:text-[#F5B942] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Volume2 className="w-2.5 h-2.5" />
                    Ouvir
                  </button>
                )}
              </div>
            ))}

            {isThinking && (
              <div className="flex items-center gap-2 text-[11.5px] text-[#94A3B8] px-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F5B942]" />
                Tracy está editando...
              </div>
            )}
          </div>

          {/* Quick command chips */}
          <div className="px-3 pb-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                onClick={() => void sendCommand(q)}
                disabled={isThinking}
                className="px-2.5 py-1 rounded-full bg-[#1B1F28] hover:bg-[#272D3C] border border-[#2C3344] text-[10.5px] text-[#CBD5E1] hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors disabled:opacity-40"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Voice + Text Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendCommand(input);
            }}
            className="p-2.5 border-t border-[#252A36] bg-[#101218] flex items-center gap-2 shrink-0"
          >
            <button
              type="button"
              onClick={toggleListen}
              title={isListening ? 'Parar de ouvir' : 'Falar comando pelo microfone'}
              className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center transition-colors cursor-pointer ${
                isListening
                  ? 'bg-[#FF4D8D] text-white'
                  : 'bg-[#F5B942] hover:bg-[#FFD166] text-[#111317]'
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={isListening ? 'Ouvindo seu comando...' : 'Fale ou digite um comando...'}
              className="flex-1 min-w-0 bg-[#15181F] border border-[#252A36] focus:border-[#F5B942] rounded-full px-3 py-2 text-[12px] text-white outline-none placeholder:text-[#64748B]"
            />

            <button
              type="submit"
              disabled={!input.trim() || isThinking}
              title="Enviar comando"
              className="w-9 h-9 rounded-full bg-[#DB2777] hover:bg-[#EC4899] disabled:opacity-35 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Circular Side Logo Launcher */}
      <button
        onClick={() => {
          unlockAudio();
          setOpen((v) => !v);
        }}
        aria-label="Assistente Tracy — Comandos por voz"
        title="Assistente Tracy — Comandos por voz"
        className="pointer-events-auto group relative flex items-center gap-2 cursor-pointer focus:outline-none"
      >
        {!open && (
          <span className="hidden lg:inline px-2.5 py-1 rounded-full bg-[#15181F]/95 border border-[#F5B942]/40 text-[11px] font-medium text-[#F1F5F9] opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap shadow-lg">
            Assistente Tracy
          </span>
        )}
        <div className="relative flex items-center justify-center w-12 h-12 sm:w-14 sm:h-14 rounded-full">
          {(isListening || isSpeaking || isThinking) && (
            <div
              aria-hidden="true"
              className="absolute -inset-1 rounded-full animate-ping opacity-40"
              style={{
                background: isListening ? '#FF4D8D' : '#F5B942',
              }}
            />
          )}
          <img
            src="/assets/aistudio/image_117abb79.png"
            alt="Assistente Tracy"
            className="relative w-full h-full rounded-full object-cover bg-black border-2 border-[#F5B942]/75 shadow-[0_8px_24px_rgba(0,0,0,0.65),0_0_18px_rgba(245,185,66,0.28)] transition-transform duration-200 group-hover:scale-105"
          />
        </div>
      </button>
    </div>
  );
}
