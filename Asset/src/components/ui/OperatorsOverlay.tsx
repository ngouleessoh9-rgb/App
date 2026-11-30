import { AUDIO_ASSETS, OPERATOR_CATALOG } from "../../engine/assetCatalog";
import { soundEngine } from "../../engine/audioManager";

interface OperatorsOverlayProps {
  selectedOperatorId: string;
  gasMaskEquipped: boolean;
  previewAnim: string;
  onSelectOperator: (id: string) => void;
  onToggleGasMask: () => void;
  onSelectAnim: (anim: string) => void;
  onBack: () => void;
}

export function OperatorsOverlay({
  selectedOperatorId,
  gasMaskEquipped,
  previewAnim,
  onSelectOperator,
  onToggleGasMask,
  onSelectAnim,
  onBack,
}: OperatorsOverlayProps) {
  const current =
    OPERATOR_CATALOG.find((o) => o.id === selectedOperatorId) ?? OPERATOR_CATALOG[0];

  return (
    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-3 sm:p-5 z-10">
      {/* TOP BAR */}
      <div className="flex items-center justify-between gap-2">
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
              {current.callsign} · {current.role.toUpperCase()}
            </div>
            <div className="font-display font-bold text-lg text-white">
              {current.name}
            </div>
          </div>
        </div>

        <div className="pointer-events-auto tactical-panel px-3 py-2 text-xs text-slate-300 hidden sm:block">
          Glissez pour pivoter le modèle 3D riggé
        </div>
      </div>

      {/* BOTTOM CARDS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
        <div className="pointer-events-auto lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {OPERATOR_CATALOG.map((op) => {
            const active = op.id === selectedOperatorId;
            return (
              <button
                key={op.id}
                type="button"
                onClick={() => {
                  soundEngine.play(AUDIO_ASSETS.uiConfirm, 0.75);
                  onSelectOperator(op.id);
                  onSelectAnim(op.animations[0]);
                }}
                className={`tactical-panel p-3 text-left border transition cursor-pointer ${
                  active
                    ? "border-amber-400 bg-amber-500/15"
                    : "border-slate-700/80 hover:border-slate-500"
                }`}
              >
                <div
                  className="w-6 h-1 mb-2"
                  style={{ backgroundColor: op.accentColor }}
                />
                <div className="font-display font-bold text-sm text-white truncate">
                  {op.name}
                </div>
                <div className="text-[11px] text-slate-400 truncate">{op.role}</div>
                <div className="text-[10px] font-mono-tech text-amber-300 mt-1">
                  ARMURE {op.armorRating} · VIT. {Math.round(op.speedBonus * 100)}%
                </div>
              </button>
            );
          })}
        </div>

        {/* Equipment & Animation Blending Controls */}
        <div className="pointer-events-auto lg:col-span-5 tactical-panel tactical-chamfer-sm p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] font-display tracking-widest text-amber-400">
                ÉQUIPEMENT & TENUE
              </div>
              <div className="text-xs text-slate-300">
                Masque à gaz NBC 3D (Poly Haven 1K)
              </div>
            </div>
            <button
              type="button"
              disabled={!current.supportsGasMask}
              onClick={() => {
                soundEngine.play(AUDIO_ASSETS.uiClick, 0.75);
                onToggleGasMask();
              }}
              className={`px-3 py-2 text-xs font-display border cursor-pointer disabled:opacity-40 ${
                gasMaskEquipped && current.supportsGasMask
                  ? "bg-emerald-500/20 border-emerald-400 text-emerald-300 font-bold"
                  : "bg-slate-900 border-slate-700 text-slate-300"
              }`}
            >
              {!current.supportsGasMask
                ? "NON COMPATIBLE"
                : gasMaskEquipped
                ? "ÉQUIPÉ"
                : "ÉQUIPER"}
            </button>
          </div>

          <div>
            <div className="text-[11px] font-display tracking-widest text-amber-400 mb-1.5">
              TRANSITIONS D&apos;ANIMATION (CROSSFADE FLUIDE)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {current.animations.map((anim) => (
                <button
                  key={anim}
                  type="button"
                  onClick={() => {
                    soundEngine.play(AUDIO_ASSETS.uiClick, 0.7);
                    onSelectAnim(anim);
                  }}
                  className={`px-2.5 py-1.5 text-xs font-mono-tech border cursor-pointer ${
                    previewAnim === anim
                      ? "bg-amber-500 text-slate-950 border-amber-400 font-bold"
                      : "bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500"
                  }`}
                >
                  {anim}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
