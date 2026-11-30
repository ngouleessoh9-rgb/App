import express from "express";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { WebSocketServer, type WebSocket } from "ws";
import { createServer as createViteServer } from "vite";
import type {
  BattleRoyaleZoneState,
  KillFeedItem,
  LootDropItem,
  MapId,
  MatchMode,
  RemoteActorSnapshot,
} from "./src/types/fps";

const PORT = Number(process.env.PORT) || 3000;
const GAME_ASSETS_DIR = path.resolve(process.cwd(), "GAME_ASSETS");
const DIST_CLIENT_DIR = path.resolve(process.cwd(), "dist", "client");
const APK_ZIP_PATH = "/tmp/VANGUARD_OPS_APK_GITHUB_ACTION.zip";
const APK_SLIM_ZIP_PATH = "/tmp/VANGUARD_OPS_APK_SLIM.zip";
const GITHUB_PACK_ZIP_PATH = "/tmp/VANGUARD_GITHUB_ASSETS_PACK.zip";
const GITHUB_CONFIG_PATH = "/tmp/github_assets_config.json";
const GITHUB_ASSETS_CACHE_DIR = "/tmp/gh_assets_cache";

function normalizeGithubAssetsBase(input: string): string {
  const raw = String(input || "").trim().replace(/\/+$/, "");
  if (!raw) return "";
  const shortMatch = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:@([A-Za-z0-9_.-]+))?$/.exec(raw);
  if (shortMatch) {
    const [, user, repo, branch = "main"] = shortMatch;
    return `https://cdn.jsdelivr.net/gh/${user}/${repo}@${branch}/GAME_ASSETS`;
  }
  const ghWebMatch = /^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/(?:tree|upload|blob)\/([^/]+)(?:\/(.*))?)?\/?$/.exec(
    raw
  );
  if (ghWebMatch) {
    const [, user, repo, branch = "main", subPath = "GAME_ASSETS"] = ghWebMatch;
    const cleanSub = subPath.replace(/^\/+|\/+$/g, "") || "GAME_ASSETS";
    return `https://cdn.jsdelivr.net/gh/${user}/${repo}@${branch}/${cleanSub}`;
  }
  return raw;
}

function getGithubAssetsBaseUrl(): string {
  try {
    if (fs.existsSync(GITHUB_CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(GITHUB_CONFIG_PATH, "utf8"));
      if (parsed && typeof parsed.baseUrl === "string") {
        return normalizeGithubAssetsBase(parsed.baseUrl);
      }
    }
  } catch {
    // fallback to env
  }
  return normalizeGithubAssetsBase(process.env.GITHUB_ASSETS_BASE_URL || "");
}

function saveGithubAssetsBaseUrl(input: string): string {
  const normalized = normalizeGithubAssetsBase(input);
  if (!normalized) {
    if (fs.existsSync(GITHUB_CONFIG_PATH)) fs.unlinkSync(GITHUB_CONFIG_PATH);
    return "";
  }
  fs.writeFileSync(
    GITHUB_CONFIG_PATH,
    JSON.stringify({ baseUrl: normalized, updatedAt: Date.now() }, null, 2),
    "utf8"
  );
  return normalized;
}

function contentTypeForExt(ext: string): string {
  switch (ext) {
    case ".glb":
      return "model/gltf-binary";
    case ".gltf":
      return "model/gltf+json";
    case ".hdr":
      return "application/octet-stream";
    case ".ogg":
      return "audio/ogg";
    case ".mp3":
      return "audio/mpeg";
    case ".wav":
      return "audio/wav";
    case ".mp4":
      return "video/mp4";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".ttf":
      return "font/ttf";
    case ".woff2":
      return "font/woff2";
    case ".json":
      return "application/json";
    default:
      return "application/octet-stream";
  }
}

interface AssetEntry {
  path: string;
  category: string;
  size: number;
  ext: string;
  validHeader: boolean;
}

function verifyHeader(filePath: string, ext: string): boolean {
  try {
    const fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    fs.closeSync(fd);
    if (bytesRead < 4) return false;
    if (ext === ".glb") return buf.subarray(0, 4).toString("ascii") === "glTF";
    if (ext === ".png")
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    if (ext === ".jpg" || ext === ".jpeg") return buf[0] === 0xff && buf[1] === 0xd8;
    if (ext === ".ogg") return buf.subarray(0, 4).toString("ascii") === "OggS";
    if (ext === ".wav") return buf.subarray(0, 4).toString("ascii") === "RIFF";
    if (ext === ".hdr") return buf.subarray(0, 2).toString("ascii") === "#?";
    if (ext === ".mp4") return buf.subarray(4, 8).toString("ascii") === "ftyp";
    return true;
  } catch {
    return false;
  }
}

function scanAssets() {
  const categories: Record<string, { files: number; bytes: number }> = {};
  const entries: AssetEntry[] = [];
  let totalFiles = 0;
  let totalBytes = 0;

  if (!fs.existsSync(GAME_ASSETS_DIR)) {
    return { totalFiles, totalBytes, categories, entries };
  }

  function walk(dir: string) {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) walk(full);
      else if (item.isFile()) {
        const st = fs.statSync(full);
        const rel = path.relative(GAME_ASSETS_DIR, full).replace(/\\/g, "/");
        const topCat = rel.split("/")[0] || "ROOT";
        const ext = path.extname(item.name).toLowerCase();
        if (!categories[topCat]) categories[topCat] = { files: 0, bytes: 0 };
        categories[topCat].files += 1;
        categories[topCat].bytes += st.size;
        totalFiles += 1;
        totalBytes += st.size;
        entries.push({
          path: `/GAME_ASSETS/${rel}`,
          category: topCat,
          size: st.size,
          ext,
          validHeader: verifyHeader(full, ext),
        });
      }
    }
  }

  walk(GAME_ASSETS_DIR);
  return { totalFiles, totalBytes, categories, entries };
}

// =====================================================================
// IA DIRECTEUR DE BATTLE ROYALE : Sélection automatique d'arène
// & gestion temps réel de la zone rétrécissante + ravitaillement
// =====================================================================
interface ArenaProfile {
  id: MapId;
  name: string;
  coverScore: number;
  verticality: number;
  visibility: number;
  idealPlayers: number;
  tacticalSummary: string;
}

const ARENA_PROFILES: ArenaProfile[] = [
  {
    id: "industrial_zone",
    name: "Zone Industrielle",
    coverScore: 0.92,
    verticality: 0.88,
    visibility: 0.72,
    idealPlayers: 12,
    tacticalSummary:
      "IA Directeur : Zone Industrielle choisie (couvertures lourdes, silos et lignes de tir moyennes optimales).",
  },
  {
    id: "military_base",
    name: "Base Militaire",
    coverScore: 0.86,
    verticality: 0.75,
    visibility: 0.84,
    idealPlayers: 10,
    tacticalSummary:
      "IA Directeur : Base Militaire sélectionnée (hangars, conteneurs blindés et miradors tactiques).",
  },
  {
    id: "urban_complex",
    name: "Complexe Urbain",
    coverScore: 0.94,
    verticality: 0.95,
    visibility: 0.68,
    idealPlayers: 14,
    tacticalSummary:
      "IA Directeur : Complexe Urbain activé (haute densité architecturale, ponts et combat vertical).",
  },
  {
    id: "port_zone",
    name: "Zone Portuaire",
    coverScore: 0.82,
    verticality: 0.65,
    visibility: 0.86,
    idealPlayers: 10,
    tacticalSummary:
      "IA Directeur : Zone Portuaire sélectionnée (quais maritimes, conteneurs et flancs côtiers).",
  },
  {
    id: "abandoned_city",
    name: "Ville Abandonnée",
    coverScore: 0.85,
    verticality: 0.72,
    visibility: 0.76,
    idealPlayers: 8,
    tacticalSummary:
      "IA Directeur : Ville Abandonnée choisie (embuscades urbaines et couverts asymétriques).",
  },
  {
    id: "military_desert",
    name: "Désert Militaire",
    coverScore: 0.68,
    verticality: 0.55,
    visibility: 0.95,
    idealPlayers: 8,
    tacticalSummary:
      "IA Directeur : Désert Militaire sélectionné (longues lignes de vue sniper et rotations rapides).",
  },
  {
    id: "village",
    name: "Village",
    coverScore: 0.78,
    verticality: 0.6,
    visibility: 0.8,
    idealPlayers: 8,
    tacticalSummary:
      "IA Directeur : Village sélectionné (maisons modulaires, végétation dense et rotations furtives).",
  },
];

class BattleRoyaleAIDirector {
  private recentMaps: MapId[] = [];
  public lastSelection: { mapId: MapId; reason: string; score: number; updatedAt: number };

  constructor() {
    this.lastSelection = this.selectOptimalArena(8);
  }

  public selectOptimalArena(activePlayers: number) {
    let best = ARENA_PROFILES[0];
    let bestScore = -Infinity;

    for (const arena of ARENA_PROFILES) {
      const playerFit = 1 - Math.abs(arena.idealPlayers - Math.max(4, activePlayers)) / 14;
      const noveltyPenalty = this.recentMaps.includes(arena.id) ? -0.35 : 0.18;
      const tacticalScore =
        arena.coverScore * 0.35 +
        arena.verticality * 0.25 +
        playerFit * 0.3 +
        noveltyPenalty +
        Math.random() * 0.14;

      if (tacticalScore > bestScore) {
        bestScore = tacticalScore;
        best = arena;
      }
    }

    this.recentMaps.push(best.id);
    if (this.recentMaps.length > 3) this.recentMaps.shift();

    this.lastSelection = {
      mapId: best.id,
      reason: best.tacticalSummary,
      score: Number(bestScore.toFixed(3)),
      updatedAt: Date.now(),
    };
    return this.lastSelection;
  }
}

const aiDirector = new BattleRoyaleAIDirector();

interface RoomActor extends RemoteActorSnapshot {
  ws: WebSocket | null;
  lastFireTs: number;
  respawnTimer: number;
}

interface GameRoom {
  id: string;
  mode: MatchMode;
  mapId: MapId;
  aiReason: string;
  actors: Map<string, RoomActor>;
  loot: LootDropItem[];
  zone?: BattleRoyaleZoneState;
  winnerId: string | null;
  resetTimer: number;
}

const rooms = new Map<string, GameRoom>();

const BOT_SPAWNS: Array<[number, number]> = [
  [-22, -20],
  [22, -20],
  [0, -28],
  [-26, 4],
  [26, 4],
  [-16, 18],
  [16, 18],
  [-10, -8],
  [10, -8],
];

const BOT_OPERATORS = ["vanguard_soldier", "specops_xbot", "sentinel_unit"];
const BOT_WEAPONS = [
  "rifle_assault_east",
  "rifle_assault_west",
  "smg_full_west",
  "rifle_battle_east",
];

function createLootTable(): LootDropItem[] {
  const kinds: LootDropItem["kind"][] = ["medkit", "armor", "ammo", "supply"];
  const spots: Array<[number, number]> = [
    [-12, -10],
    [12, -10],
    [0, 0],
    [-16, 12],
    [16, 12],
    [-6, -22],
    [8, 18],
    [22, -4],
    [-22, -4],
    [4, -14],
  ];
  return spots.map(([x, z], idx) => ({
    id: `loot_${idx}`,
    kind: kinds[idx % kinds.length],
    x,
    z,
    collected: false,
  }));
}

function getOrCreateRoom(mode: MatchMode, requestedMapId: MapId): GameRoom {
  const key = mode === "battle_royale" ? "br_global_1" : `mp_${requestedMapId}`;
  const existing = rooms.get(key);
  if (existing && !existing.winnerId) return existing;

  let mapId = requestedMapId;
  let aiReason = "Escarmouche Multijoueur — Arène choisie par l'escouade";
  if (mode === "battle_royale") {
    const picked = aiDirector.selectOptimalArena(8);
    mapId = picked.mapId;
    aiReason = picked.reason;
  }

  const room: GameRoom = {
    id: key,
    mode,
    mapId,
    aiReason,
    actors: new Map(),
    loot: createLootTable(),
    winnerId: null,
    resetTimer: 0,
    zone:
      mode === "battle_royale"
        ? {
            phase: 1,
            totalPhases: 5,
            centerX: 0,
            centerZ: 0,
            currentRadius: 46,
            targetRadius: 31,
            nextCenterX: Number(((Math.random() - 0.5) * 14).toFixed(1)),
            nextCenterZ: Number(((Math.random() - 0.5) * 14).toFixed(1)),
            phaseTimeRemainingSec: 25,
            stormDps: 4,
            aiReason,
          }
        : undefined,
  };

  const botCount = mode === "battle_royale" ? 8 : 5;
  for (let i = 0; i < botCount; i++) {
    const [bx, bz] = BOT_SPAWNS[i % BOT_SPAWNS.length];
    const botId = `bot_${key}_${i}`;
    room.actors.set(botId, {
      id: botId,
      callsign: mode === "battle_royale" ? `SURVIVANT-${i + 1}` : `OP-BOT-${i + 1}`,
      x: bx,
      y: 0,
      z: bz,
      yaw: Math.random() * Math.PI * 2,
      stance: "standing",
      weaponId: BOT_WEAPONS[i % BOT_WEAPONS.length],
      operatorId: BOT_OPERATORS[i % BOT_OPERATORS.length],
      hp: 100,
      armor: mode === "battle_royale" ? 50 : 75,
      alive: true,
      kills: 0,
      isBot: true,
      ws: null,
      lastFireTs: 0,
      respawnTimer: 0,
    });
  }

  rooms.set(key, room);
  return room;
}

function broadcastRoom(room: GameRoom, payload: unknown) {
  const raw = JSON.stringify(payload);
  for (const actor of room.actors.values()) {
    if (actor.ws && actor.ws.readyState === 1) {
      actor.ws.send(raw);
    }
  }
}

function serializeActors(room: GameRoom): RemoteActorSnapshot[] {
  const out: RemoteActorSnapshot[] = [];
  for (const a of room.actors.values()) {
    out.push({
      id: a.id,
      callsign: a.callsign,
      x: Number(a.x.toFixed(2)),
      y: Number(a.y.toFixed(2)),
      z: Number(a.z.toFixed(2)),
      yaw: Number(a.yaw.toFixed(3)),
      stance: a.stance,
      weaponId: a.weaponId,
      operatorId: a.operatorId,
      hp: Math.round(a.hp),
      armor: Math.round(a.armor),
      alive: a.alive,
      kills: a.kills,
      isBot: a.isBot,
    });
  }
  return out;
}

function advanceRoomSimulation(room: GameRoom, dt: number) {
  const now = Date.now();

  if (room.mode === "battle_royale" && room.zone) {
    const z = room.zone;
    z.phaseTimeRemainingSec = Math.max(0, z.phaseTimeRemainingSec - dt);
    z.currentRadius = Math.max(
      z.targetRadius,
      z.currentRadius -
        ((z.currentRadius - z.targetRadius) * dt) / Math.max(1, z.phaseTimeRemainingSec + 4)
    );
    z.centerX += (z.nextCenterX - z.centerX) * dt * 0.08;
    z.centerZ += (z.nextCenterZ - z.centerZ) * dt * 0.08;

    if (z.phaseTimeRemainingSec <= 0 && z.phase < z.totalPhases) {
      z.phase += 1;
      const radii = [46, 31, 20, 11, 4.5];
      z.targetRadius = radii[z.phase - 1] ?? 4;
      z.phaseTimeRemainingSec = 22;
      z.stormDps = 4 + z.phase * 3;
      z.nextCenterX = Number((z.centerX + (Math.random() - 0.5) * 6).toFixed(1));
      z.nextCenterZ = Number((z.centerZ + (Math.random() - 0.5) * 6).toFixed(1));
    }

    for (const actor of room.actors.values()) {
      if (!actor.alive) continue;
      const dist = Math.hypot(actor.x - z.centerX, actor.z - z.centerZ);
      if (dist > z.currentRadius) {
        actor.hp -= z.stormDps * dt;
        if (actor.ws && actor.ws.readyState === 1 && Math.random() < 0.25) {
          actor.ws.send(
            JSON.stringify({
              type: "player:damaged",
              hp: Math.max(0, Math.round(actor.hp)),
              armor: Math.max(0, Math.round(actor.armor)),
              attackerCallsign: "TEMPÊTE IA",
            })
          );
        }
        if (actor.hp <= 0) {
          actor.hp = 0;
          actor.alive = false;
          broadcastRoom(room, {
            type: "combat:killfeed",
            entry: {
              id: crypto.randomUUID(),
              killer: "TEMPÊTE IA",
              victim: actor.callsign,
              weapon: "Zone Radiative",
              timestamp: now,
            },
          });
        }
      }
    }
  }

  const livingActors = Array.from(room.actors.values()).filter((a) => a.alive);

  for (const actor of room.actors.values()) {
    if (!actor.isBot) continue;

    if (!actor.alive) {
      if (room.mode !== "battle_royale") {
        actor.respawnTimer -= dt;
        if (actor.respawnTimer <= 0) {
          const [sx, sz] = BOT_SPAWNS[Math.floor(Math.random() * BOT_SPAWNS.length)];
          actor.x = sx;
          actor.z = sz;
          actor.hp = 100;
          actor.armor = 75;
          actor.alive = true;
        }
      }
      continue;
    }

    let nearest: RoomActor | null = null;
    let nearestDist = Infinity;
    for (const other of livingActors) {
      if (other.id === actor.id) continue;
      const d = Math.hypot(other.x - actor.x, other.z - actor.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = other;
      }
    }

    let goalX = actor.x;
    let goalZ = actor.z;
    if (room.zone) {
      const distToZone = Math.hypot(actor.x - room.zone.centerX, actor.z - room.zone.centerZ);
      if (distToZone > room.zone.currentRadius * 0.82) {
        goalX = room.zone.centerX;
        goalZ = room.zone.centerZ;
      } else if (nearest && nearestDist > 11) {
        goalX = nearest.x;
        goalZ = nearest.z;
      }
    } else if (nearest && nearestDist > 10) {
      goalX = nearest.x;
      goalZ = nearest.z;
    }

    const dx = goalX - actor.x;
    const dz = goalZ - actor.z;
    const moveDist = Math.hypot(dx, dz);
    if (moveDist > 0.6) {
      const speed = 3.1;
      actor.x = Math.max(-39, Math.min(39, actor.x + (dx / moveDist) * speed * dt));
      actor.z = Math.max(-39, Math.min(39, actor.z + (dz / moveDist) * speed * dt));
      actor.yaw = Math.atan2(-dx, -dz);
      actor.stance = "sprinting";
    } else if (nearest) {
      actor.yaw = Math.atan2(-(nearest.x - actor.x), -(nearest.z - actor.z));
      actor.stance = "standing";
    }

    if (nearest && nearestDist < 28 && now - actor.lastFireTs > 1550 + Math.random() * 600) {
      actor.lastFireTs = now;
      if (Math.random() < 0.34) {
        const dmg = 11;
        if (nearest.armor > 0) {
          const absorbed = Math.min(nearest.armor, Math.ceil(dmg * 0.55));
          nearest.armor -= absorbed;
          nearest.hp -= dmg - absorbed;
        } else {
          nearest.hp -= dmg;
        }
        if (nearest.ws && nearest.ws.readyState === 1) {
          nearest.ws.send(
            JSON.stringify({
              type: "player:damaged",
              hp: Math.max(0, Math.round(nearest.hp)),
              armor: Math.max(0, Math.round(nearest.armor)),
              attackerCallsign: actor.callsign,
            })
          );
        }
        if (nearest.hp <= 0) {
          nearest.hp = 0;
          nearest.alive = false;
          nearest.respawnTimer = 3.5;
          actor.kills += 1;
          broadcastRoom(room, {
            type: "combat:killfeed",
            entry: {
              id: crypto.randomUUID(),
              killer: actor.callsign,
              victim: nearest.callsign,
              weapon: actor.weaponId,
              timestamp: now,
            },
          });
        }
      }
    }
  }

  let aliveSurvivors = 0;
  let lastAlive: RoomActor | null = null;
  let connectedHumans = 0;
  for (const a of room.actors.values()) {
    if (!a.isBot && a.ws && a.ws.readyState === 1) connectedHumans += 1;
    if (a.alive) {
      aliveSurvivors += 1;
      lastAlive = a;
    }
  }

  if (room.mode === "battle_royale" && aliveSurvivors <= 1 && !room.winnerId) {
    room.winnerId = lastAlive?.id ?? "draw";
    room.resetTimer = 8;
  }
  if (room.winnerId) {
    room.resetTimer -= dt;
    if (room.resetTimer <= 0) {
      rooms.delete(room.id);
    }
  }

  broadcastRoom(room, {
    type: "state:sync",
    roomId: room.id,
    actors: serializeActors(room),
    loot: room.loot,
    zone: room.zone,
    aliveSurvivors,
    totalSurvivors: room.actors.size,
    connectedHumans,
    winnerId: room.winnerId,
  });
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

const ASSET_PACK_MAP: Record<string, string> = {
  WEAPONS: "GAME_ASSETS/WEAPONS",
  CHARACTERS: "GAME_ASSETS/CHARACTERS",
  ENVIRONMENTS: "GAME_ASSETS/ENVIRONMENTS",
  TEXTURES: "GAME_ASSETS/TEXTURES",
  AUDIO: "GAME_ASSETS/AUDIO",
  UI: "GAME_ASSETS/UI",
  VFX: "GAME_ASSETS/VFX",
  ANIMATIONS: "GAME_ASSETS/ANIMATIONS",
  ENV_BUILDINGS: "GAME_ASSETS/ENVIRONMENTS/BUILDINGS",
  ENV_MILITARY_BASES: "GAME_ASSETS/ENVIRONMENTS/MILITARY_BASES",
  ENV_ROADS: "GAME_ASSETS/ENVIRONMENTS/ROADS",
  ENV_SKYBOXES: "GAME_ASSETS/ENVIRONMENTS/SKYBOXES",
  ENV_TERRAIN: "GAME_ASSETS/ENVIRONMENTS/TERRAIN",
  ENV_URBAN_AREAS: "GAME_ASSETS/ENVIRONMENTS/URBAN_AREAS",
  ENV_VEGETATION: "GAME_ASSETS/ENVIRONMENTS/VEGETATION",
};

const zipBuildLocks = new Map<string, Promise<string>>();

function collectEntriesForZip(
  mode: "full" | "slim" | "assets_pack" | "subpack",
  subDir?: string
): Array<{ rel: string; full: string }> {
  const root = process.cwd();
  const baseFiles =
    mode === "subpack"
      ? []
      : mode === "assets_pack"
        ? ["GITHUB_ASSETS_GUIDE.md", ".github/workflows/publish-assets-release.yml"]
        : [
            "package.json",
            "tsconfig.json",
            "vite.config.ts",
            "index.html",
            "capacitor.config.json",
            "server.ts",
            "metadata.json",
            ".env.example",
            ".gitignore",
            "ASSET_INTEGRATION_REPORT.md",
            "APK_BUILD_GUIDE.md",
            "GITHUB_ASSETS_GUIDE.md",
            ".github/workflows/build-android-apk.yml",
            ".github/workflows/publish-assets-release.yml",
          ];

  const dirs =
    mode === "subpack" && subDir
      ? [subDir]
      : mode === "assets_pack"
        ? ["GAME_ASSETS"]
        : mode === "slim"
          ? ["src", "scripts"]
          : ["src", "GAME_ASSETS", "scripts"];

  const out: Array<{ rel: string; full: string }> = [];

  for (const rel of baseFiles) {
    const full = path.join(root, rel);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) out.push({ rel, full });
  }
  const walk = (d: string) => {
    for (const item of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, item.name);
      if (item.isDirectory()) walk(full);
      else if (item.isFile()) {
        out.push({ rel: path.relative(root, full).replace(/\\/g, "/"), full });
      }
    }
  };
  for (const d of dirs) {
    const fullDir = path.join(root, d);
    if (fs.existsSync(fullDir)) walk(fullDir);
  }
  return out;
}

async function buildZipArchive(
  outPath: string,
  mode: "full" | "slim" | "assets_pack" | "subpack",
  subDir?: string
): Promise<string> {
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 200) {
    return outPath;
  }
  const existing = zipBuildLocks.get(outPath);
  if (existing) return existing;

  const job = (async () => {
    const tmpPath = `${outPath}.tmp.${Date.now()}`;
    const fd = fs.openSync(tmpPath, "w");
    const entries = collectEntriesForZip(mode, subDir);
    const centralDirs: Buffer[] = [];
    let offset = 0;

    try {
      for (const entry of entries) {
        const raw = fs.readFileSync(entry.full);
        const compressed = zlib.deflateRawSync(raw, { level: 3 });
        const nameBuf = Buffer.from(entry.rel, "utf8");
        const crc = crc32(raw);

        const localHeader = Buffer.alloc(30 + nameBuf.length);
        localHeader.writeUInt32LE(0x04034b50, 0);
        localHeader.writeUInt16LE(20, 4);
        localHeader.writeUInt16LE(0, 6);
        localHeader.writeUInt16LE(8, 8);
        localHeader.writeUInt16LE(0, 10);
        localHeader.writeUInt16LE(0, 12);
        localHeader.writeUInt32LE(crc, 14);
        localHeader.writeUInt32LE(compressed.length, 18);
        localHeader.writeUInt32LE(raw.length, 22);
        localHeader.writeUInt16LE(nameBuf.length, 26);
        localHeader.writeUInt16LE(0, 28);
        nameBuf.copy(localHeader, 30);

        fs.writeSync(fd, localHeader);
        fs.writeSync(fd, compressed);

        const cd = Buffer.alloc(46 + nameBuf.length);
        cd.writeUInt32LE(0x02014b50, 0);
        cd.writeUInt16LE(20, 4);
        cd.writeUInt16LE(20, 6);
        cd.writeUInt16LE(0, 8);
        cd.writeUInt16LE(8, 10);
        cd.writeUInt16LE(0, 12);
        cd.writeUInt16LE(0, 14);
        cd.writeUInt32LE(crc, 16);
        cd.writeUInt32LE(compressed.length, 20);
        cd.writeUInt32LE(raw.length, 24);
        cd.writeUInt16LE(nameBuf.length, 28);
        cd.writeUInt16LE(0, 30);
        cd.writeUInt16LE(0, 32);
        cd.writeUInt16LE(0, 34);
        cd.writeUInt16LE(0, 36);
        cd.writeUInt32LE(0, 38);
        cd.writeUInt32LE(offset, 42);
        nameBuf.copy(cd, 46);
        centralDirs.push(cd);

        offset += localHeader.length + compressed.length;
      }

      const cdBuf = Buffer.concat(centralDirs);
      const eocd = Buffer.alloc(22);
      eocd.writeUInt32LE(0x06054b50, 0);
      eocd.writeUInt16LE(0, 4);
      eocd.writeUInt16LE(0, 6);
      eocd.writeUInt16LE(centralDirs.length, 8);
      eocd.writeUInt16LE(centralDirs.length, 10);
      eocd.writeUInt32LE(cdBuf.length, 12);
      eocd.writeUInt32LE(offset, 16);
      eocd.writeUInt16LE(0, 20);

      fs.writeSync(fd, cdBuf);
      fs.writeSync(fd, eocd);
    } finally {
      fs.closeSync(fd);
    }

    fs.renameSync(tmpPath, outPath);
    return outPath;
  })();

  zipBuildLocks.set(outPath, job);
  try {
    return await job;
  } finally {
    zipBuildLocks.delete(outPath);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use(
    "/GAME_ASSETS",
    express.static(GAME_ASSETS_DIR, {
      maxAge: "1h",
      acceptRanges: true,
      setHeaders(res, filePath) {
        const ext = path.extname(filePath).toLowerCase();
        res.setHeader("Content-Type", contentTypeForExt(ext));
        res.setHeader("Access-Control-Allow-Origin", "*");
      },
    })
  );

  // Remote GitHub Assets proxy + disk cache fallback when local /GAME_ASSETS file is absent
  app.use("/GAME_ASSETS", async (req, res, next) => {
    const baseUrl = getGithubAssetsBaseUrl();
    if (!baseUrl) {
      next();
      return;
    }
    try {
      const decodedRel = decodeURIComponent(req.path).replace(/^\/+/, "");
      if (!decodedRel || decodedRel.includes("..")) {
        res.sendStatus(400);
        return;
      }
      const cacheFile = path.join(GITHUB_ASSETS_CACHE_DIR, decodedRel);
      const ext = path.extname(decodedRel).toLowerCase();
      if (fs.existsSync(cacheFile) && fs.statSync(cacheFile).isFile()) {
        res.setHeader("Content-Type", contentTypeForExt(ext));
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.sendFile(cacheFile);
        return;
      }

      const encodedRel = decodedRel
        .split("/")
        .map((s) => encodeURIComponent(s))
        .join("/");
      const remoteUrl = `${baseUrl}/${encodedRel}`;
      const upstream = await fetch(remoteUrl);
      if (!upstream.ok) {
        next();
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
      fs.writeFileSync(cacheFile, buf);
      res.setHeader("Content-Type", contentTypeForExt(ext));
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.send(buf);
    } catch {
      next();
    }
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      assetsDirExists: fs.existsSync(GAME_ASSETS_DIR),
      apkZipReady: fs.existsSync(APK_ZIP_PATH),
      githubAssetsBaseUrl: getGithubAssetsBaseUrl() || null,
    });
  });

  app.get("/api/assets/manifest", (_req, res) => {
    res.json(scanAssets());
  });

  app.get("/api/config/github-assets", (_req, res) => {
    const stats = scanAssets();
    const localAssetsMb = Number((stats.totalBytes / 1024 / 1024).toFixed(2));
    res.json({
      baseUrl: getGithubAssetsBaseUrl(),
      localAssetsFiles: stats.totalFiles,
      localAssetsMb,
      deployLimitMb: 250,
    });
  });

  app.post("/api/config/github-assets", (req, res) => {
    const raw = typeof req.body?.baseUrl === "string" ? req.body.baseUrl : "";
    const normalized = saveGithubAssetsBaseUrl(raw);
    res.json({ ok: true, baseUrl: normalized });
  });

  app.post("/api/config/github-assets/test", async (req, res) => {
    const raw = typeof req.body?.baseUrl === "string" ? req.body.baseUrl : getGithubAssetsBaseUrl();
    const normalized = normalizeGithubAssetsBase(raw);
    if (!normalized) {
      res.status(400).json({ ok: false, error: "URL ou dépôt GitHub vide." });
      return;
    }
    const candidates = [
      {
        base: normalized,
        probe: `${normalized}/WEAPONS/ASSAULT_RIFLES/Rifle_Assault_West.glb`,
      },
      {
        base: `${normalized}/GAME_ASSETS`,
        probe: `${normalized}/GAME_ASSETS/WEAPONS/ASSAULT_RIFLES/Rifle_Assault_West.glb`,
      },
    ];
    try {
      let lastStatus = 0;
      let lastProbe = candidates[0].probe;
      for (const c of candidates) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const upstream = await fetch(c.probe, { method: "HEAD", signal: controller.signal });
        clearTimeout(timer);
        lastStatus = upstream.status;
        lastProbe = c.probe;
        if (upstream.ok) {
          res.json({
            ok: true,
            status: upstream.status,
            normalizedBaseUrl: c.base,
            testedUrl: c.probe,
          });
          return;
        }
      }
      res.json({
        ok: false,
        status: lastStatus,
        normalizedBaseUrl: normalized,
        testedUrl: lastProbe,
      });
    } catch (err) {
      res.json({
        ok: false,
        status: 0,
        normalizedBaseUrl: normalized,
        testedUrl: candidates[0].probe,
        error: String(err),
      });
    }
  });

  app.get("/api/br/ai-director", (_req, res) => {
    const activeHumans = Array.from(rooms.values()).reduce(
      (sum, r) => sum + Array.from(r.actors.values()).filter((a) => !a.isBot).length,
      0
    );
    const recommendation = aiDirector.selectOptimalArena(activeHumans + 6);
    res.json({
      director: "BattleRoyaleAIDirector-v2",
      recommendation,
      arenas: ARENA_PROFILES,
    });
  });

  app.get("/api/servers/status", (_req, res) => {
    const activeRooms = Array.from(rooms.values()).map((r) => ({
      id: r.id,
      mode: r.mode,
      mapId: r.mapId,
      aiReason: r.aiReason,
      humans: Array.from(r.actors.values()).filter((a) => !a.isBot).length,
      totalActors: r.actors.size,
      zonePhase: r.zone?.phase ?? null,
    }));
    res.json({
      online: true,
      wsPath: "/ws",
      tickRateHz: 20,
      aiDirector: aiDirector.lastSelection,
      rooms: activeRooms,
    });
  });

  app.get("/api/apk-project.zip", async (req, res) => {
    try {
      const full = req.query.mode === "full";
      const zipFile = await buildZipArchive(
        full ? APK_ZIP_PATH : APK_SLIM_ZIP_PATH,
        full ? "full" : "slim"
      );
      res.download(zipFile, "VANGUARD_OPS_APK_GITHUB_ACTION.zip");
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.get("/api/github-assets-pack.zip", async (_req, res) => {
    try {
      const zipFile = await buildZipArchive(
        "/tmp/VANGUARD_GITHUB_WORKFLOW.zip",
        "subpack",
        ".github"
      );
      res.download(zipFile, "VANGUARD_GITHUB_WORKFLOW_PACK.zip");
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.get("/api/assets-pack/:pack.zip", async (req, res) => {
    const key = String(req.params.pack || "").toUpperCase();
    if (key === "GITHUB_WORKFLOW") {
      try {
        const zipFile = await buildZipArchive("/tmp/VANGUARD_GITHUB_WORKFLOW.zip", "subpack", ".github");
        res.download(zipFile, "VANGUARD_GITHUB_WORKFLOW.zip");
      } catch (err) {
        res.status(500).json({ error: String(err) });
      }
      return;
    }
    const subDir = ASSET_PACK_MAP[key];
    if (!subDir) {
      res.status(404).json({ error: "Catégorie de pack inconnue.", available: Object.keys(ASSET_PACK_MAP) });
      return;
    }
    try {
      const outPath = `/tmp/VANGUARD_ASSETS_${key}.zip`;
      const zipFile = await buildZipArchive(outPath, "subpack", subDir);
      res.download(zipFile, `VANGUARD_ASSETS_${key}.zip`);
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.get("/api/download-asset", (req, res) => {
    const relInput = String(req.query.path || "");
    const cleanRel = relInput.replace(/^\/?GAME_ASSETS\//, "").replace(/^\/+/, "");
    const full = path.resolve(GAME_ASSETS_DIR, cleanRel);
    if (!full.startsWith(GAME_ASSETS_DIR + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
      res.status(404).json({ error: "Fichier introuvable dans GAME_ASSETS/" });
      return;
    }
    res.download(full, path.basename(full));
  });

  app.get("/downloads", (_req, res) => {
    const stats = scanAssets();
    const packMeta: Array<{ key: string; label: string; sizeHint: string }> = [
      { key: "WEAPONS", label: "20 Armes 3D Riggées + Accessoires", sizeHint: "1.1 Mo" },
      { key: "CHARACTERS", label: "4 Opérateurs Riggés + Masque à Gaz", sizeHint: "7.0 Mo" },
      { key: "TEXTURES", label: "Textures PBR 1024px", sizeHint: "7.8 Mo" },
      { key: "AUDIO", label: "Sons Armes, Pas, Explosions & UI", sizeHint: "3.0 Mo" },
      { key: "UI", label: "Polices, Réticules HUD & Vidéo Intro", sizeHint: "1.0 Mo" },
      { key: "VFX", label: "Particules Flash, Fumée & Explosions", sizeHint: "4.3 Mo" },
      { key: "ANIMATIONS", label: "Descripteurs Squelettiques", sizeHint: "3 Ko" },
      { key: "ENV_BUILDINGS", label: "Cartes : Bâtiments", sizeHint: "8.0 Mo" },
      { key: "ENV_MILITARY_BASES", label: "Cartes : Bases Militaires", sizeHint: "5.9 Mo" },
      { key: "ENV_ROADS", label: "Cartes : Routes & Véhicules", sizeHint: "2.9 Mo" },
      { key: "ENV_SKYBOXES", label: "Cartes : Ciels HDRI 2K", sizeHint: "19.5 Mo" },
      { key: "ENV_TERRAIN", label: "Cartes : Terrain & Docks", sizeHint: "12.1 Mo" },
      { key: "ENV_URBAN_AREAS", label: "Cartes : Zones Urbaines", sizeHint: "8.1 Mo" },
      { key: "ENV_VEGETATION", label: "Cartes : Végétation & Rochers", sizeHint: "12.5 Mo" },
    ];
    const subpacks = packMeta
      .map(
        (p) =>
          `<li><a class="dl-link" href="/api/assets-pack/${p.key}.zip" download="VANGUARD_ASSETS_${p.key}.zip"><strong>VANGUARD_ASSETS_${p.key}.zip</strong></a> <span style="color:#94a3b8">(${p.sizeHint} — ${p.label})</span></li>`
      )
      .join("");
    const packKeysJson = JSON.stringify(packMeta.map((p) => p.key));
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(`<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Portail de Téléchargement Serveur — Vanguard Strike FPS</title>
<style>body{font-family:system-ui,sans-serif;background:#080b10;color:#e2e8f0;max-width:860px;margin:0 auto;padding:20px;line-height:1.5}
h1,h2{color:#f59e0b}a{color:#38bdf8;text-decoration:none}a:hover{text-decoration:underline}
.card{background:#0f172a;border:1px solid #334155;padding:16px;margin:14px 0}
.btn{display:inline-block;background:#f59e0b;color:#080b10;font-weight:700;border:none;padding:10px 16px;cursor:pointer;font-size:14px;margin-top:8px}
.btn:disabled{opacity:0.6;cursor:wait}
#status{font-family:monospace;font-size:12px;color:#34d399;margin-top:8px}
li{margin:8px 0}</style></head><body>
<h1>Portail de Téléchargement Serveur — Vanguard Strike FPS</h1>
<p>Tous les paquets ci-dessous font <strong>moins de 20 Mo</strong> afin de garantir un téléchargement <strong>HTTP 200</strong> rapide sur mobile et Cloud Run (${stats.totalFiles} ressources, ${(stats.totalBytes / 1024 / 1024).toFixed(2)} Mo au total).</p>
<div class="card">
  <h2>1. Projet APK Android pour GitHub Actions (~96 Ko)</h2>
  <p style="font-size:13px;color:#cbd5e1">Contient tout le code + Capacitor + workflow GitHub Actions qui télécharge automatiquement les 14 packs ci-dessous pendant la compilation APK.</p>
  <ul>
    <li><a class="dl-link" href="/api/apk-project.zip" download="VANGUARD_OPS_APK_GITHUB_ACTION.zip"><strong>⬇ VANGUARD_OPS_APK_GITHUB_ACTION.zip (~96 Ko)</strong></a></li>
    <li><a class="dl-link" href="/api/assets-pack/GITHUB_WORKFLOW.zip" download="VANGUARD_GITHUB_WORKFLOW.zip"><strong>⬇ VANGUARD_GITHUB_WORKFLOW.zip (~2 Ko)</strong></a> — Workflows GitHub Actions seuls</li>
  </ul>
</div>
<div class="card">
  <h2>2. Les 14 Packs GAME_ASSETS (&lt; 20 Mo chacun)</h2>
  <button id="dlAllBtn" class="btn" type="button">⬇ TOUT TÉLÉCHARGER (14 PACKS)</button>
  <div id="status"></div>
  <ul>${subpacks}</ul>
</div>
<p><a href="/">← Retour au jeu Vanguard Strike FPS</a></p>
<script>
async function dlBlob(url, filename) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
}
document.querySelectorAll('a.dl-link').forEach((el) => {
  el.addEventListener('click', async (ev) => {
    ev.preventDefault();
    const st = document.getElementById('status');
    const name = el.getAttribute('download') || 'archive.zip';
    st.textContent = 'Préparation de ' + name + '...';
    try {
      await dlBlob(el.getAttribute('href'), name);
      st.textContent = 'Téléchargement lancé : ' + name;
    } catch (e) {
      window.location.href = el.getAttribute('href');
    }
  });
});
document.getElementById('dlAllBtn').addEventListener('click', async () => {
  const btn = document.getElementById('dlAllBtn');
  const st = document.getElementById('status');
  const keys = ${packKeysJson};
  btn.disabled = true;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    st.textContent = 'Téléchargement ' + (i + 1) + '/' + keys.length + ' : VANGUARD_ASSETS_' + k + '.zip...';
    try {
      await dlBlob('/api/assets-pack/' + k + '.zip', 'VANGUARD_ASSETS_' + k + '.zip');
      await new Promise((r) => setTimeout(r, 700));
    } catch (e) {
      st.textContent = 'Erreur sur ' + k + ' : ' + e.message;
    }
  }
  st.textContent = 'Tous les 14 packs ont été téléchargés !';
  btn.disabled = false;
});
</script>
</body></html>`);
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_CLIENT_DIR));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(DIST_CLIENT_DIR, "index.html"));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (ws) => {
    const playerId = `p_${crypto.randomUUID().slice(0, 8)}`;
    let currentRoom: GameRoom | null = null;

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());

        if (msg.type === "ping") {
          ws.send(
            JSON.stringify({
              type: "pong",
              clientTs: msg.clientTs,
              serverTs: Date.now(),
            })
          );
          return;
        }

        if (msg.type === "room:join") {
          const mode: MatchMode =
            msg.mode === "battle_royale" ? "battle_royale" : "multiplayer";
          const requestedMap: MapId = msg.requestedMapId || "military_base";
          const room = getOrCreateRoom(mode, requestedMap);
          currentRoom = room;

          const spawnAngle = Math.random() * Math.PI * 2;
          const spawnR = mode === "battle_royale" ? 18 + Math.random() * 12 : 24;
          const actor: RoomActor = {
            id: playerId,
            callsign: String(msg.callsign || "CMDR-VANGUARD").slice(0, 18),
            x: Math.cos(spawnAngle) * spawnR,
            y: 0,
            z: Math.sin(spawnAngle) * spawnR,
            yaw: spawnAngle + Math.PI,
            stance: "standing",
            weaponId: String(msg.weaponId || "rifle_assault_west"),
            operatorId: String(msg.operatorId || "vanguard_soldier"),
            hp: 100,
            armor: mode === "battle_royale" ? 50 : 100,
            alive: true,
            kills: 0,
            isBot: false,
            ws,
            lastFireTs: 0,
            respawnTimer: 0,
          };

          room.actors.set(playerId, actor);
          ws.send(
            JSON.stringify({
              type: "room:init",
              playerId,
              roomId: room.id,
              mode: room.mode,
              mapId: room.mapId,
              aiReason: room.aiReason,
              actors: serializeActors(room),
              loot: room.loot,
              zone: room.zone,
            })
          );
          return;
        }

        if (!currentRoom) return;
        const self = currentRoom.actors.get(playerId);
        if (!self) return;

        if (msg.type === "player:move") {
          self.x = Math.max(-41, Math.min(41, Number(msg.x) || 0));
          self.y = Math.max(0, Math.min(10, Number(msg.y) || 0));
          self.z = Math.max(-41, Math.min(41, Number(msg.z) || 0));
          self.yaw = Number(msg.yaw) || 0;
          self.stance = msg.stance || "standing";
          if (msg.weaponId) self.weaponId = String(msg.weaponId);
          return;
        }

        if (msg.type === "combat:hit") {
          const target = currentRoom.actors.get(String(msg.targetId));
          if (!target || !target.alive || !self.alive) return;
          const dmg = Math.min(150, Math.max(1, Number(msg.damage) || 25));
          if (target.armor > 0) {
            const abs = Math.min(target.armor, Math.ceil(dmg * 0.5));
            target.armor -= abs;
            target.hp -= dmg - abs;
          } else {
            target.hp -= dmg;
          }
          if (target.ws && target.ws.readyState === 1) {
            target.ws.send(
              JSON.stringify({
                type: "player:damaged",
                hp: Math.max(0, Math.round(target.hp)),
                armor: Math.max(0, Math.round(target.armor)),
                attackerCallsign: self.callsign,
              })
            );
          }
          if (target.hp <= 0) {
            target.hp = 0;
            target.alive = false;
            target.respawnTimer = 3.5;
            self.kills += 1;
            broadcastRoom(currentRoom, {
              type: "combat:killfeed",
              entry: {
                id: crypto.randomUUID(),
                killer: self.callsign,
                victim: target.callsign,
                weapon: String(msg.weaponName || self.weaponId),
                timestamp: Date.now(),
              },
            });
          }
          return;
        }

        if (msg.type === "loot:collect") {
          const item = currentRoom.loot.find((l) => l.id === msg.lootId && !l.collected);
          if (item && self.alive) {
            item.collected = true;
            if (item.kind === "medkit") self.hp = Math.min(100, self.hp + 45);
            else if (item.kind === "armor" || item.kind === "supply")
              self.armor = Math.min(100, self.armor + 50);
          }
          return;
        }

        if (msg.type === "player:respawn" && currentRoom.mode !== "battle_royale") {
          self.hp = 100;
          self.armor = 100;
          self.alive = true;
          self.x = (Math.random() - 0.5) * 20;
          self.z = 22;
        }
      } catch {
        // Ignore malformed payload
      }
    });

    ws.on("close", () => {
      if (currentRoom) {
        currentRoom.actors.delete(playerId);
        const remainingHumans = Array.from(currentRoom.actors.values()).filter(
          (a) => !a.isBot
        ).length;
        if (remainingHumans === 0) {
          rooms.delete(currentRoom.id);
        }
      }
    });
  });

  setInterval(() => {
    for (const room of rooms.values()) {
      advanceRoomSimulation(room, 0.05);
    }
  }, 50);

  server.listen(PORT, "0.0.0.0", () => {
    console.log(
      `Vanguard Tactical FPS + BR AI Director Server listening on http://0.0.0.0:${PORT}`
    );
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
