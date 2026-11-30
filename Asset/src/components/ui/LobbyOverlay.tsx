import { useEffect, useState } from "react";
import {
  AUDIO_ASSETS,
  MAP_CATALOG,
  OPERATOR_CATALOG,
  WEAPON_CATALOG,
} from "../../engine/assetCatalog";
import { soundEngine } from "../../engine/audioManager";
import { resolveServerHttpBase } from "../../engine/multiplayerClient";
import type { GameScreen, MapId, MatchMode, QualityLevel } from "../../types/fps";

interface LobbyOverlayProps {
  selectedMapId: MapId;
  selectedOperatorId: string;
  primaryWeaponId: string;
  qualityLevel: QualityLevel;
  credits: number;
  vanguardPoints: number;
  onSelectMap: (id: MapId) => void;
  onLaunchMatch: (mode: MatchMode) => void;
  onNavigate: (screen: GameScreen) => void;
}

const NOTIFICATIONS = [
  {
    id: "n1",
    title: "Serveur WebSocket Live Actif",
    detail: "Multijoueur temps réel 20Hz + Battle Royale administré par IA prêt pour web et APK.",
  },
  {
    id: "n2",
    title: "Compilation APK GitHub Actions",
    detail: "Téléchargez l'archive .ZIP prête à compiler votre APK Android sur GitHub.",
  },
  {
    id: "n3",
    title: "Visée ADS & Inspection CODM",
    detail: "Animations tactiques de visée, sprint, glissade et inspection d'arme activées.",
  },
];

export function LobbyOverlay({
  selectedMapId,
  selectedOperatorId,
  primaryWeaponId,
  qualityLevel,
  credits,
  vanguardPoints,
  onSelectMap,
  onLaunchMatch,
  onNavigate,
}: LobbyOverlayProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [mapDrawerOpen, setMapDrawerOpen] = useState(false);
  const [aiDirectorInfo, setAiDirectorInfo] = useState<{
    mapId: MapId;
    reason: string;
  } | null>(null);

  useEffect(() => {
    const base = resolveServerHttpBase();
    fetch(`${base}/api/br/ai-director`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.recommendation) {
          setAiDirectorInfo({
            mapId: d.recommendation.mapId,
            reason: d.recommendation.reason,
          });
        }
      })
      .catch(() => {});
  }, []);

  const op =
    OPERATOR_CATALOG.find((o) => o.id === selectedOperatorId) ?? OPERATOR_CATALOG[0];
  const wpn =
    WEAPON_CATALOG.find((w) => w.id === primaryWeaponId) ?? WEAPON_CATALOG[0];
  const mapSpec = MAP_CATALOG.find((m) => m.id === selectedMapId) ?? MAP_CATALOG[0];
  const apkUrl = `${resolveServerHttpBase()}/api/apk-project.zip`;

  const clickNav = (screen: GameScreen) => {
    soundEngine.unlock();
    soundEngine.play(AUDIO_ASSETS.uiClick, 0.75);
    onNavigate(screen);
  };

  return (
    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-3 sm:p-6 z-10">
      {/* TOP BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="pointer-events-auto tactical-panel tactical-chamfer-sm px-4 py-2.5 flex items-center gap-3.5">
          <div className="w-10 h-10 bg-amber-500/20 border border-amber-400/60 flex items-center justify-center font-display font-bold text-amber-400 text-sm">
            NV.42
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display font-bold tracking-wider text-white text-sm sm:text-base">
                CMDR. VANGUARD
              </span>
              <span className="text-[10px] px-1.5 py-0.5 bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-mono-tech">
                SERVEUR LIVE
              </span>
            </div>
            <div className="text-xs text-slate-400">
              Opérateur : <span className="text-slate-200">{op.name}</span> · Qualité :{" "}
              <span className="text-amber-400 uppercase">{qualityLevel}</span>
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 sm:gap-3">
          <a
            href={apkUrl}
            download="VANGUARD_OPS_APK_GITHUB_ACTION.zip"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.play(AUDIO_ASSETS.uiConfirm, 0.8);
            }}
            className="tactical-panel px-3 py-2.5 min-h-[44px] flex items-center gap-2 text-xs font-display tracking-wider text-emerald-300 border-emerald-400/50 hover:bg-emerald-500/15 transition cursor-pointer"
          >
            PROJET APK (.ZIP)
          </a>

          <div className="tactical-panel px-3 py-2 flex items-center gap-2 font-mono-tech text-xs sm:text-sm">
            <img src="/GAME_ASSETS/UI/ICONS/medal1.png" alt="Crédits" className="w-4 h-4" />
            <span className="text-slate-200 font-bold">
              {credits.toLocaleString("fr-FR")}
            </span>
          </div>

          <div className="tactical-panel px-3 py-2 flex items-center gap-2 font-mono-tech text-xs sm:text-sm">
            <img src="/GAME_ASSETS/UI/ICONS/star.png" alt="Points" className="w-4 h-4" />
            <span className="text-amber-400 font-bold">
              {vanguardPoints.toLocaleString("fr-FR")}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.play(AUDIO_ASSETS.uiClick, 0.7);
              setNotifOpen((v) => !v);
            }}
            aria-label="Notifications"
            className="tactical-panel relative p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center hover:border-amber-400/70 transition cursor-pointer"
          >
            <img src="/GAME_ASSETS/UI/ICONS/exclamation.png" alt="" className="w-5 h-5" />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
          </button>

          <button
            type="button"
            onClick={() => clickNav("settings")}
            aria-label="Paramètres"
            className="tactical-panel px-3 py-2.5 min-h-[44px] flex items-center gap-2 text-xs font-display tracking-wider text-slate-100 hover:border-amber-400/70 transition cursor-pointer"
          >
            <img src="/GAME_ASSETS/UI/ICONS/gear.png" alt="" className="w-4 h-4" />
            <span className="hidden sm:inline">PARAMÈTRES</span>
          </button>
        </div>
      </div>

      {notifOpen && (
        <div className="pointer-events-auto self-end tactical-panel tactical-chamfer max-w-sm w-full p-4 space-y-2.5 mt-2">
          <div className="flex items-center justify-between border-b border-slate-700/70 pb-2">
            <span className="font-display text-xs tracking-widest text-amber-400">
              RAPPORTS TACTIQUES ({NOTIFICATIONS.length})
            </span>
            <button
              type="button"
              onClick={() => setNotifOpen(false)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              FERMER
            </button>
          </div>
          {NOTIFICATIONS.map((n) => (
            <div key={n.id} className="text-xs border-l-2 border-amber-500 pl-2.5 py-0.5">
              <div className="font-semibold text-white">{n.title}</div>
              <div className="text-slate-400">{n.detail}</div>
            </div>
          ))}
        </div>
      )}

      {/* MIDDLE / BOTTOM */}
      <div className="my-auto flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4">
        <div className="pointer-events-auto flex flex-col gap-2 w-full max-w-[270px]">
          <div className="mb-1">
            <div className="text-[11px] font-mono-tech tracking-[0.22em] text-amber-400 uppercase">
              UNITÉ OPÉRATIONNELLE 3D
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wider text-white">
              VANGUARD STRIKE
            </h1>
          </div>

          <button
            type="button"
            onClick={() => clickNav("armory")}
            className="tactical-panel tactical-chamfer-sm px-4 py-3 flex items-center justify-between text-left hover:border-amber-400/80 transition cursor-pointer group"
          >
            <div>
              <div className="font-display font-bold tracking-wider text-white group-hover:text-amber-300">
                ARMURERIE
              </div>
              <div className="text-[11px] text-slate-400 truncate max-w-[180px]">
                {wpn.name}
              </div>
            </div>
            <img src="/GAME_ASSETS/UI/ICONS/wrench.png" alt="" className="w-5 h-5 opacity-80" />
          </button>

          <button
            type="button"
            onClick={() => clickNav("operators")}
            className="tactical-panel tactical-chamfer-sm px-4 py-3 flex items-center justify-between text-left hover:border-amber-400/80 transition cursor-pointer group"
          >
            <div>
              <div className="font-display font-bold tracking-wider text-white group-hover:text-amber-300">
                OPÉRATEURS
              </div>
              <div className="text-[11px] text-slate-400">{op.name}</div>
            </div>
            <img src="/GAME_ASSETS/UI/ICONS/target.png" alt="" className="w-5 h-5 opacity-80" />
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => clickNav("leaderboard")}
              className="tactical-panel px-3 py-2.5 flex items-center gap-2 text-xs font-display tracking-wider text-slate-100 hover:border-amber-400/80 transition cursor-pointer"
            >
              <img src="/GAME_ASSETS/UI/ICONS/trophy.png" alt="" className="w-4 h-4 opacity-85" />
              CLASSEMENT
            </button>
            <button
              type="button"
              onClick={() => clickNav("assets")}
              className="tactical-panel px-3 py-2.5 flex items-center gap-2 text-xs font-display tracking-wider text-sky-300 hover:border-sky-400/80 transition cursor-pointer"
            >
              FICHIERS &amp; ZIP
            </button>
          </div>
        </div>

        {/* BOTTOM RIGHT: Map Selector + Battle Royale IA + Multiplayer + Classic */}
        <div className="pointer-events-auto flex flex-col items-stretch sm:items-end gap-2.5 w-full sm:w-auto">
          {aiDirectorInfo && (
            <div className="tactical-panel px-3.5 py-2 max-w-md border-l-2 border-amber-400 text-[11px] text-slate-300">
              {aiDirectorInfo.reason}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.play(AUDIO_ASSETS.uiClick, 0.7);
              setMapDrawerOpen(true);
            }}
            className="tactical-panel tactical-chamfer-sm px-4 py-2.5 flex items-center justify-between gap-4 hover:border-amber-400/75 transition cursor-pointer text-left"
          >
            <div>
              <div className="text-[10px] font-mono-tech text-amber-400 tracking-widest">
                CARTE MULTIJOUEUR · {mapSpec.biome.toUpperCase()}
              </div>
              <div className="font-display font-bold text-base text-white">
                {mapSpec.name}
              </div>
            </div>
            <span className="text-xs font-display text-sky-300 border border-sky-400/40 px-2 py-1">
              CHANGER (7)
            </span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.play(AUDIO_ASSETS.uiConfirm, 0.85);
                onLaunchMatch("classic");
              }}
              className="tactical-panel tactical-chamfer-sm px-4 py-3 border border-slate-500/60 hover:bg-slate-800/70 text-white font-display font-bold tracking-wider text-xs cursor-pointer transition"
            >
              PARTIE CLASSIQUE
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.play(AUDIO_ASSETS.uiConfirm, 0.9);
                onLaunchMatch("multiplayer");
              }}
              className="tactical-panel tactical-chamfer-sm px-4 py-3 border border-sky-400/70 hover:bg-sky-500/20 text-sky-100 font-display font-bold tracking-wider text-xs cursor-pointer transition"
            >
              MULTIJOUEUR LIVE
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.play(AUDIO_ASSETS.uiConfirm, 0.95);
                onLaunchMatch("battle_royale");
              }}
              className="tactical-chamfer-sm px-5 py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold tracking-wider text-xs shadow-[0_0_24px_rgba(245,158,11,0.45)] cursor-pointer transition"
            >
              BATTLE ROYALE IA
            </button>
          </div>
        </div>
      </div>

      {mapDrawerOpen && (
        <div className="pointer-events-auto fixed inset-0 z-40 bg-slate-950/80 flex items-center justify-center p-4">
          <div className="tactical-panel tactical-chamfer max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700/70">
              <div>
                <h2 className="font-display text-xl font-bold text-white tracking-wider">
                  SÉLECTION DE CARTE (7 THÉÂTRES)
                </h2>
                <p className="text-xs text-slate-400">
                  En Battle Royale IA, le serveur sélectionne automatiquement la meilleure arène
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMapDrawerOpen(false)}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs font-display text-white cursor-pointer"
              >
                FERMER
              </button>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 overflow-y-auto">
              {MAP_CATALOG.map((m) => {
                const active = m.id === selectedMapId;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      soundEngine.play(AUDIO_ASSETS.uiConfirm, 0.75);
                      onSelectMap(m.id);
                      setMapDrawerOpen(false);
                    }}
                    className={`p-3.5 text-left border transition cursor-pointer ${
                      active
                        ? "bg-amber-500/15 border-amber-400"
                        : "bg-slate-900/75 border-slate-700/80 hover:border-slate-500"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display font-bold text-base text-white">
                        {m.name}
                      </span>
                      <span className="text-[10px] font-mono-tech px-1.5 py-0.5 bg-slate-800 text-amber-300">
                        {m.biome}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{m.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
