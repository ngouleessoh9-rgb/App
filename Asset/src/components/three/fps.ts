export type QualityLevel = "low" | "medium" | "high";

export type MatchMode = "multiplayer" | "classic" | "battle_royale";

export type GameScreen =
  | "intro"
  | "lobby"
  | "armory"
  | "operators"
  | "match"
  | "leaderboard"
  | "settings"
  | "assets";

export type MapId =
  | "military_base"
  | "abandoned_city"
  | "industrial_zone"
  | "military_desert"
  | "village"
  | "port_zone"
  | "urban_complex";

export type WeaponCategory =
  | "ASSAULT_RIFLES"
  | "SNIPERS"
  | "PISTOLS"
  | "SHOTGUNS"
  | "SMG";

export type WeaponFinishId =
  | "factory_steel"
  | "brushed_titanium"
  | "tactical_matte"
  | "desert_tan"
  | "obsidian_carbon";

export type AttachmentSlot = "scope" | "muzzle" | "grip";

export interface WeaponAttachments {
  scope: boolean;
  muzzle: boolean;
  grip: boolean;
}

export interface WeaponSpec {
  id: string;
  name: string;
  faction: "East" | "West";
  category: WeaponCategory;
  glbPath: string;
  fireSoundPath: string;
  damage: number;
  fireRateRpm: number;
  magSize: number;
  reserveAmmo: number;
  reloadTimeSec: number;
  recoilKick: number;
  spreadRad: number;
  rangeMeters: number;
  pelletCount?: number;
  zoomFov?: number;
}

export interface OperatorSpec {
  id: string;
  name: string;
  callsign: string;
  role: string;
  glbPath: string;
  scale: number;
  animations: string[];
  accentColor: string;
  armorRating: number;
  speedBonus: number;
  supportsGasMask: boolean;
}

export interface MapSpec {
  id: MapId;
  name: string;
  subtitle: string;
  biome: string;
  hdriPath: string;
  groundTextureDir: string;
  groundTexturePrefix: string;
  wallTextureDir: string;
  wallTexturePrefix: string;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  sunColor: number;
  sunIntensity: number;
  ambientSky: number;
  ambientGround: number;
  waterLevel?: number;
}

export interface QualityProfileConfig {
  id: QualityLevel;
  label: string;
  description: string;
  maxPixelRatio: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  anisotropy: number;
  envMapIntensity: number;
  maxParticles: number;
  drawDistance: number;
  lodDistanceScale: number;
  fogDistanceScale: number;
  propDensity: number;
}

export interface BattleRoyaleZoneState {
  phase: number;
  totalPhases: number;
  centerX: number;
  centerZ: number;
  currentRadius: number;
  targetRadius: number;
  nextCenterX: number;
  nextCenterZ: number;
  phaseTimeRemainingSec: number;
  stormDps: number;
  aiReason: string;
}

export interface LootDropItem {
  id: string;
  kind: "medkit" | "armor" | "ammo" | "supply";
  x: number;
  z: number;
  collected: boolean;
}

export interface RemoteActorSnapshot {
  id: string;
  callsign: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  stance: "standing" | "crouching" | "sliding" | "sprinting";
  weaponId: string;
  operatorId: string;
  hp: number;
  armor: number;
  alive: boolean;
  kills: number;
  isBot: boolean;
}

export interface KillFeedItem {
  id: string;
  killer: string;
  victim: string;
  weapon: string;
  timestamp: number;
}

export interface MatchHudState {
  health: number;
  maxHealth: number;
  armor: number;
  maxArmor: number;
  ammoInMag: number;
  ammoReserve: number;
  isReloading: boolean;
  isInspecting: boolean;
  stance: "standing" | "crouching" | "sliding" | "sprinting";
  isAiming: boolean;
  kills: number;
  deaths: number;
  score: number;
  wave: number;
  hitmarkerActive: boolean;
  pointerLocked: boolean;
  playerPos: { x: number; z: number; yaw: number };
  enemies: Array<{ x: number; z: number; alive: boolean; isHuman?: boolean }>;
  matchElapsedSec: number;
  pingMs: number;
  serverConnected: boolean;
  connectedHumans: number;
  aliveSurvivors: number;
  totalSurvivors: number;
  zone?: BattleRoyaleZoneState;
  aiArenaReason?: string;
  killFeed: KillFeedItem[];
  victoryState: "playing" | "victory" | "eliminated";
}
