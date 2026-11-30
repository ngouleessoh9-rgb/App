import { useRef, useState } from "react";
import { WEAPON_CATALOG } from "./engine/assetCatalog";
import { soundEngine } from "./engine/audioManager";
import { LobbyCanvas } from "./components/three/LobbyCanvas";
import { ArmoryCanvas } from "./components/three/ArmoryCanvas";
import { OperatorCanvas } from "./components/three/OperatorCanvas";
import { MatchCanvas, type TouchInputBridge } from "./components/three/MatchCanvas";
import { IntroCinematic } from "./components/ui/IntroCinematic";
import { LobbyOverlay } from "./components/ui/LobbyOverlay";
import { ArmoryOverlay } from "./components/ui/ArmoryOverlay";
import { OperatorsOverlay } from "./components/ui/OperatorsOverlay";
import { MatchHud } from "./components/hud/MatchHud";
import {
  AssetAuditModal,
  LeaderboardModal,
  SettingsModal,
} from "./components/ui/Modals";
import type {
  AttachmentSlot,
  GameScreen,
  MapId,
  MatchHudState,
  MatchMode,
  QualityLevel,
  WeaponAttachments,
  WeaponFinishId,
  WeaponSpec,
} from "./types/fps";

const INITIAL_HUD: MatchHudState = {
  health: 100,
  maxHealth: 100,
  armor: 100,
  maxArmor: 100,
  ammoInMag: 30,
  ammoReserve: 150,
  isReloading: false,
  isInspecting: false,
  stance: "standing",
  isAiming: false,
  kills: 0,
  deaths: 0,
  score: 0,
  wave: 1,
  hitmarkerActive: false,
  pointerLocked: false,
  playerPos: { x: 0, z: 26, yaw: 0 },
  enemies: [],
  matchElapsedSec: 0,
  pingMs: 0,
  serverConnected: false,
  connectedHumans: 1,
  aliveSurvivors: 9,
  totalSurvivors: 9,
  killFeed: [],
  victoryState: "playing",
};

export default function App() {
  const [screen, setScreen] = useState<GameScreen>("intro");
  const [matchMode, setMatchMode] = useState<MatchMode>("multiplayer");
  const [selectedMapId, setSelectedMapId] = useState<MapId>("military_base");
  const [activeMatchMapId, setActiveMatchMapId] = useState<MapId>("military_base");
  const [selectedOperatorId, setSelectedOperatorId] = useState<string>("vanguard_soldier");
  const [primaryWeaponId, setPrimaryWeaponId] = useState<string>("rifle_assault_west");
  const [secondaryWeaponId, setSecondaryWeaponId] = useState<string>("pistol_full_west");
  const [weaponFinish, setWeaponFinish] = useState<WeaponFinishId>("factory_steel");
  const [attachments, setAttachments] = useState<WeaponAttachments>({
    scope: true,
    muzzle: false,
    grip: true,
  });
  const [gasMaskEquipped, setGasMaskEquipped] = useState<boolean>(false);
  const [operatorPreviewAnim, setOperatorPreviewAnim] = useState<string>("Idle");

  const [qualityLevel, setQualityLevel] = useState<QualityLevel>("medium");
  const [volume, setVolume] = useState<number>(0.78);
  const [crosshairIdx, setCrosshairIdx] = useState<number>(0);

  const [autoInspect, setAutoInspect] = useState<boolean>(true);
  const [fireNonce, setFireNonce] = useState<number>(0);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const [matchPaused, setMatchPaused] = useState<boolean>(false);
  const [hudState, setHudState] = useState<MatchHudState>(INITIAL_HUD);
  const [activeMatchWeapon, setActiveMatchWeapon] = useState<WeaponSpec>(
    WEAPON_CATALOG[0]
  );
  const [careerKills, setCareerKills] = useState<number>(0);

  const touchRef = useRef<TouchInputBridge>({
    moveX: 0,
    moveY: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    firing: false,
    aiming: false,
    sprinting: false,
    requestJump: false,
    requestReload: false,
    requestCrouchToggle: false,
    requestSlide: false,
    requestSwap: false,
    requestInspect: false,
  });

  const handleToggleAttachment = (slot: AttachmentSlot) => {
    setAttachments((prev) => ({ ...prev, [slot]: !prev[slot] }));
  };

  const handleVolumeChange = (v: number) => {
    setVolume(v);
    soundEngine.volume = v;
  };

  const handleLaunchMatch = (mode: MatchMode) => {
    setMatchMode(mode);
    setActiveMatchMapId(selectedMapId);
    setMatchPaused(false);
    setHudState(INITIAL_HUD);
    setScreen("match");
  };

  const handleExitMatch = () => {
    setCareerKills((k) => k + hudState.kills);
    setMatchPaused(false);
    setScreen("lobby");
  };

  const showLobbyBg =
    screen === "lobby" ||
    screen === "leaderboard" ||
    screen === "settings" ||
    screen === "assets";

  return (
    <main className="relative w-full h-full overflow-hidden bg-slate-950">
      {screen === "intro" && (
        <IntroCinematic onComplete={() => setScreen("lobby")} />
      )}

      {showLobbyBg && (
        <LobbyCanvas
          operatorId={selectedOperatorId}
          weaponId={primaryWeaponId}
          weaponFinish={weaponFinish}
          attachments={attachments}
          gasMaskEquipped={gasMaskEquipped}
          mapId={selectedMapId}
          qualityLevel={qualityLevel}
        />
      )}

      {screen === "armory" && (
        <ArmoryCanvas
          weaponId={primaryWeaponId}
          finish={weaponFinish}
          attachments={attachments}
          qualityLevel={qualityLevel}
          autoInspect={autoInspect}
          fireTriggerNonce={fireNonce}
          reloadTriggerNonce={reloadNonce}
        />
      )}

      {screen === "operators" && (
        <OperatorCanvas
          operatorId={selectedOperatorId}
          weaponId={primaryWeaponId}
          weaponFinish={weaponFinish}
          gasMaskEquipped={gasMaskEquipped}
          previewAnim={operatorPreviewAnim}
          qualityLevel={qualityLevel}
        />
      )}

      {screen === "match" && (
        <MatchCanvas
          mapId={selectedMapId}
          mode={matchMode}
          operatorId={selectedOperatorId}
          primaryWeaponId={primaryWeaponId}
          secondaryWeaponId={secondaryWeaponId}
          weaponFinish={weaponFinish}
          attachments={attachments}
          qualityLevel={qualityLevel}
          paused={matchPaused}
          touchRef={touchRef}
          onHudUpdate={setHudState}
          onActiveWeaponChange={setActiveMatchWeapon}
          onAiMapResolved={(resolvedId) => setActiveMatchMapId(resolvedId)}
        />
      )}

      <div className="pointer-events-none absolute inset-0 scanlines opacity-40" />

      {showLobbyBg && (
        <LobbyOverlay
          selectedMapId={selectedMapId}
          selectedOperatorId={selectedOperatorId}
          primaryWeaponId={primaryWeaponId}
          qualityLevel={qualityLevel}
          credits={14850 + careerKills * 25}
          vanguardPoints={2400}
          onSelectMap={setSelectedMapId}
          onLaunchMatch={handleLaunchMatch}
          onNavigate={setScreen}
        />
      )}

      {screen === "armory" && (
        <ArmoryOverlay
          selectedWeaponId={primaryWeaponId}
          secondaryWeaponId={secondaryWeaponId}
          finish={weaponFinish}
          attachments={attachments}
          autoInspect={autoInspect}
          onSelectWeapon={setPrimaryWeaponId}
          onSelectSecondary={setSecondaryWeaponId}
          onSelectFinish={setWeaponFinish}
          onToggleAttachment={handleToggleAttachment}
          onToggleInspect={() => setAutoInspect((v) => !v)}
          onTestFire={() => setFireNonce((n) => n + 1)}
          onTestReload={() => setReloadNonce((n) => n + 1)}
          onBack={() => setScreen("lobby")}
        />
      )}

      {screen === "operators" && (
        <OperatorsOverlay
          selectedOperatorId={selectedOperatorId}
          gasMaskEquipped={gasMaskEquipped}
          previewAnim={operatorPreviewAnim}
          onSelectOperator={setSelectedOperatorId}
          onToggleGasMask={() => setGasMaskEquipped((v) => !v)}
          onSelectAnim={setOperatorPreviewAnim}
          onBack={() => setScreen("lobby")}
        />
      )}

      {screen === "match" && (
        <MatchHud
          hud={hudState}
          activeWeapon={activeMatchWeapon}
          mapId={activeMatchMapId}
          mode={matchMode}
          crosshairIdx={crosshairIdx}
          paused={matchPaused}
          touchRef={touchRef}
          onTogglePause={() => setMatchPaused((p) => !p)}
          onExitMatch={handleExitMatch}
        />
      )}

      {screen === "leaderboard" && (
        <LeaderboardModal
          playerKills={careerKills}
          onClose={() => setScreen("lobby")}
        />
      )}

      {screen === "settings" && (
        <SettingsModal
          qualityLevel={qualityLevel}
          volume={volume}
          crosshairIdx={crosshairIdx}
          onChangeQuality={setQualityLevel}
          onChangeVolume={handleVolumeChange}
          onChangeCrosshair={setCrosshairIdx}
          onClose={() => setScreen("lobby")}
        />
      )}

      {screen === "assets" && (
        <AssetAuditModal onClose={() => setScreen("lobby")} />
      )}
    </main>
  );
}
