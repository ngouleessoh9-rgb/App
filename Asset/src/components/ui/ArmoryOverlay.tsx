import { useState } from "react";
import {
  AUDIO_ASSETS,
  WEAPON_CATALOG,
  WEAPON_FINISHES,
} from "../../engine/assetCatalog";
import { soundEngine } from "../../engine/audioManager";
import type {
  AttachmentSlot,
  WeaponAttachments,
  WeaponCategory,
  WeaponFinishId,
} from "../../types/fps";

interface ArmoryOverlayProps {
  selectedWeaponId: string;
  secondaryWeaponId: string;
  finish: WeaponFinishId;
  attachments: WeaponAttachments;
  autoInspect: boolean;
  onSelectWeapon: (id: string) => void;
  onSelectSecondary: (id: string) => void;
  onSelectFinish: (finish: WeaponFinishId) => void;
  onToggleAttachment: (slot: AttachmentSlot) => void;
  onToggleInspect: () => void;
  onTestFire: () => void;
  onTestReload: () => void;
  onBack: () => void;
}

const CATEGORIES: Array<{ id: WeaponCategory; label: string }> = [
  { id: "ASSAULT_RIFLES", label: "ASSAUT" },
  { id: "SMG", label: "SMG" },
  { id: "SNIPERS", label: "SNIPER" },
  { id: "SHOTGUNS", label: "FUSILS" },
  { id: "PISTOLS", label: "PISTOLETS" },
];

export function ArmoryOverlay({
  selectedWeaponId,
  secondaryWeaponId,
  finish,
  attachments,
  autoInspect,
  onSelectWeapon,
  onSelectSecondary,
  onSelectFinish,
  onToggleAttachment,
  onToggleInspect,
  onTestFire,
  onTestReload,
  onBack,
}: ArmoryOverlayProps) {
  const current =
    WEAPON_CATALOG.find((w) => w.id === selectedWeaponId) ?? WEAPON_CATALOG[0];
  const [activeCat, setActiveCat] = useState<WeaponCategory>(current.category);
  const [zenMode, setZenMode] = useState(false);

  const filteredWeapons = WEAPON_CATALOG.filter((w) => w.category === activeCat);
  const pistols = WEAPON_CATALOG.filter((w) => w.category === "PISTOLS");

  if (zenMode) {
    return (
      <div className="absolute inset-0 pointer-events-none flex items-end justify-center p-5 z-10">
        <button
          type="button"
          onClick={() => setZenMode(false)}
          className="pointer-events-auto tactical-panel px-4 py-2.5 text-xs font-display tracking-wider text-amber-300 border-amber-400/60 cursor-pointer"
        >
          AFFICHER L&apos;INTERFACE ARMURERIE
        </button>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-3 sm:p-5 z-10">
      {/* TOP BAR */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.play(AUDIO_ASSETS.uiBack, 0.75);
              onBack();
            }}
            className="tactical-panel px-3.5 py-2.5 flex items-center gap-2 text-xs font-display tracking-wider text-white hover:border-amber-400 cursor-pointer"
          >
            <img src="/GAME_ASSETS/UI/ICONS/arrowLeft.png" alt="" className="w-4 h-4" />
            RETOUR QG
          </button>
          <div className="tactical-panel px-4 py-2">
            <div className="text-[10px] font-mono-tech text-amber-400">
              ARMURERIE 3D · FACTION {current.faction.toUpperCase()}
            </div>
            <div className="font-display font-bold text-lg text-white">
              {current.name}
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              soundEngine.unlock();
              onTestFire();
            }}
            className="px-3.5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs tracking-wider cursor-pointer"
          >
            TESTER TIR
          </button>
          <button
            type="button"
            onClick={onTestReload}
            className="tactical-panel px-3.5 py-2.5 text-xs font-display text-sky-300 hover:border-sky-400 cursor-pointer"
          >
            RECHARGER
          </button>
          <button
            type="button"
            onClick={onToggleInspect}
            className={`px-3.5 py-2.5 text-xs font-display border cursor-pointer ${
              autoInspect
                ? "bg-amber-500/20 border-amber-400 text-amber-300"
                : "tactical-panel text-slate-200"
            }`}
          >
            ROTATION AUTO
          </button>
          <button
            type="button"
            onClick={() => setZenMode(true)}
            className="tactical-panel px-3 py-2.5 text-xs font-display text-slate-200 cursor-pointer"
          >
            INSPECTER
          </button>
        </div>
      </div>

      {/* BOTTOM / SIDE CONTROLS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
        {/* Weapon Categories & Arsenal List */}
        <div className="pointer-events-auto lg:col-span-5 tactical-panel tactical-chamfer-sm p-3 space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  soundEngine.play(AUDIO_ASSETS.uiClick, 0.7);
                  setActiveCat(c.id);
                }}
                className={`px-2.5 py-1.5 text-[11px] font-display tracking-wider border cursor-pointer ${
                  activeCat === c.id
                    ? "bg-amber-500 text-slate-950 border-amber-400 font-bold"
                    : "bg-slate-900/75 text-slate-300 border-slate-700 hover:border-slate-500"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
            {filteredWeapons.map((w) => {
              const active = w.id === selectedWeaponId;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play(AUDIO_ASSETS.uiConfirm, 0.75);
                    onSelectWeapon(w.id);
                  }}
                  className={`px-2.5 py-2 text-left border transition cursor-pointer ${
                    active
                      ? "bg-amber-500/15 border-amber-400 text-white"
                      : "bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  <div className="text-xs font-display font-bold truncate">
                    {w.name}
                  </div>
                  <div className="text-[10px] font-mono-tech text-slate-400">
                    DMG {w.damage} · {w.fireRateRpm} RPM
                  </div>
                </button>
              );
            })}
          </div>

          {/* Secondary Sidearm Selector */}
          <div className="pt-1 border-t border-slate-800 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-400 font-display">ARME SECONDAIRE :</span>
            <select
              value={secondaryWeaponId}
              onChange={(e) => onSelectSecondary(e.target.value)}
              className="bg-slate-900 border border-slate-700 px-2 py-1 text-slate-100 text-xs"
            >
              {pistols.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Attachments & PBR Skins & Ballistics */}
        <div className="pointer-events-auto lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Attachments & Skins */}
          <div className="tactical-panel tactical-chamfer-sm p-3 space-y-3">
            <div>
              <div className="text-[11px] font-display tracking-widest text-amber-400 mb-1.5">
                ACCESSOIRES SUR RAILS 3D
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ["scope", "Viseur Holo"],
                    ["muzzle", "Silencieux"],
                    ["grip", "Poignée"],
                  ] as Array<[AttachmentSlot, string]>
                ).map(([slot, label]) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => {
                      soundEngine.play(AUDIO_ASSETS.uiClick, 0.75);
                      onToggleAttachment(slot);
                    }}
                    className={`py-2 px-1.5 text-[11px] font-display border cursor-pointer ${
                      attachments[slot]
                        ? "bg-sky-500/20 border-sky-400 text-sky-200 font-bold"
                        : "bg-slate-900/80 border-slate-700 text-slate-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-display tracking-widest text-amber-400 mb-1.5">
                REVÊTEMENTS & SKINS PBR
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(WEAPON_FINISHES) as WeaponFinishId[]).map((fid) => {
                  const f = WEAPON_FINISHES[fid];
                  const active = fid === finish;
                  return (
                    <button
                      key={fid}
                      type="button"
                      onClick={() => {
                        soundEngine.play(AUDIO_ASSETS.uiClick, 0.75);
                        onSelectFinish(fid);
                      }}
                      className={`px-2 py-1.5 text-[11px] border flex items-center gap-1.5 cursor-pointer ${
                        active
                          ? "border-amber-400 bg-amber-500/15 text-white"
                          : "border-slate-700 bg-slate-900/80 text-slate-300"
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-xs inline-block border border-white/20"
                        style={{ backgroundColor: f.swatch }}
                      />
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Ballistic Stats */}
          <div className="tactical-panel tactical-chamfer-sm p-3 space-y-2">
            <div className="text-[11px] font-display tracking-widest text-amber-400">
              CARACTÉRISTIQUES BALISTIQUES
            </div>
            {[
              ["Dégâts", current.damage * (current.pelletCount ?? 1), 150],
              ["Cadence (RPM)", current.fireRateRpm, 950],
              ["Portée (m)", current.rangeMeters, 300],
              [
                "Contrôle",
                Math.round(
                  (1 - current.recoilKick * 4) * 100 + (attachments.grip ? 14 : 0)
                ),
                100,
              ],
            ].map(([label, val, max]) => (
              <div key={String(label)} className="space-y-0.5">
                <div className="flex justify-between text-xs font-mono-tech">
                  <span className="text-slate-400">{label}</span>
                  <span className="text-white">{val}</span>
                </div>
                <div className="h-1.5 bg-slate-800">
                  <div
                    className="h-full bg-amber-400"
                    style={{
                      width: `${Math.min(100, Math.max(8, (Number(val) / Number(max)) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            ))}
            <div className="text-[11px] text-slate-400 pt-1 font-mono-tech">
              Chargeur : {current.magSize} · Réserve : {current.reserveAmmo} · Rechargement{" "}
              {current.reloadTimeSec}s
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
