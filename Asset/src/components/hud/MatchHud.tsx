import { useEffect, useRef, useState } from "react";
import { HUD_CROSSHAIRS, MAP_CATALOG } from "../../engine/assetCatalog";
import { soundEngine } from "../../engine/audioManager";
import type { MapId, MatchHudState, MatchMode, WeaponSpec } from "../../types/fps";
import type { TouchInputBridge } from "../three/MatchCanvas";

interface MatchHudProps {
  hud: MatchHudState;
  activeWeapon: WeaponSpec;
  mapId: MapId;
  mode: MatchMode;
  crosshairIdx: number;
  paused: boolean;
  touchRef: React.MutableRefObject<TouchInputBridge>;
  onTogglePause: () => void;
  onExitMatch: () => void;
}

export function MatchHud({
  hud,
  activeWeapon,
  mapId,
  mode,
  crosshairIdx,
  paused,
  touchRef,
  onTogglePause,
  onExitMatch,
}: MatchHudProps) {
  const minimapRef = useRef<HTMLCanvasElement>(null);
  const [joyOffset, setJoyOffset] = useState({ x: 0, y: 0 });
  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookPointerId = useRef<number | null>(null);
  const lookLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const mapSpec = MAP_CATALOG.find((m) => m.id === mapId) ?? MAP_CATALOG[0];

  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = "rgba(9, 14, 22, 0.88)";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.24, 0, Math.PI * 2);
    ctx.arc(w / 2, h / 2, w * 0.44, 0, Math.PI * 2);
    ctx.moveTo(w / 2, 4);
    ctx.lineTo(w / 2, h - 4);
    ctx.moveTo(4, h / 2);
    ctx.lineTo(w - 4, h / 2);
    ctx.stroke();

    const scale = w / 86;
    const cx = w / 2;
    const cy = h / 2;
    const cosY = Math.cos(hud.playerPos.yaw);
    const sinY = Math.sin(hud.playerPos.yaw);

    // Battle Royale Shrinking Zone on Minimap
    if (hud.zone) {
      const zdx = hud.zone.centerX - hud.playerPos.x;
      const zdz = hud.zone.centerZ - hud.playerPos.z;
      const zpx = cx + (zdx * cosY - zdz * sinY) * scale;
      const zpy = cy + (zdx * sinY + zdz * cosY) * scale;
      ctx.strokeStyle = "rgba(239, 68, 68, 0.85)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(zpx, zpy, Math.max(4, hud.zone.currentRadius * scale), 0, Math.PI * 2);
      ctx.stroke();
    }

    hud.enemies.forEach((e) => {
      if (!e.alive) return;
      const dx = e.x - hud.playerPos.x;
      const dz = e.z - hud.playerPos.z;
      const px = cx + (dx * cosY - dz * sinY) * scale;
      const py = cy + (dx * sinY + dz * cosY) * scale;
      if (px >= 4 && px <= w - 4 && py >= 4 && py <= h - 4) {
        ctx.fillStyle = e.isHuman ? "#f97316" : "#ef4444";
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    ctx.fillStyle = "rgba(245, 158, 11, 0.18)";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 28, -Math.PI * 0.72, -Math.PI * 0.28);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5);
    ctx.lineTo(cx + 4, cy + 4);
    ctx.lineTo(cx - 4, cy + 4);
    ctx.closePath();
    ctx.fill();
  }, [hud]);

  const mins = String(Math.floor(hud.matchElapsedSec / 60)).padStart(2, "0");
  const secs = String(Math.floor(hud.matchElapsedSec % 60)).padStart(2, "0");

  return (
    <div className="absolute inset-0 pointer-events-none select-none overflow-hidden">
      {/* ADS Subtle Peripheral Vignette */}
      {hud.isAiming && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(circle, transparent 48%, rgba(4, 7, 13, 0.58) 100%)",
          }}
        />
      )}

      {/* Low Health Vignette */}
      {hud.health < 35 && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(circle, transparent 52%, rgba(220, 38, 38, 0.45) 100%)",
          }}
        />
      )}

      {/* Touch Look Surface */}
      <div
        className="absolute top-16 bottom-0 left-[38%] right-0 pointer-events-auto touch-none"
        onPointerDown={(e) => {
          soundEngine.unlock();
          if (lookPointerId.current === null && e.pointerType !== "mouse") {
            lookPointerId.current = e.pointerId;
            lookLast.current = { x: e.clientX, y: e.clientY };
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }}
        onPointerMove={(e) => {
          if (lookPointerId.current === e.pointerId) {
            touchRef.current.lookDeltaX += e.clientX - lookLast.current.x;
            touchRef.current.lookDeltaY += e.clientY - lookLast.current.y;
            lookLast.current = { x: e.clientX, y: e.clientY };
          }
        }}
        onPointerUp={(e) => {
          if (lookPointerId.current === e.pointerId) lookPointerId.current = null;
        }}
        onPointerCancel={() => {
          lookPointerId.current = null;
        }}
      />

      {/* TOP BAR */}
      <div className="relative z-10 flex items-start justify-between p-3 sm:p-4 gap-2">
        <div className="flex items-start gap-2.5 sm:gap-3">
          <div className="tactical-panel p-1.5 border border-amber-500/40">
            <canvas ref={minimapRef} width={104} height={104} className="block" />
            <div className="mt-1 flex items-center justify-between text-[10px] font-mono-tech text-slate-300 px-1">
              <span className="truncate max-w-[74px]">{mapSpec.name}</span>
              <span className="text-amber-400">
                {mode === "battle_royale" ? `Z${hud.zone?.phase ?? 1}` : `V.${hud.wave}`}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="tactical-panel px-3 py-2 tactical-chamfer-sm">
              <div className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-slate-400 font-display">
                <span>
                  {mode === "battle_royale"
                    ? "BATTLE ROYALE IA"
                    : mode === "multiplayer"
                    ? "MULTIJOUEUR LIVE"
                    : "PARTIE CLASSIQUE"}
                </span>
                {mode !== "classic" && (
                  <span
                    className={`font-mono-tech px-1.5 py-0.5 ${
                      hud.serverConnected
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-amber-500/20 text-amber-300"
                    }`}
                  >
                    {hud.serverConnected ? `${hud.pingMs} ms` : "RECONNEXION..."}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3.5 mt-0.5 font-mono-tech text-xs sm:text-sm">
                <span className="text-amber-400 font-bold">{hud.kills} ELIM.</span>
                {mode === "battle_royale" && (
                  <span className="text-sky-300 font-bold">
                    {hud.aliveSurvivors}/{hud.totalSurvivors} SURVIVANTS
                  </span>
                )}
                <span className="text-slate-300">{hud.score} PTS</span>
                <span className="text-slate-400">{mins}:{secs}</span>
              </div>
            </div>

            {mode === "battle_royale" && hud.zone && (
              <div className="tactical-panel px-3 py-1.5 border-l-2 border-red-400 text-[11px] font-mono-tech text-slate-200 max-w-xs">
                ZONE SAFE {Math.round(hud.zone.currentRadius)}m · PROCHAINE PHASE :{" "}
                <span className="text-red-300 font-bold">
                  {Math.ceil(hud.zone.phaseTimeRemainingSec)}s
                </span>
              </div>
            )}
          </div>
        </div>

        {/* TOP RIGHT: Kill Feed + Pause */}
        <div className="flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={onTogglePause}
            className="pointer-events-auto tactical-panel px-3.5 py-2.5 min-w-[48px] min-h-[48px] flex items-center gap-2 text-xs font-display tracking-wider text-slate-100 hover:border-amber-400/70 transition cursor-pointer"
          >
            <span className="w-2.5 h-3.5 border-x-2 border-amber-400 inline-block" />
            PAUSE
          </button>

          {hud.killFeed.length > 0 && (
            <div className="hidden sm:flex flex-col items-end gap-1">
              {hud.killFeed.slice(0, 4).map((kf) => (
                <div
                  key={kf.id}
                  className="tactical-panel px-2.5 py-1 text-[11px] font-mono-tech text-slate-200"
                >
                  <span className="text-amber-400">{kf.killer}</span>{" "}
                  <span className="text-slate-500">[{kf.weapon}]</span>{" "}
                  <span className="text-red-300">{kf.victim}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* CENTER CROSSHAIR */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="relative flex items-center justify-center">
          <img
            src={HUD_CROSSHAIRS[crosshairIdx % HUD_CROSSHAIRS.length]}
            alt="Réticule"
            className={`transition-transform duration-75 drop-shadow-[0_0_4px_rgba(0,0,0,0.9)] ${
              hud.isAiming ? "w-6 h-6 scale-75 opacity-60" : "w-10 h-10 opacity-90"
            }`}
          />
          {hud.hitmarkerActive && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="w-6 h-6 rotate-45 border-2 border-amber-400 opacity-95" />
            </div>
          )}
          {hud.isReloading && (
            <div className="absolute top-11 px-2.5 py-0.5 bg-amber-500/20 border border-amber-400/70 text-[11px] font-display tracking-widest text-amber-300">
              RECHARGEMENT...
            </div>
          )}
        </div>
      </div>

      {!paused && !hud.pointerLocked && hud.victoryState === "playing" && (
        <div className="hidden md:flex absolute top-16 left-1/2 -translate-x-1/2 tactical-panel px-4 py-1.5 text-xs text-slate-200 tracking-wide">
          Cliquez pour viser · <span className="text-amber-400 mx-1">WASD</span> Bouger ·{" "}
          <span className="text-amber-400 mx-1">R</span> Recharger ·{" "}
          <span className="text-amber-400 mx-1">I</span> Inspecter ·{" "}
          <span className="text-amber-400 mx-1">C/F</span> Accroupi/Glissade ·{" "}
          <span className="text-amber-400 mx-1">Q</span> Arme
        </div>
      )}

      {/* BOTTOM LEFT: Joystick + Health/Armor */}
      <div className="absolute bottom-3 left-3 sm:bottom-5 sm:left-5 flex flex-col gap-3 z-10">
        <div
          className="pointer-events-auto touch-none relative w-28 h-28 rounded-full border-2 border-slate-400/35 bg-slate-950/55 flex items-center justify-center"
          onPointerDown={(e) => {
            soundEngine.unlock();
            joyPointerId.current = e.pointerId;
            const rect = e.currentTarget.getBoundingClientRect();
            joyOrigin.current = {
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (joyPointerId.current !== e.pointerId) return;
            const maxR = 42;
            let dx = e.clientX - joyOrigin.current.x;
            let dy = e.clientY - joyOrigin.current.y;
            const dist = Math.hypot(dx, dy);
            if (dist > maxR) {
              dx = (dx / dist) * maxR;
              dy = (dy / dist) * maxR;
            }
            setJoyOffset({ x: dx, y: dy });
            touchRef.current.moveX = dx / maxR;
            touchRef.current.moveY = -dy / maxR;
            touchRef.current.sprinting = -dy / maxR > 0.85;
          }}
          onPointerUp={(e) => {
            if (joyPointerId.current === e.pointerId) {
              joyPointerId.current = null;
              setJoyOffset({ x: 0, y: 0 });
              touchRef.current.moveX = 0;
              touchRef.current.moveY = 0;
              touchRef.current.sprinting = false;
            }
          }}
          onPointerCancel={() => {
            joyPointerId.current = null;
            setJoyOffset({ x: 0, y: 0 });
            touchRef.current.moveX = 0;
            touchRef.current.moveY = 0;
            touchRef.current.sprinting = false;
          }}
        >
          <div
            className="w-11 h-11 rounded-full bg-amber-500/80 border-2 border-amber-200 shadow-lg pointer-events-none"
            style={{ transform: `translate(${joyOffset.x}px, ${joyOffset.y}px)` }}
          />
        </div>

        <div className="tactical-panel px-3.5 py-2.5 w-56 tactical-chamfer-sm">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-display tracking-wider text-sky-300">ARMURE</span>
            <span className="font-mono-tech text-sky-200">{hud.armor}</span>
          </div>
          <div className="h-1.5 bg-slate-800 overflow-hidden mb-2">
            <div
              className="h-full bg-sky-400 transition-all duration-150"
              style={{ width: `${(hud.armor / hud.maxArmor) * 100}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-display tracking-wider text-emerald-300">SANTÉ</span>
            <span className="font-mono-tech text-white font-bold">{hud.health}</span>
          </div>
          <div className="h-2.5 bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-150 ${
                hud.health < 35 ? "bg-red-500" : "bg-emerald-400"
              }`}
              style={{ width: `${(hud.health / hud.maxHealth) * 100}%` }}
            />
          </div>
          <div className="mt-1.5 text-[10px] font-mono-tech uppercase text-slate-400">
            Posture : <span className="text-amber-400">{hud.stance}</span>
          </div>
        </div>
      </div>

      {/* BOTTOM RIGHT: Action Buttons & Ammo */}
      <div className="absolute bottom-3 right-3 sm:bottom-5 sm:right-5 flex flex-col items-end gap-2.5 z-10">
        <div className="pointer-events-auto flex flex-wrap justify-end items-center gap-1.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              touchRef.current.requestInspect = true;
            }}
            className="tactical-panel min-w-[48px] min-h-[48px] px-2.5 text-[11px] font-display text-amber-300 active:bg-amber-500/30 cursor-pointer"
          >
            INSP.
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              touchRef.current.requestSwap = true;
            }}
            className="tactical-panel min-w-[48px] min-h-[48px] px-2.5 text-[11px] font-display text-slate-200 active:bg-amber-500/30 cursor-pointer"
          >
            ARME
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              touchRef.current.requestCrouchToggle = true;
            }}
            className="tactical-panel min-w-[48px] min-h-[48px] px-2.5 text-[11px] font-display text-slate-200 active:bg-amber-500/30 cursor-pointer"
          >
            ACCROUPI
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              touchRef.current.requestSlide = true;
            }}
            className="tactical-panel min-w-[48px] min-h-[48px] px-2.5 text-[11px] font-display text-slate-200 active:bg-amber-500/30 cursor-pointer"
          >
            GLISSADE
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              touchRef.current.requestJump = true;
            }}
            className="tactical-panel min-w-[48px] min-h-[48px] px-2.5 text-[11px] font-display text-slate-200 active:bg-amber-500/30 cursor-pointer"
          >
            SAUT
          </button>
        </div>

        <div className="flex items-end gap-3">
          <div className="tactical-panel px-4 py-2.5 text-right tactical-chamfer-sm">
            <div className="text-[11px] font-display tracking-wider text-amber-400 truncate max-w-[160px]">
              {activeWeapon.name}
            </div>
            <div className="font-mono-tech text-2xl font-bold text-white leading-tight">
              {hud.ammoInMag}
              <span className="text-sm text-slate-400 font-normal ml-1">
                / {hud.ammoReserve}
              </span>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                touchRef.current.requestReload = true;
              }}
              className="tactical-panel min-w-[54px] min-h-[54px] px-3 text-xs font-display text-sky-300 border-sky-400/40 active:bg-sky-500/30 cursor-pointer"
            >
              RECH.
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                touchRef.current.aiming = !touchRef.current.aiming;
              }}
              className={`min-w-[56px] min-h-[56px] px-3 text-xs font-display border cursor-pointer ${
                hud.isAiming
                  ? "bg-sky-500/35 border-sky-300 text-white"
                  : "tactical-panel text-slate-200"
              }`}
            >
              VISER
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                soundEngine.unlock();
                touchRef.current.firing = true;
              }}
              onPointerUp={() => {
                touchRef.current.firing = false;
              }}
              onPointerLeave={() => {
                touchRef.current.firing = false;
              }}
              onPointerCancel={() => {
                touchRef.current.firing = false;
              }}
              className="min-w-[74px] min-h-[74px] rounded-full bg-amber-500/85 hover:bg-amber-400 active:scale-95 border-2 border-amber-200 text-slate-950 font-display font-bold text-sm tracking-wider shadow-[0_0_24px_rgba(245,158,11,0.45)] cursor-pointer"
            >
              TIRER
            </button>
          </div>
        </div>
      </div>

      {/* BATTLE ROYALE VICTORY / ELIMINATED BANNER */}
      {hud.victoryState !== "playing" && (
        <div className="pointer-events-auto absolute inset-0 z-30 bg-slate-950/80 flex items-center justify-center p-4">
          <div className="tactical-panel tactical-chamfer max-w-md w-full p-6 text-center space-y-4">
            <div className="text-xs font-mono-tech tracking-widest text-amber-400">
              RAPPORT DE MISSION BATTLE ROYALE
            </div>
            <h2 className="font-display text-3xl font-bold text-white">
              {hud.victoryState === "victory" ? "VICTOIRE TOTALE !" : "ÉLIMINÉ AU COMBAT"}
            </h2>
            <p className="text-sm text-slate-300">
              {mapSpec.name} · {hud.kills} éliminations · Score {hud.score}
            </p>
            <button
              type="button"
              onClick={onExitMatch}
              className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold tracking-wider cursor-pointer"
            >
              RETOUR AU QUARTIER GÉNÉRAL
            </button>
          </div>
        </div>
      )}

      {/* PAUSE OVERLAY */}
      {paused && hud.victoryState === "playing" && (
        <div className="pointer-events-auto absolute inset-0 z-30 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="tactical-panel tactical-chamfer max-w-sm w-full p-6 space-y-4 text-center">
            <h2 className="font-display text-2xl font-bold tracking-wider text-white">
              OPÉRATION EN PAUSE
            </h2>
            <p className="text-sm text-slate-300">
              {mapSpec.name} · {hud.kills} éliminations
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={onTogglePause}
                className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold tracking-wider cursor-pointer"
              >
                REPRENDRE LE COMBAT
              </button>
              <button
                type="button"
                onClick={onExitMatch}
                className="w-full py-3 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-display tracking-wider cursor-pointer"
              >
                QUITTER VERS LE QG
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
