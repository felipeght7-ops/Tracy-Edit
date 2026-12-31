import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';

interface SplashScreenProps {
  onFinish: () => void;
}

// Synthesize a sleek, warm cinematic startup sound via Web Audio API (no external audio files)
export function playTracyStartupSound(): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        resolve(false);
        return;
      }
      const ctx = new AudioCtx();
      const attemptPlay = () => {
        if (ctx.state !== 'running') {
          resolve(false);
          return;
        }
        const now = ctx.currentTime + 0.02;
        const master = ctx.createGain();
        master.gain.setValueAtTime(0.0001, now);
        master.gain.linearRampToValueAtTime(0.42, now + 0.06);
        master.gain.exponentialRampToValueAtTime(0.0001, now + 1.85);
        master.connect(ctx.destination);

        // Soft low-end cinematic boom
        const sub = ctx.createOscillator();
        const subGain = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(118, now);
        sub.frequency.exponentialRampToValueAtTime(52, now + 0.65);
        subGain.gain.setValueAtTime(0.45, now);
        subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
        sub.connect(subGain);
        subGain.connect(master);
        sub.start(now);
        sub.stop(now + 0.9);

        // Golden luminous studio chord (Dmaj9 shimmer)
        const notes = [293.66, 369.99, 440.0, 554.37, 659.25];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const g = ctx.createGain();

          const t = now + idx * 0.055;
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, t);
          osc2.type = 'sine';
          osc2.frequency.setValueAtTime(freq * 2, t);

          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(1100, t);
          filter.frequency.exponentialRampToValueAtTime(4200, t + 0.3);
          filter.frequency.exponentialRampToValueAtTime(1200, t + 1.5);

          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.16, t + 0.05);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 1.45);

          osc.connect(filter);
          osc2.connect(filter);
          filter.connect(g);
          g.connect(master);

          osc.start(t);
          osc2.start(t);
          osc.stop(t + 1.5);
          osc2.stop(t + 1.5);
        });

        setTimeout(() => {
          void ctx.close().catch(() => {});
        }, 2100);
        resolve(true);
      };

      if (ctx.state === 'suspended') {
        ctx
          .resume()
          .then(attemptPlay)
          .catch(() => resolve(false));
      } else {
        attemptPlay();
      }
    } catch {
      resolve(false);
    }
  });
}

const LOADING_STAGES = [
  { threshold: 0, label: 'Inicializando estúdio...' },
  { threshold: 30, label: 'Carregando motor gráfico WebGL2...' },
  { threshold: 62, label: 'Preparando efeitos, transições e áudio...' },
  { threshold: 88, label: 'Quase pronto...' },
];

export function SplashScreen({ onFinish }: SplashScreenProps) {
  const [progress, setProgress] = useState(0);
  const [fading, setFading] = useState(false);
  const [soundPlayed, setSoundPlayed] = useState(false);
  const [needsSoundClick, setNeedsSoundClick] = useState(false);
  const finishedRef = useRef(false);
  const soundTriedRef = useRef(false);

  const dismiss = useCallback(
    (triggerSound = false) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      if (triggerSound && !soundPlayed) {
        void playTracyStartupSound();
      }
      setFading(true);
      setTimeout(onFinish, 480);
    },
    [onFinish, soundPlayed]
  );

  // Attempt automatic startup chime on mount
  useEffect(() => {
    if (soundTriedRef.current) return;
    soundTriedRef.current = true;
    void playTracyStartupSound().then((played) => {
      if (played) {
        setSoundPlayed(true);
      } else {
        setNeedsSoundClick(true);
      }
    });
  }, []);

  // Animate realistic smooth loading progress
  useEffect(() => {
    const start = performance.now();
    const totalMs = 2350;
    let raf = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / totalMs);
      // Smooth ease-out curve
      const eased = 1 - Math.pow(1 - t, 2.3);
      const pct = Math.min(100, Math.round(eased * 100));
      setProgress(pct);

      if (t < 1) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Auto-enter shortly after reaching 100% if browser allowed sound (or after gentle pause)
  useEffect(() => {
    if (progress < 100) return;
    const waitMs = needsSoundClick ? 1400 : 420;
    const timer = setTimeout(() => dismiss(false), waitMs);
    return () => clearTimeout(timer);
  }, [progress, needsSoundClick, dismiss]);

  const stageLabel =
    [...LOADING_STAGES].reverse().find((s) => progress >= s.threshold)?.label ??
    LOADING_STAGES[0].label;

  return (
    <div
      onClick={() => {
        if (!soundPlayed) {
          void playTracyStartupSound().then((ok) => {
            if (ok) {
              setSoundPlayed(true);
              setNeedsSoundClick(false);
            }
          });
        }
        if (progress >= 95) dismiss(false);
      }}
      className={`fixed inset-0 z-[100] bg-[#060709] flex flex-col items-center justify-center p-6 select-none transition-opacity duration-500 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle warm radial cinema halo behind logo */}
      <div
        aria-hidden="true"
        className="w-[340px] h-[340px] sm:w-[420px] sm:h-[420px] rounded-full absolute pointer-events-none opacity-30 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(245,185,66,0.42) 0%, rgba(236,72,153,0.28) 48%, transparent 72%)',
        }}
      />

      <div className="relative flex flex-col items-center gap-6 max-w-sm w-full">
        {/* Circular Tracy Edit logo */}
        <img
          src="/assets/aistudio/image_117abb79.png"
          alt="Tracy Edit — Edição de Vídeos"
          className="relative w-52 h-52 sm:w-64 sm:h-64 rounded-full object-cover border-2 border-[#F5B942]/45 shadow-[0_18px_64px_rgba(245,185,66,0.28)] bg-black pointer-events-none"
          style={{
            transform: `scale(${0.92 + Math.min(1, progress / 55) * 0.08})`,
            transition: 'transform 600ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        />

        {/* Loading bar */}
        <div className="w-full max-w-[260px] space-y-2.5">
          <div className="w-full h-1.5 rounded-full bg-[#191D26] overflow-hidden border border-[#252A36]">
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${progress}%`,
                background: 'linear-gradient(90deg, #F5B942 0%, #FFE08A 55%, #EC4899 100%)',
              }}
            />
          </div>

          <div className="flex items-center justify-between text-[11.5px]">
            <span className="text-[#94A3B8] truncate pr-2">{stageLabel}</span>
            <span className="font-mono tabular-nums text-[#F5B942] font-medium">
              {progress}%
            </span>
          </div>
        </div>

        {/* If browser blocked autoplay audio, offer an immediate clean button to enter with sound */}
        <div className="h-9 flex items-center justify-center">
          {needsSoundClick ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                dismiss(true);
              }}
              className="flex items-center gap-2 px-4 py-1.5 rounded-md bg-[#F5B942] hover:bg-[#FFD166] text-[#111317] font-semibold text-[12px] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Entrar com som
            </button>
          ) : (
            <button
              onClick={(e) => {
                e.stopPropagation();
                dismiss(false);
              }}
              className="text-[11.5px] text-[#64748B] hover:text-[#CBD5E1] transition-colors cursor-pointer"
            >
              Pular entrada
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
