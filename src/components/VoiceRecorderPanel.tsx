import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { computeWaveformFromUrl } from '../lib/audioSynth';
import type { MediaAsset } from '../types/editor';

interface VoiceRecorderPanelProps {
  onRecorded: (asset: MediaAsset) => void;
}

export function VoiceRecorderPanel({ onRecorded }: VoiceRecorderPanelProps) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number>(0);
  const rafRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const startTimeRef = useRef<number>(0);

  const cleanup = () => {
    window.clearInterval(timerRef.current);
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setLevel(0);
  };

  useEffect(() => cleanup, []);

  const handleStart = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microfone não suportado neste navegador.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = rec;

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      rec.onstop = () => {
        const finalDur = Math.max(0.5, (Date.now() - startTimeRef.current) / 1000);
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        cleanup();
        if (blob.size < 200) return;
        const url = URL.createObjectURL(blob);
        const file = new File([blob], `narracao-${Date.now()}.webm`, { type: blob.type });
        void (async () => {
          let waveform: number[] = [];
          let dur = finalDur;
          try {
            const wf = await computeWaveformFromUrl(url);
            waveform = wf.waveform;
            if (Number.isFinite(wf.duration) && wf.duration > 0.3) dur = wf.duration;
          } catch {
            waveform = Array.from({ length: 48 }, () => 0.35 + Math.random() * 0.45);
          }
          onRecorded({
            id: `voice-${Date.now().toString(36)}`,
            name: `Narração ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
            kind: 'audio',
            src: url,
            duration: dur,
            waveform,
            file,
          });
        })();
      };

      // Live volume meter
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const pump = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        setLevel(Math.min(1, sum / (data.length * 100)));
        rafRef.current = requestAnimationFrame(pump);
      };
      rafRef.current = requestAnimationFrame(pump);

      startTimeRef.current = Date.now();
      setElapsed(0);
      timerRef.current = window.setInterval(() => {
        setElapsed((Date.now() - startTimeRef.current) / 1000);
      }, 100);

      rec.start(150);
      setRecording(true);
    } catch {
      setError('Permita o acesso ao microfone para gravar narração.');
      cleanup();
    }
  };

  const handleStop = () => {
    setRecording(false);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  return (
    <div className="rounded-lg border border-[#252A36] bg-[#101218] p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-white">Gravar Narração</p>
          <p className="text-[10.5px] text-[#8B95A8] truncate">
            {recording ? `Gravando... ${elapsed.toFixed(1)}s` : 'Sua voz entra direto na timeline'}
          </p>
        </div>
        <button
          type="button"
          onClick={recording ? handleStop : () => void handleStart()}
          className={`px-3 py-1.5 rounded-lg text-[11.5px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
            recording
              ? 'bg-[#DC2626] hover:bg-[#EF4444] text-white'
              : 'bg-[#DB2777] hover:bg-[#EC4899] text-white'
          }`}
        >
          {recording ? (
            <>
              <Square className="w-3 h-3 fill-current" />
              Parar
            </>
          ) : (
            <>
              <Mic className="w-3.5 h-3.5" />
              Gravar
            </>
          )}
        </button>
      </div>

      {recording && (
        <div className="h-1.5 w-full rounded-full bg-[#1C212E] overflow-hidden">
          <div
            className="h-full bg-[#EC4899] transition-all duration-75"
            style={{ width: `${Math.max(8, Math.round(level * 100))}%` }}
          />
        </div>
      )}

      {error && <p className="text-[10.5px] text-[#FCA5A5]">{error}</p>}
    </div>
  );
}
