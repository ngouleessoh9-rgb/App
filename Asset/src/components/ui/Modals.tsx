import { useEffect, useState } from "react";
import { AUDIO_ASSETS, HUD_CROSSHAIRS } from "../../engine/assetCatalog";
import {
  getConfiguredGithubAssetsUrl,
  normalizeGithubAssetsUrl,
  setConfiguredGithubAssetsUrl,
} from "../../engine/assetResolver";
import { soundEngine } from "../../engine/audioManager";
import { resolveServerHttpBase } from "../../engine/multiplayerClient";
import { QUALITY_PROFILES } from "../../engine/qualityProfiles";
import type { QualityLevel } from "../../types/fps";

interface ModalHeaderProps {
  title: string;
  subtitle: string;
  onClose: () => void;
}

function ModalHeader({ title, subtitle, onClose }: ModalHeaderProps) {
  return (
    <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700/70">
      <div>
        <h2 className="font-display text-xl font-bold tracking-wider text-white">
          {title}
        </h2>
        <p className="text-xs text-slate-400">{subtitle}</p>
      </div>
      <button
        type="button"
        onClick={() => {
          soundEngine.play(AUDIO_ASSETS.uiBack, 0.7);
          onClose();
        }}
        className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-display text-white cursor-pointer"
      >
        FERMER
      </button>
    </div>
  );
}

const LEADERBOARD_ROWS = [
  { rank: 1, callsign: "GHOST-ACTUAL", kd: "3.42", kills: 14820, tier: "LÉGENDE" },
  { rank: 2, callsign: "VIPER-ALPHA", kd: "2.98", kills: 12190, tier: "MAÎTRE" },
  { rank: 3, callsign: "KESTREL-07", kd: "2.71", kills: 10945, tier: "MAÎTRE" },
  { rank: 4, callsign: "CMDR. VANGUARD", kd: "2.45", kills: 8640, tier: "PRO V", isPlayer: true },
  { rank: 5, callsign: "VALKYRIE-02", kd: "2.18", kills: 7820, tier: "PRO IV" },
  { rank: 6, callsign: "ATLAS-RECON", kd: "1.94", kills: 6410, tier: "ÉLITE" },
];

export function LeaderboardModal({
  playerKills,
  onClose,
}: {
  playerKills: number;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-40 bg-slate-950/80 flex items-center justify-center p-4">
      <div className="tactical-panel tactical-chamfer max-w-2xl w-full overflow-hidden">
        <ModalHeader
          title="CLASSEMENT TACTIQUE"
          subtitle="Saison Opérationnelle Vanguard · Classement Mondial"
          onClose={onClose}
        />
        <div className="p-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700 text-[11px] font-display text-amber-400">
                <th className="py-2 px-3">#</th>
                <th className="py-2 px-3">OPÉRATEUR</th>
                <th className="py-2 px-3">DIVISION</th>
                <th className="py-2 px-3">RATIO K/D</th>
                <th className="py-2 px-3 text-right">ÉLIMINATIONS</th>
              </tr>
            </thead>
            <tbody>
              {LEADERBOARD_ROWS.map((r) => (
                <tr
                  key={r.callsign}
                  className={`border-b border-slate-800/80 ${
                    r.isPlayer ? "bg-amber-500/10 text-white" : "text-slate-300"
                  }`}
                >
                  <td className="py-2.5 px-3 font-mono-tech font-bold text-amber-400">
                    {r.rank}
                  </td>
                  <td className="py-2.5 px-3 font-display font-semibold">
                    {r.callsign}{" "}
                    {r.isPlayer && <span className="text-[10px] text-amber-300">(VOUS)</span>}
                  </td>
                  <td className="py-2.5 px-3 text-xs font-mono-tech">{r.tier}</td>
                  <td className="py-2.5 px-3 font-mono-tech">{r.kd}</td>
                  <td className="py-2.5 px-3 font-mono-tech text-right">
                    {(r.isPlayer ? r.kills + playerKills : r.kills).toLocaleString("fr-FR")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function SettingsModal({
  qualityLevel,
  volume,
  crosshairIdx,
  onChangeQuality,
  onChangeVolume,
  onChangeCrosshair,
  onClose,
}: {
  qualityLevel: QualityLevel;
  volume: number;
  crosshairIdx: number;
  onChangeQuality: (q: QualityLevel) => void;
  onChangeVolume: (v: number) => void;
  onChangeCrosshair: (idx: number) => void;
  onClose: () => void;
}) {
  const [serverUrl, setServerUrl] = useState<string>(() => resolveServerHttpBase());
  const [savedNotice, setSavedNotice] = useState(false);

  const [githubInput, setGithubInput] = useState<string>(() =>
    getConfiguredGithubAssetsUrl()
  );
  const [githubStatus, setGithubStatus] = useState<{
    kind: "idle" | "testing" | "ok" | "error";
    message: string;
  }>({ kind: "idle", message: "" });
  const [localAssetsMb, setLocalAssetsMb] = useState<number | null>(null);

  useEffect(() => {
    fetch(`${resolveServerHttpBase()}/api/config/github-assets`)
      .then((r) => r.json())
      .then((d) => {
        if (typeof d?.localAssetsMb === "number") setLocalAssetsMb(d.localAssetsMb);
        if (!githubInput && typeof d?.baseUrl === "string" && d.baseUrl) {
          setGithubInput(d.baseUrl);
        }
      })
      .catch(() => {});
  }, []);

  const saveServerUrl = () => {
    window.localStorage.setItem("vanguard_server_url", serverUrl.trim());
    soundEngine.play(AUDIO_ASSETS.uiConfirm, 0.75);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const testAndActivateGithub = async () => {
    const trimmed = githubInput.trim();
    if (!trimmed) {
      setConfiguredGithubAssetsUrl("");
      await fetch(`${resolveServerHttpBase()}/api/config/github-assets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: "" }),
      }).catch(() => {});
      setGithubStatus({
        kind: "ok",
        message: "Stockage GitHub désactivé — chargement local actif.",
      });
      return;
    }

    setGithubStatus({ kind: "testing", message: "Vérification GitHub CDN en cours..." });
    const normalized = normalizeGithubAssetsUrl(trimmed);
    try {
      const res = await fetch(`${resolveServerHttpBase()}/api/config/github-assets/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: normalized }),
      });
      const data = await res.json();
      if (data.ok) {
        const finalBase = data.normalizedBaseUrl || normalized;
        setConfiguredGithubAssetsUrl(finalBase);
        setGithubInput(finalBase);
        await fetch(`${resolveServerHttpBase()}/api/config/github-assets`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ baseUrl: finalBase }),
        }).catch(() => {});
        soundEngine.play(AUDIO_ASSETS.uiConfirm, 0.8);
        setGithubStatus({
          kind: "ok",
          message: `Connecté (HTTP ${data.status}) : ressources 3D prêtes depuis GitHub CDN !`,
        });
      } else {
        setGithubStatus({
          kind: "error",
          message: `Dépôt joint mais fichiers absents (HTTP ${data.status || "?"} sur ${data.testedUrl}). Décompressez le Pack GitHub Assets dans ce dossier sur GitHub (actuellement vide ou sans WEAPONS/).`,
        });
      }
    } catch {
      setGithubStatus({
        kind: "error",
        message: "Impossible de contacter l'API de test serveur.",
      });
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-slate-950/80 flex items-center justify-center p-4">
      <div className="tactical-panel tactical-chamfer max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        <ModalHeader
          title="PARAMÈTRES, RÉSEAU APK & GITHUB ASSETS"
          subtitle="Profils GPU Android, Serveur Multijoueur/BR IA & Stockage Ressources GitHub"
          onClose={onClose}
        />

        <div className="p-5 space-y-5 overflow-y-auto">
          <div>
            <div className="text-xs font-display tracking-widest text-amber-400 mb-2">
              PROFIL GRAPHIQUE ANDROID (PHASE 8)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(["low", "medium", "high"] as QualityLevel[]).map((ql) => {
                const cfg = QUALITY_PROFILES[ql];
                const active = ql === qualityLevel;
                return (
                  <button
                    key={ql}
                    type="button"
                    onClick={() => {
                      soundEngine.play(AUDIO_ASSETS.uiConfirm, 0.75);
                      onChangeQuality(ql);
                    }}
                    className={`p-3 text-left border transition cursor-pointer ${
                      active
                        ? "bg-amber-500/15 border-amber-400"
                        : "bg-slate-900/75 border-slate-700 hover:border-slate-500"
                    }`}
                  >
                    <div className="font-display font-bold text-base text-white">
                      {cfg.label}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                      {cfg.description}
                    </p>
                    <div className="mt-2 text-[10px] font-mono-tech text-sky-300">
                      DPR {cfg.maxPixelRatio}x · Ombres{" "}
                      {cfg.shadowsEnabled ? `${cfg.shadowMapSize}px` : "OFF"} · VFX{" "}
                      {cfg.maxParticles}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* APK Server Endpoint & Export */}
          <div className="p-3.5 bg-slate-900/80 border border-slate-700 space-y-2.5">
            <div className="text-xs font-display tracking-widest text-sky-300">
              CONNEXION SERVEUR MULTIJOUEUR / BATTLE ROYALE IA (APK)
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                placeholder="https://votre-serveur.run.app"
                className="flex-1 bg-slate-950 border border-slate-700 px-3 py-2 text-xs font-mono-tech text-white"
              />
              <button
                type="button"
                onClick={saveServerUrl}
                className="px-4 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs cursor-pointer"
              >
                {savedNotice ? "ENREGISTRÉ !" : "APPLIQUER URL"}
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-400">
                Projet prêt pour GitHub Actions (récupère automatiquement les packs &lt; 20 Mo) :
              </span>
              <div className="flex flex-wrap gap-2">
                <a
                  href={`${resolveServerHttpBase()}/api/apk-project.zip`}
                  download="VANGUARD_OPS_APK_GITHUB_ACTION.zip"
                  className="px-3 py-1.5 bg-emerald-500/20 border border-emerald-400 text-emerald-300 text-xs font-display hover:bg-emerald-500/30"
                >
                  ZIP APK GITHUB ACTIONS (~96 Ko)
                </a>
                <a
                  href={`${resolveServerHttpBase()}/downloads`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 bg-sky-500/20 border border-sky-400 text-sky-300 text-xs font-display hover:bg-sky-500/30"
                >
                  OUVRIR /downloads ↗
                </a>
              </div>
            </div>
          </div>

          {/* GitHub Account Asset Storage & Remote Auto-Download */}
          <div className="p-3.5 bg-slate-900/80 border border-amber-500/40 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-display tracking-widest text-amber-400">
                STOCKAGE RESSOURCES GITHUB (TÉLÉCHARGEMENT DIRECT)
              </div>
              {localAssetsMb !== null && (
                <span className="text-[10px] font-mono-tech text-emerald-300">
                  Local : {localAssetsMb} Mo / 250 Mo max
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              Saisissez <span className="text-slate-200 font-mono-tech">votre-compte/vanguard-game-assets</span> ou une URL CDN GitHub pour héberger/télécharger les modèles 3D et audio directement depuis votre compte GitHub.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={githubInput}
                onChange={(e) => setGithubInput(e.target.value)}
                placeholder="moncompte/vanguard-game-assets"
                className="flex-1 bg-slate-950 border border-slate-700 px-3 py-2 text-xs font-mono-tech text-white"
              />
              <button
                type="button"
                onClick={testAndActivateGithub}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs cursor-pointer"
              >
                TESTER &amp; ACTIVER
              </button>
            </div>
            {githubStatus.message && (
              <div
                className={`text-[11px] font-mono-tech ${
                  githubStatus.kind === "ok"
                    ? "text-emerald-300"
                    : githubStatus.kind === "error"
                      ? "text-red-400"
                      : "text-amber-300"
                }`}
              >
                {githubStatus.message}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-400">
                Téléchargez les 14 packs (&lt; 20 Mo chacun) sur le portail serveur :
              </span>
              <a
                href={`${resolveServerHttpBase()}/downloads`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 bg-amber-500/20 border border-amber-400 text-amber-300 text-xs font-display hover:bg-amber-500/30"
              >
                PORTAIL DES 14 PACKS (&lt; 20 Mo) ↗
              </a>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-display">
              <span className="text-amber-400 tracking-widest">VOLUME AUDIO PRINCIPAL</span>
              <span className="font-mono-tech text-white">{Math.round(volume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => onChangeVolume(Number(e.target.value))}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>

          <div>
            <div className="text-xs font-display tracking-widest text-amber-400 mb-2">
              RÉTICULE TACTIQUE HUD
            </div>
            <div className="flex flex-wrap gap-2.5">
              {HUD_CROSSHAIRS.map((src, idx) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => {
                    soundEngine.play(AUDIO_ASSETS.uiClick, 0.7);
                    onChangeCrosshair(idx);
                  }}
                  className={`w-14 h-14 flex items-center justify-center border bg-slate-900 cursor-pointer ${
                    crosshairIdx === idx
                      ? "border-amber-400 bg-amber-500/20"
                      : "border-slate-700"
                  }`}
                >
                  <img src={src} alt={`Crosshair ${idx + 1}`} className="w-8 h-8" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ManifestResponse {
  totalFiles: number;
  totalBytes: number;
  categories: Record<string, { files: number; bytes: number }>;
  entries: Array<{
    path: string;
    category: string;
    size: number;
    ext: string;
    validHeader: boolean;
  }>;
}

const ENV_SUBPACKS = [
  "ENV_BUILDINGS",
  "ENV_MILITARY_BASES",
  "ENV_ROADS",
  "ENV_SKYBOXES",
  "ENV_TERRAIN",
  "ENV_URBAN_AREAS",
  "ENV_VEGETATION",
];

export function AssetAuditModal({ onClose }: { onClose: () => void }) {
  const [data, setData] = useState<ManifestResponse | null>(null);
  const [filterCat, setFilterCat] = useState<string>("ALL");
  const [search, setSearch] = useState<string>("");
  const [copiedLabel, setCopiedLabel] = useState<string>("");

  const base = resolveServerHttpBase();

  useEffect(() => {
    fetch(`${base}/api/assets/manifest`)
      .then((r) => r.json())
      .then(setData)
      .catch(() => {});
  }, [base]);

  const invalidCount = data
    ? data.entries.filter((e) => !e.validHeader).length
    : 0;

  const visibleEntries = data
    ? data.entries
        .filter((e) => (filterCat === "ALL" ? true : e.category === filterCat))
        .filter((e) =>
          search.trim()
            ? e.path.toLowerCase().includes(search.trim().toLowerCase())
            : true
        )
        .slice(0, 120)
    : [];

  const copyShareUrl = (label: string, url: string) => {
    const abs = url.startsWith("http") ? url : `${window.location.origin}${url}`;
    navigator.clipboard?.writeText(abs).catch(() => {});
    setCopiedLabel(label);
    window.setTimeout(() => setCopiedLabel(""), 2000);
  };

  return (
    <div className="fixed inset-0 z-40 bg-slate-950/85 flex items-center justify-center p-4">
      <div className="tactical-panel tactical-chamfer max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <ModalHeader
          title="PARTAGE SERVEUR & FICHIERS GAME_ASSETS/"
          subtitle="Téléchargement direct depuis le serveur partagé : ZIP APK, Packs GitHub (< 23 Mo) et fichiers individuels"
          onClose={onClose}
        />

        {!data ? (
          <div className="p-8 text-center text-sm text-slate-300">
            Scan du dossier GAME_ASSETS/ en cours...
          </div>
        ) : (
          <div className="p-4 flex flex-col gap-3 overflow-y-auto">
            {/* Direct Server Download & Share Portal */}
            <div className="bg-slate-900/90 border border-sky-500/40 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-display tracking-widest text-sky-300">
                  TÉLÉCHARGEMENTS DIRECTS SUR CE SERVEUR
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyShareUrl("PORTAIL", `${base}/downloads`)}
                    className="px-2.5 py-1 bg-slate-800 border border-slate-600 text-[11px] font-mono-tech text-slate-200 hover:border-sky-400 cursor-pointer"
                  >
                    {copiedLabel === "PORTAIL" ? "LIEN COPIÉ !" : "COPIER LIEN /downloads"}
                  </button>
                  <a
                    href={`${base}/downloads`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 bg-sky-500/20 border border-sky-400 text-[11px] font-mono-tech text-sky-300 hover:bg-sky-500/30"
                  >
                    OUVRIR /downloads ↗
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <a
                  href={`${base}/api/apk-project.zip`}
                  download="VANGUARD_OPS_APK_GITHUB_ACTION.zip"
                  className="px-3 py-2 bg-emerald-500/15 border border-emerald-400/70 text-xs font-display text-emerald-200 hover:bg-emerald-500/25 flex items-center justify-between"
                >
                  <span>ZIP APK GITHUB ACTIONS (~96 Ko)</span>
                  <span>⬇</span>
                </a>
                <a
                  href={`${base}/api/assets-pack/GITHUB_WORKFLOW.zip`}
                  download="VANGUARD_GITHUB_WORKFLOW.zip"
                  className="px-3 py-2 bg-amber-500/15 border border-amber-400/70 text-xs font-display text-amber-200 hover:bg-amber-500/25 flex items-center justify-between"
                >
                  <span>WORKFLOW GITHUB SEUL (~2 Ko)</span>
                  <span>⬇</span>
                </a>
              </div>

              <div>
                <div className="text-[10px] font-mono-tech text-slate-400 mb-1.5">
                  PACKS DÉCOUPÉS PAR CATÉGORIE (&lt; 23 Mo chacun pour envoi facile sur GitHub / mobile) :
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[...Object.keys(data.categories).filter((c) => c !== "ENVIRONMENTS"), ...ENV_SUBPACKS].map(
                    (packKey) => (
                      <a
                        key={packKey}
                        href={`${base}/api/assets-pack/${packKey}.zip`}
                        download={`VANGUARD_ASSETS_${packKey}.zip`}
                        className="px-2 py-1 bg-slate-950 border border-slate-700 hover:border-amber-400 text-[10px] font-mono-tech text-amber-300"
                      >
                        ⬇ {packKey}.zip
                      </a>
                    )
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-tech">
              <div className="bg-slate-900/90 border border-slate-700 p-2.5">
                <div className="text-slate-400">FICHIERS VÉRIFIÉS</div>
                <div className="text-lg font-bold text-white">{data.totalFiles}</div>
              </div>
              <div className="bg-slate-900/90 border border-slate-700 p-2.5">
                <div className="text-slate-400">TAILLE TOTALE</div>
                <div className="text-lg font-bold text-amber-400">
                  {(data.totalBytes / 1024 / 1024).toFixed(2)} MB
                </div>
              </div>
              <div className="bg-slate-900/90 border border-slate-700 p-2.5">
                <div className="text-slate-400">DOSSIERS ACTIFS</div>
                <div className="text-lg font-bold text-sky-300">
                  {Object.keys(data.categories).length}
                </div>
              </div>
              <div className="bg-slate-900/90 border border-slate-700 p-2.5">
                <div className="text-slate-400">EN-TÊTES INVALIDES</div>
                <div className="text-lg font-bold text-emerald-400">{invalidCount}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {["ALL", ...Object.keys(data.categories)].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilterCat(cat)}
                  className={`px-2.5 py-1 text-[11px] font-mono-tech border cursor-pointer ${
                    filterCat === cat
                      ? "bg-amber-500 text-slate-950 border-amber-400 font-bold"
                      : "bg-slate-900 text-slate-300 border-slate-700"
                  }`}
                >
                  {cat} {cat !== "ALL" && `(${data.categories[cat]?.files ?? 0})`}
                </button>
              ))}
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un fichier..."
                className="ml-auto bg-slate-950 border border-slate-700 px-2.5 py-1 text-[11px] font-mono-tech text-white min-w-[180px]"
              />
            </div>

            <div className="overflow-y-auto border border-slate-800 bg-slate-950/70 max-h-60 text-xs font-mono-tech">
              {visibleEntries.map((entry) => (
                <div
                  key={entry.path}
                  className="flex items-center justify-between px-3 py-1.5 border-b border-slate-900 gap-2"
                >
                  <span className="truncate text-slate-200 max-w-[60%]">
                    {entry.path}
                  </span>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-slate-400">
                      {(entry.size / 1024).toFixed(1)} KB
                    </span>
                    <span
                      className={
                        entry.validHeader ? "text-emerald-400" : "text-red-400"
                      }
                    >
                      {entry.validHeader ? "VALIDE" : "INVALIDE"}
                    </span>
                    <a
                      href={`${base}/api/download-asset?path=${encodeURIComponent(entry.path)}`}
                      download
                      className="px-2 py-0.5 bg-sky-500/20 border border-sky-400/50 text-sky-300 hover:bg-sky-500/30"
                    >
                      ⬇
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
