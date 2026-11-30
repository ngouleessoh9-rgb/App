import type {
  BattleRoyaleZoneState,
  KillFeedItem,
  LootDropItem,
  MapId,
  MatchMode,
  RemoteActorSnapshot,
} from "../types/fps";

const DEFAULT_REMOTE_SERVER = "https://youngboystat-youngboy-1.ai.studio";

function normalizeHttpBase(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function resolveServerHttpBase(): string {
  if (typeof window === "undefined") return "";
  const stored = window.localStorage.getItem("vanguard_server_url")?.trim();
  if (stored) return normalizeHttpBase(stored);

  const proto = window.location.protocol;
  if (proto === "http:" || proto === "https:") {
    return window.location.origin;
  }

  const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env
    ?.VITE_SERVER_URL;
  if (envUrl && envUrl.trim()) {
    return normalizeHttpBase(envUrl);
  }
  return DEFAULT_REMOTE_SERVER;
}

export function resolveWebSocketUrl(): string {
  const httpBase = resolveServerHttpBase();
  if (!httpBase) return "ws://127.0.0.1:3000/ws";
  return httpBase.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:") + "/ws";
}

export interface RoomInitPayload {
  type: "room:init";
  playerId: string;
  roomId: string;
  mode: MatchMode;
  mapId: MapId;
  aiReason: string;
  actors: RemoteActorSnapshot[];
  loot: LootDropItem[];
  zone?: BattleRoyaleZoneState;
}

export interface StateSyncPayload {
  type: "state:sync";
  roomId: string;
  actors: RemoteActorSnapshot[];
  loot: LootDropItem[];
  zone?: BattleRoyaleZoneState;
  aliveSurvivors: number;
  totalSurvivors: number;
  connectedHumans: number;
  winnerId?: string | null;
}

export interface KillFeedPayload {
  type: "combat:killfeed";
  entry: KillFeedItem;
}

export interface DamageSelfPayload {
  type: "player:damaged";
  hp: number;
  armor: number;
  attackerCallsign: string;
}

export interface PongPayload {
  type: "pong";
  clientTs: number;
  serverTs: number;
}

type ServerMessage =
  | RoomInitPayload
  | StateSyncPayload
  | KillFeedPayload
  | DamageSelfPayload
  | PongPayload;

export interface MultiplayerCallbacks {
  onInit: (msg: RoomInitPayload) => void;
  onSync: (msg: StateSyncPayload) => void;
  onKillFeed: (entry: KillFeedItem) => void;
  onSelfDamaged: (hp: number, armor: number) => void;
  onPingUpdate: (pingMs: number, connected: boolean) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private disposed = false;
  private reconnectDelay = 300;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private callbacks: MultiplayerCallbacks;
  private joinParams: {
    mode: MatchMode;
    requestedMapId: MapId;
    callsign: string;
    operatorId: string;
    weaponId: string;
  };
  public playerId: string | null = null;

  constructor(
    joinParams: {
      mode: MatchMode;
      requestedMapId: MapId;
      callsign: string;
      operatorId: string;
      weaponId: string;
    },
    callbacks: MultiplayerCallbacks
  ) {
    this.joinParams = joinParams;
    this.callbacks = callbacks;
    this.connect();
  }

  private connect() {
    if (this.disposed) return;
    const url = resolveWebSocketUrl();
    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (this.disposed) {
          ws.close();
          return;
        }
        this.reconnectDelay = 300;
        this.callbacks.onPingUpdate(15, true);
        ws.send(JSON.stringify({ type: "room:join", ...this.joinParams }));
        this.startHeartbeat();
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerMessage;
          if (msg.type === "room:init") {
            this.playerId = msg.playerId;
            this.callbacks.onInit(msg);
          } else if (msg.type === "state:sync") {
            this.callbacks.onSync(msg);
          } else if (msg.type === "combat:killfeed") {
            this.callbacks.onKillFeed(msg.entry);
          } else if (msg.type === "player:damaged") {
            this.callbacks.onSelfDamaged(msg.hp, msg.armor);
          } else if (msg.type === "pong") {
            const rtt = Math.max(1, Math.round(performance.now() - msg.clientTs));
            this.callbacks.onPingUpdate(rtt, true);
          }
        } catch {
          // Ignore malformed packet
        }
      };

      ws.onclose = () => {
        this.stopHeartbeat();
        this.callbacks.onPingUpdate(0, false);
        if (!this.disposed) this.scheduleReconnect();
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.disposed || this.reconnectTimer !== null) return;
    const wait = this.reconnectDelay;
    this.reconnectDelay = Math.min(1800, Math.round(this.reconnectDelay * 1.4));
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, wait);
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    this.pingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: "ping", clientTs: performance.now() }));
      }
    }, 1800);
  }

  private stopHeartbeat() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public sendMove(payload: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    stance: "standing" | "crouching" | "sliding" | "sprinting";
    weaponId: string;
  }) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "player:move", ...payload }));
    }
  }

  public sendHit(targetId: string, damage: number, weaponName: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({ type: "combat:hit", targetId, damage, weaponName })
      );
    }
  }

  public sendPickupLoot(lootId: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "loot:collect", lootId }));
    }
  }

  public sendRespawnRequest() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "player:respawn" }));
    }
  }

  public dispose() {
    this.disposed = true;
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
