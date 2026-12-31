import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AudioLines,
  FlipHorizontal,
  FlipVertical,
  Merge,
  PictureInPicture2,
  Rewind,
  RotateCcw,
  RotateCw,
  Snowflake,
  Trash2,
} from 'lucide-react';
import { EFFECTS_CATALOG, TEXT_FONTS, TRANSITIONS_CATALOG } from '../lib/effectsCatalog';
import type { ClipMaskId, TextAnimationId, TimelineClip } from '../types/editor';

interface InspectorPanelProps {
  clip: TimelineClip | null;
  onUpdateClip: (clipId: string, updater: (c: TimelineClip) => TimelineClip) => void;
  onDeleteClip: (clipId: string) => void;
  onOpenBackgroundTab: () => void;
  onFreezeFrame?: (clipId: string) => void;
  onDetachAudio?: (clipId: string) => void;
  onMergeWithNext?: (clipId: string) => void;
  onMakePip?: (clipId: string) => void;
  mobileSheetMode?: boolean;
}

function SliderRow({
  label,
  value,
  min,
  max,
  step = 0.01,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display: string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[#CBD5E1]">{label}</span>
        <span className="font-mono tabular-nums text-[#94A3B8]">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider"
      />
    </div>
  );
}

export function InspectorPanel({
  clip,
  onUpdateClip,
  onDeleteClip,
  onOpenBackgroundTab,
  onFreezeFrame,
  onDetachAudio,
  onMergeWithNext,
  onMakePip,
  mobileSheetMode = false,
}: InspectorPanelProps) {
  const asideCls = mobileSheetMode
    ? 'w-full h-full bg-[#15181F] flex flex-col overflow-hidden'
    : 'w-[268px] xl:w-[290px] shrink-0 bg-[#15181F] border-l border-[#252A36] flex flex-col h-full overflow-hidden';

  if (!clip) {
    return (
      <aside className={asideCls}>
        <div className="h-11 px-4 border-b border-[#252A36] flex items-center">
          <h2 className="text-[13px] font-semibold text-white">Propriedades</h2>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <p className="text-[12.5px] font-medium text-[#CBD5E1]">
            Nenhum clipe selecionado
          </p>
          <p className="text-[11.5px] text-[#64748B] mt-1.5 leading-relaxed">
            Clique em um clipe na timeline para ajustar cor, velocidade, recorte, transições, áudio ou legenda.
          </p>
        </div>
      </aside>
    );
  }

  const update = (fn: (c: TimelineClip) => TimelineClip) => onUpdateClip(clip.id, fn);

  return (
    <aside className={asideCls}>
      <div className="h-11 px-4 border-b border-[#252A36] flex items-center justify-between shrink-0 gap-2">
        <div className="min-w-0">
          <h2 className="text-[12.5px] font-semibold text-white truncate">{clip.name}</h2>
        </div>
        <button
          onClick={() => onDeleteClip(clip.id)}
          title="Excluir clipe (Del)"
          className="p-1.5 rounded text-[#8B95A8] hover:text-[#F87171] hover:bg-[#232836] transition-colors cursor-pointer shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[#252A36]">
        {/* ================= TEXT / CAPTION CONTROLS ================= */}
        {clip.kind === 'text' && clip.textStyle && (
          <>
            <div className="p-3.5 space-y-2.5">
              <label className="text-[11.5px] font-semibold text-[#E2E8F0]">Conteúdo</label>
              <textarea
                rows={3}
                value={clip.textStyle.text}
                onChange={(e) =>
                  update((c) => ({
                    ...c,
                    textStyle: c.textStyle ? { ...c.textStyle, text: e.target.value } : c.textStyle,
                  }))
                }
                className="w-full bg-[#0E1014] border border-[#252A36] focus:border-[#EC4899] rounded-md px-2.5 py-2 text-[12px] text-white outline-none resize-none"
              />

              <div className="space-y-1">
                <label className="text-[11px] text-[#94A3B8]">Fonte</label>
                <select
                  value={clip.textStyle.fontFamily}
                  onChange={(e) =>
                    update((c) => ({
                      ...c,
                      textStyle: c.textStyle ? { ...c.textStyle, fontFamily: e.target.value } : c.textStyle,
                    }))
                  }
                  className="w-full bg-[#0E1014] border border-[#252A36] rounded px-2.5 py-1.5 text-[12px] text-white outline-none"
                >
                  {TEXT_FONTS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <SliderRow
                label="Tamanho"
                value={clip.textStyle.fontSize}
                min={20}
                max={140}
                step={1}
                display={`${clip.textStyle.fontSize}px`}
                onChange={(v) =>
                  update((c) => ({
                    ...c,
                    textStyle: c.textStyle ? { ...c.textStyle, fontSize: v } : c.textStyle,
                  }))
                }
              />

              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1 bg-[#0E1014] p-0.5 rounded">
                  {(
                    [
                      ['left', AlignLeft],
                      ['center', AlignCenter],
                      ['right', AlignRight],
                    ] as const
                  ).map(([al, Icon]) => (
                    <button
                      key={al}
                      onClick={() =>
                        update((c) => ({
                          ...c,
                          textStyle: c.textStyle ? { ...c.textStyle, align: al } : c.textStyle,
                        }))
                      }
                      className={`p-1.5 rounded cursor-pointer ${
                        clip.textStyle?.align === al
                          ? 'bg-[#232836] text-[#EC4899]'
                          : 'text-[#8B95A8] hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>

                <button
                  onClick={() =>
                    update((c) => ({
                      ...c,
                      textStyle: c.textStyle ? { ...c.textStyle, bold: !c.textStyle.bold } : c.textStyle,
                    }))
                  }
                  className={`px-2.5 py-1 rounded text-[11px] font-bold border cursor-pointer ${
                    clip.textStyle.bold
                      ? 'border-[#EC4899] text-[#F472B6] bg-[#EC4899]/12'
                      : 'border-[#252A36] text-[#94A3B8]'
                  }`}
                >
                  Negrito
                </button>
                <button
                  onClick={() =>
                    update((c) => ({
                      ...c,
                      textStyle: c.textStyle ? { ...c.textStyle, shadow: !c.textStyle.shadow } : c.textStyle,
                    }))
                  }
                  className={`px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                    clip.textStyle.shadow
                      ? 'border-[#EC4899] text-[#F472B6] bg-[#EC4899]/12'
                      : 'border-[#252A36] text-[#94A3B8]'
                  }`}
                >
                  Sombra
                </button>
              </div>
            </div>

            <div className="p-3.5 space-y-2.5">
              <p className="text-[11.5px] font-semibold text-[#E2E8F0]">Estilo e cores</p>
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-[10.5px] text-[#94A3B8] block">Texto</span>
                  <input
                    type="color"
                    value={clip.textStyle.color}
                    onChange={(e) =>
                      update((c) => ({
                        ...c,
                        textStyle: c.textStyle ? { ...c.textStyle, color: e.target.value } : c.textStyle,
                      }))
                    }
                    className="w-full h-7 rounded bg-transparent border border-[#252A36] cursor-pointer"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10.5px] text-[#94A3B8] block">Fundo</span>
                  <input
                    type="color"
                    value={clip.textStyle.bgColor}
                    onChange={(e) =>
                      update((c) => ({
                        ...c,
                        textStyle: c.textStyle ? { ...c.textStyle, bgColor: e.target.value } : c.textStyle,
                      }))
                    }
                    className="w-full h-7 rounded bg-transparent border border-[#252A36] cursor-pointer"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10.5px] text-[#94A3B8] block">Borda</span>
                  <input
                    type="color"
                    value={clip.textStyle.outlineColor}
                    onChange={(e) =>
                      update((c) => ({
                        ...c,
                        textStyle: c.textStyle ? { ...c.textStyle, outlineColor: e.target.value } : c.textStyle,
                      }))
                    }
                    className="w-full h-7 rounded bg-transparent border border-[#252A36] cursor-pointer"
                  />
                </label>
              </div>

              <SliderRow
                label="Opacidade do fundo"
                value={clip.textStyle.bgOpacity}
                min={0}
                max={1}
                step={0.02}
                display={`${Math.round(clip.textStyle.bgOpacity * 100)}%`}
                onChange={(v) =>
                  update((c) => ({
                    ...c,
                    textStyle: c.textStyle ? { ...c.textStyle, bgOpacity: v } : c.textStyle,
                  }))
                }
              />
              <SliderRow
                label="Contorno"
                value={clip.textStyle.outlineWidth}
                min={0}
                max={12}
                step={0.5}
                display={`${clip.textStyle.outlineWidth}px`}
                onChange={(v) =>
                  update((c) => ({
                    ...c,
                    textStyle: c.textStyle ? { ...c.textStyle, outlineWidth: v } : c.textStyle,
                  }))
                }
              />

              <div className="space-y-1">
                <label className="text-[11px] text-[#94A3B8]">Animação de entrada</label>
                <select
                  value={clip.textStyle.animation}
                  onChange={(e) =>
                    update((c) => ({
                      ...c,
                      textStyle: c.textStyle
                        ? { ...c.textStyle, animation: e.target.value as TextAnimationId }
                        : c.textStyle,
                    }))
                  }
                  className="w-full bg-[#0E1014] border border-[#252A36] rounded px-2.5 py-1.5 text-[12px] text-white outline-none"
                >
                  <option value="none">Nenhuma</option>
                  <option value="fade">Fade Suave</option>
                  <option value="pop">Pop Elástico</option>
                  <option value="slide_up">Subir</option>
                  <option value="typewriter">Máquina de Escrever</option>
                </select>
              </div>
            </div>
          </>
        )}

        {/* ================= TRANSFORM (VIDEO/IMAGE/TEXT) ================= */}
        {clip.kind !== 'audio' && (
          <div className="p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] font-semibold text-[#E2E8F0]">Transformar</p>
              <button
                onClick={() =>
                  update((c) => ({
                    ...c,
                    transform: { x: 0, y: 0, scale: 1, rotation: 0, flipX: false, opacity: 1 },
                  }))
                }
                title="Resetar posição"
                className="text-[#64748B] hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>

            <SliderRow
              label="Escala"
              value={clip.transform.scale}
              min={0.2}
              max={3}
              step={0.02}
              display={`${Math.round(clip.transform.scale * 100)}%`}
              onChange={(v) => update((c) => ({ ...c, transform: { ...c.transform, scale: v } }))}
            />
            <SliderRow
              label="Posição X"
              value={clip.transform.x}
              min={-1}
              max={1}
              step={0.01}
              display={`${Math.round(clip.transform.x * 100)}`}
              onChange={(v) => update((c) => ({ ...c, transform: { ...c.transform, x: v } }))}
            />
            <SliderRow
              label="Posição Y"
              value={clip.transform.y}
              min={-1}
              max={1}
              step={0.01}
              display={`${Math.round(clip.transform.y * 100)}`}
              onChange={(v) => update((c) => ({ ...c, transform: { ...c.transform, y: v } }))}
            />
            <SliderRow
              label="Rotação"
              value={clip.transform.rotation}
              min={-180}
              max={180}
              step={1}
              display={`${clip.transform.rotation}°`}
              onChange={(v) => update((c) => ({ ...c, transform: { ...c.transform, rotation: v } }))}
            />
            <SliderRow
              label="Opacidade"
              value={clip.transform.opacity}
              min={0}
              max={1}
              step={0.01}
              display={`${Math.round(clip.transform.opacity * 100)}%`}
              onChange={(v) => update((c) => ({ ...c, transform: { ...c.transform, opacity: v } }))}
            />

            {clip.kind !== 'text' && (
              <div className="space-y-2.5 pt-1">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() =>
                      update((c) => ({
                        ...c,
                        transform: { ...c.transform, flipX: !c.transform.flipX },
                      }))
                    }
                    className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-medium border cursor-pointer ${
                      clip.transform.flipX
                        ? 'border-[#EC4899] text-[#F472B6] bg-[#EC4899]/12'
                        : 'border-[#252A36] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    <FlipHorizontal className="w-3.5 h-3.5" />
                    Espelhar H
                  </button>

                  <button
                    onClick={() =>
                      update((c) => ({
                        ...c,
                        transform: { ...c.transform, flipY: !c.transform.flipY },
                      }))
                    }
                    className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-medium border cursor-pointer ${
                      clip.transform.flipY
                        ? 'border-[#EC4899] text-[#F472B6] bg-[#EC4899]/12'
                        : 'border-[#252A36] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    <FlipVertical className="w-3.5 h-3.5" />
                    Espelhar V
                  </button>

                  <button
                    onClick={() =>
                      update((c) => ({
                        ...c,
                        transform: { ...c.transform, rotation: (c.transform.rotation + 90) % 360 },
                      }))
                    }
                    className="flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-medium border border-[#252A36] text-[#CBD5E1] hover:text-white cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    Girar 90°
                  </button>

                  <button
                    onClick={onOpenBackgroundTab}
                    className={`px-2 py-1.5 rounded text-[11px] font-medium border cursor-pointer ${
                      clip.bgRemoval.enabled
                        ? 'border-[#EC4899] text-[#F472B6] bg-[#EC4899]/12'
                        : 'border-[#252A36] text-[#CBD5E1] hover:border-[#475569]'
                    }`}
                  >
                    {clip.bgRemoval.enabled ? 'Fundo off' : 'Remover fundo'}
                  </button>
                </div>

                {/* GPU Shape Masks */}
                <div className="space-y-1">
                  <span className="text-[11px] text-[#94A3B8]">Máscara</span>
                  <div className="grid grid-cols-5 gap-1">
                    {(
                      [
                        ['none', 'Livre'],
                        ['circle', 'Círc.'],
                        ['rounded', 'Arred.'],
                        ['diamond', 'Diam.'],
                        ['heart', 'Coraç.'],
                      ] as Array<[ClipMaskId, string]>
                    ).map(([mId, lbl]) => (
                      <button
                        key={mId}
                        onClick={() => update((c) => ({ ...c, mask: mId }))}
                        className={`py-1 rounded text-[10px] font-medium border cursor-pointer ${
                          (clip.mask || 'none') === mId
                            ? 'border-[#EC4899] bg-[#EC4899]/15 text-[#F472B6]'
                            : 'border-[#252A36] bg-[#0E1014] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Pro Video Actions: PIP, Freeze Frame, Detach Audio, Merge */}
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  {onMakePip && (
                    <button
                      onClick={() => onMakePip(clip.id)}
                      className="flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[10.5px] font-medium border border-[#252A36] bg-[#0E1014] hover:border-[#EC4899]/60 text-[#CBD5E1] hover:text-white cursor-pointer"
                    >
                      <PictureInPicture2 className="w-3.5 h-3.5 text-[#F472B6]" />
                      PiP (Camada)
                    </button>
                  )}
                  {clip.kind === 'video' && onFreezeFrame && (
                    <button
                      onClick={() => onFreezeFrame(clip.id)}
                      className="flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[10.5px] font-medium border border-[#252A36] bg-[#0E1014] hover:border-[#EC4899]/60 text-[#CBD5E1] hover:text-white cursor-pointer"
                    >
                      <Snowflake className="w-3.5 h-3.5 text-[#38BDF8]" />
                      Congelar
                    </button>
                  )}
                  {clip.kind === 'video' && onDetachAudio && (
                    <button
                      onClick={() => onDetachAudio(clip.id)}
                      className="flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[10.5px] font-medium border border-[#252A36] bg-[#0E1014] hover:border-[#EC4899]/60 text-[#CBD5E1] hover:text-white cursor-pointer"
                    >
                      <AudioLines className="w-3.5 h-3.5 text-[#F5B942]" />
                      Separar áudio
                    </button>
                  )}
                  {onMergeWithNext && (
                    <button
                      onClick={() => onMergeWithNext(clip.id)}
                      className="flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[10.5px] font-medium border border-[#252A36] bg-[#0E1014] hover:border-[#EC4899]/60 text-[#CBD5E1] hover:text-white cursor-pointer"
                    >
                      <Merge className="w-3.5 h-3.5 text-[#A78BFA]" />
                      Mesclar
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= COLOR & EFFECTS (VIDEO/IMAGE) ================= */}
        {(clip.kind === 'video' || clip.kind === 'image') && (
          <>
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-[11.5px] font-semibold text-[#E2E8F0]">Cor e filtro GPU</p>
                <button
                  onClick={() =>
                    update((c) => ({
                      ...c,
                      effect: 'none',
                      color: {
                        exposure: 0,
                        contrast: 0,
                        saturation: 0,
                        temperature: 0,
                        vignette: 0,
                        blur: 0,
                        sharpness: 0,
                      },
                    }))
                  }
                  title="Resetar cores"
                  className="text-[#64748B] hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>

              <select
                value={clip.effect}
                onChange={(e) =>
                  update((c) => ({ ...c, effect: e.target.value as TimelineClip['effect'] }))
                }
                className="w-full bg-[#0E1014] border border-[#252A36] rounded px-2.5 py-1.5 text-[12px] text-white outline-none"
              >
                {EFFECTS_CATALOG.map((ef) => (
                  <option key={ef.id} value={ef.id}>
                    {ef.name}
                  </option>
                ))}
              </select>

              <SliderRow
                label="Exposição"
                value={clip.color.exposure}
                min={-1}
                max={1}
                step={0.02}
                display={`${clip.color.exposure >= 0 ? '+' : ''}${Math.round(clip.color.exposure * 100)}`}
                onChange={(v) => update((c) => ({ ...c, color: { ...c.color, exposure: v } }))}
              />
              <SliderRow
                label="Contraste"
                value={clip.color.contrast}
                min={-1}
                max={1}
                step={0.02}
                display={`${clip.color.contrast >= 0 ? '+' : ''}${Math.round(clip.color.contrast * 100)}`}
                onChange={(v) => update((c) => ({ ...c, color: { ...c.color, contrast: v } }))}
              />
              <SliderRow
                label="Saturação"
                value={clip.color.saturation}
                min={-1}
                max={1}
                step={0.02}
                display={`${clip.color.saturation >= 0 ? '+' : ''}${Math.round(clip.color.saturation * 100)}`}
                onChange={(v) => update((c) => ({ ...c, color: { ...c.color, saturation: v } }))}
              />
              <SliderRow
                label="Temperatura"
                value={clip.color.temperature}
                min={-1}
                max={1}
                step={0.02}
                display={`${clip.color.temperature >= 0 ? '+' : ''}${Math.round(clip.color.temperature * 100)}`}
                onChange={(v) => update((c) => ({ ...c, color: { ...c.color, temperature: v } }))}
              />
              <SliderRow
                label="Vinheta"
                value={clip.color.vignette}
                min={0}
                max={1}
                step={0.02}
                display={`${Math.round(clip.color.vignette * 100)}%`}
                onChange={(v) => update((c) => ({ ...c, color: { ...c.color, vignette: v } }))}
              />
              <SliderRow
                label="Nitidez"
                value={clip.color.sharpness}
                min={0}
                max={1}
                step={0.02}
                display={`${Math.round(clip.color.sharpness * 100)}%`}
                onChange={(v) => update((c) => ({ ...c, color: { ...c.color, sharpness: v } }))}
              />
              <SliderRow
                label="Desfoque"
                value={clip.color.blur}
                min={0}
                max={1}
                step={0.02}
                display={`${Math.round(clip.color.blur * 100)}%`}
                onChange={(v) => update((c) => ({ ...c, color: { ...c.color, blur: v } }))}
              />
            </div>

            {/* Transitions quick editor */}
            <div className="p-3.5 space-y-2.5">
              <p className="text-[11.5px] font-semibold text-[#E2E8F0]">Transições</p>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[10.5px] text-[#94A3B8]">Entrada</span>
                  <select
                    value={clip.transitionIn.type}
                    onChange={(e) =>
                      update((c) => ({
                        ...c,
                        transitionIn: {
                          ...c.transitionIn,
                          type: e.target.value as TimelineClip['transitionIn']['type'],
                          duration: c.transitionIn.duration || 0.5,
                        },
                      }))
                    }
                    className="w-full bg-[#0E1014] border border-[#252A36] rounded px-1.5 py-1 text-[11px] text-white outline-none"
                  >
                    {TRANSITIONS_CATALOG.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10.5px] text-[#94A3B8]">Saída</span>
                  <select
                    value={clip.transitionOut.type}
                    onChange={(e) =>
                      update((c) => ({
                        ...c,
                        transitionOut: {
                          ...c.transitionOut,
                          type: e.target.value as TimelineClip['transitionOut']['type'],
                          duration: c.transitionOut.duration || 0.5,
                        },
                      }))
                    }
                    className="w-full bg-[#0E1014] border border-[#252A36] rounded px-1.5 py-1 text-[11px] text-white outline-none"
                  >
                    {TRANSITIONS_CATALOG.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </>
        )}

        {/* ================= SPEED ================= */}
        {clip.kind !== 'text' && (
          <div className="p-3.5 space-y-2.5">
            <p className="text-[11.5px] font-semibold text-[#E2E8F0]">Velocidade e reverso</p>
            <SliderRow
              label="Velocidade"
              value={clip.speed}
              min={0.25}
              max={4}
              step={0.05}
              display={`${clip.speed.toFixed(2)}x`}
              onChange={(v) => update((c) => ({ ...c, speed: v }))}
            />
            <div className="grid grid-cols-4 gap-1">
              {[
                { val: 0.5, label: '0.5x' },
                { val: 1, label: '1x' },
                { val: 1.5, label: '1.5x' },
                { val: 2, label: '2x' },
              ].map((sp) => (
                <button
                  key={sp.val}
                  onClick={() =>
                    update((c) => {
                      const srcLen = c.duration * c.speed;
                      return { ...c, speed: sp.val, duration: Math.max(0.25, srcLen / sp.val) };
                    })
                  }
                  className={`py-1 rounded text-[10.5px] font-medium border cursor-pointer ${
                    Math.abs(clip.speed - sp.val) < 0.03
                      ? 'border-[#EC4899] bg-[#EC4899]/15 text-[#F472B6]'
                      : 'border-[#252A36] bg-[#0E1014] text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>
            {clip.kind === 'video' && (
              <button
                onClick={() => update((c) => ({ ...c, reversed: !c.reversed }))}
                className={`w-full flex items-center justify-center gap-1.5 py-1.5 rounded text-[11px] font-medium border cursor-pointer ${
                  clip.reversed
                    ? 'border-[#EC4899] bg-[#EC4899]/18 text-[#F472B6]'
                    : 'border-[#252A36] bg-[#0E1014] text-[#CBD5E1] hover:text-white'
                }`}
              >
                <Rewind className="w-3.5 h-3.5" />
                {clip.reversed ? 'Vídeo invertido (Reverso ativo)' : 'Inverter vídeo (Reverso)'}
              </button>
            )}
            {clip.kind === 'image' && (
              <label className="flex items-center justify-between text-[11.5px] text-[#CBD5E1] pt-1 cursor-pointer">
                <span>Movimento suave (Ken Burns)</span>
                <input
                  type="checkbox"
                  checked={Boolean(clip.kenBurns)}
                  onChange={(e) => update((c) => ({ ...c, kenBurns: e.target.checked }))}
                  className="accent-[#EC4899]"
                />
              </label>
            )}
          </div>
        )}

        {/* ================= AUDIO / EQ ================= */}
        {(clip.kind === 'audio' || clip.kind === 'video') && (
          <div className="p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] font-semibold text-[#E2E8F0]">Áudio e Equalizador</p>
              <label className="flex items-center gap-1.5 text-[11px] text-[#94A3B8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={clip.audio.muted}
                  onChange={(e) =>
                    update((c) => ({ ...c, audio: { ...c.audio, muted: e.target.checked } }))
                  }
                  className="accent-[#EC4899]"
                />
                Mudo
              </label>
            </div>
            <SliderRow
              label="Volume"
              value={clip.audio.volume}
              min={0}
              max={2}
              step={0.05}
              display={`${Math.round(clip.audio.volume * 100)}%`}
              onChange={(v) => update((c) => ({ ...c, audio: { ...c.audio, volume: v } }))}
            />
            <SliderRow
              label="Fade In"
              value={clip.audio.fadeIn}
              min={0}
              max={3}
              step={0.1}
              display={`${clip.audio.fadeIn.toFixed(1)}s`}
              onChange={(v) => update((c) => ({ ...c, audio: { ...c.audio, fadeIn: v } }))}
            />
            <SliderRow
              label="Fade Out"
              value={clip.audio.fadeOut}
              min={0}
              max={3}
              step={0.1}
              display={`${clip.audio.fadeOut.toFixed(1)}s`}
              onChange={(v) => update((c) => ({ ...c, audio: { ...c.audio, fadeOut: v } }))}
            />
            <SliderRow
              label="Graves (180Hz)"
              value={clip.audio.eqLow}
              min={-12}
              max={12}
              step={1}
              display={`${clip.audio.eqLow > 0 ? '+' : ''}${clip.audio.eqLow}dB`}
              onChange={(v) => update((c) => ({ ...c, audio: { ...c.audio, eqLow: v } }))}
            />
            <SliderRow
              label="Médios (1.1kHz)"
              value={clip.audio.eqMid}
              min={-12}
              max={12}
              step={1}
              display={`${clip.audio.eqMid > 0 ? '+' : ''}${clip.audio.eqMid}dB`}
              onChange={(v) => update((c) => ({ ...c, audio: { ...c.audio, eqMid: v } }))}
            />
            <SliderRow
              label="Agudos (4.5kHz)"
              value={clip.audio.eqHigh}
              min={-12}
              max={12}
              step={1}
              display={`${clip.audio.eqHigh > 0 ? '+' : ''}${clip.audio.eqHigh}dB`}
              onChange={(v) => update((c) => ({ ...c, audio: { ...c.audio, eqHigh: v } }))}
            />
          </div>
        )}
      </div>
    </aside>
  );
}
