import React, { useState } from "react";

export type VisualSettings = {
  feltBump: number;
  feltSheen: number;
  fiberDensity: number;
  fiberDistance: number;
  plasticRoughness: number;
  plasticClearcoat: number;
  plasticWear: number;
  exposure: number;
  lightFill: number;
  roomBrightness: number;
  cameraDistance: number;
};

export const DEFAULT_VISUAL_SETTINGS: VisualSettings = {
  feltBump: 1,
  feltSheen: 1,
  fiberDensity: 0,
  fiberDistance: 8,
  plasticRoughness: 0.3,
  plasticClearcoat: 0.5,
  plasticWear: 1,
  exposure: 1.10,
  lightFill: 1,
  roomBrightness: 1,
  cameraDistance: 1,
};

type SliderProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
};

function Slider({ label, value, min, max, step, onChange }: SliderProps) {
  return (
    <label className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-[11px] text-[#c6d2cb]">
      <span>{label}</span>
      <output className="font-mono text-[10px] text-[#8fa398]">{value.toFixed(2)}</output>
      <input
        className="col-span-2 w-full accent-[#72c495]"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

/** Query-only inspection UI; no GUI dependency or production layout change. */
export function MaterialDebugPanel({
  settings,
  onChange,
}: {
  settings: VisualSettings;
  onChange: (settings: VisualSettings) => void;
}) {
  const [visible, setVisible] = useState(true);
  const update = (key: keyof VisualSettings) => (value: number) => onChange({ ...settings, [key]: value });
  if (!visible) return null;

  return (
    <aside className="absolute bottom-3 left-3 z-30 max-h-[75vh] w-64 overflow-y-auto rounded-2xl border border-[#72c495]/30 bg-[#101713]/95 p-4 shadow-2xl backdrop-blur-md" aria-label="Materialdebugg">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <div className="text-[9px] uppercase tracking-[0.2em] text-[#899a90]">?debug=1</div>
          <h2 className="font-serif text-lg text-[#f2f6f3]">Material</h2>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className="rounded-full px-2 py-1 text-[10px] text-[#a7b8ae] hover:bg-[#243029]" onClick={() => onChange(DEFAULT_VISUAL_SETTINGS)}>
            Återställ
          </button>
          <button type="button" className="rounded-full px-2 py-1 text-[10px] text-[#a7b8ae] hover:bg-[#243029]" onClick={() => setVisible(false)}>
            Dölj
          </button>
        </div>
      </div>
      <div className="space-y-3">
        <Slider label="Filt · bump" value={settings.feltBump} min={0} max={2.5} step={0.05} onChange={update("feltBump")} />
        <Slider label="Filt · sheen" value={settings.feltSheen} min={0} max={1.5} step={0.05} onChange={update("feltSheen")} />
        <Slider label="Fibrer · densitet" value={settings.fiberDensity} min={0} max={2} step={0.05} onChange={update("fiberDensity")} />
        <Slider label="Fibrer · LOD-avstånd" value={settings.fiberDistance} min={4} max={14} step={0.5} onChange={update("fiberDistance")} />
        <Slider label="Plast · roughness" value={settings.plasticRoughness} min={0.15} max={0.65} step={0.01} onChange={update("plasticRoughness")} />
        <Slider label="Plast · clearcoat" value={settings.plasticClearcoat} min={0} max={1} step={0.05} onChange={update("plasticClearcoat")} />
        <Slider label="Plast · slitage" value={settings.plasticWear} min={0} max={2} step={0.05} onChange={update("plasticWear")} />
        <Slider label="Exponering" value={settings.exposure} min={0.6} max={1.6} step={0.05} onChange={update("exposure")} />
        <Slider label="Ljus · fyllnad" value={settings.lightFill} min={0.5} max={2} step={0.05} onChange={update("lightFill")} />
        <Slider label="Rum · ljusstyrka" value={settings.roomBrightness} min={0.5} max={1.8} step={0.05} onChange={update("roomBrightness")} />
        <Slider label="Kamera · avstånd" value={settings.cameraDistance} min={0.85} max={1.15} step={0.01} onChange={update("cameraDistance")} />
      </div>
      <p className="mt-3 border-t border-[#72c495]/10 pt-2 text-[9px] leading-relaxed text-[#899a90]">Reglagen är experiment och ändrar inga sparade standardvärden. Dölj panelen före bildjämförelse. Extra fiberband är avstängda som standard och aktiveras bara nära kameran.</p>
    </aside>
  );
}
