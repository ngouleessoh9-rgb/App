import { useEffect, useRef } from "react";
import * as THREE from "three";
import { assetLoader } from "../../engine/assetLoader";
import {
  AUDIO_ASSETS,
  OPERATOR_CATALOG,
  WEAPON_CATALOG,
} from "../../engine/assetCatalog";
import { buildCombatMap, type MapCollider } from "../../engine/mapBuilder";
import { createRiggedWeapon, type RiggedWeaponInstance } from "../../engine/weaponRig";
import { VfxManager } from "../../engine/vfxManager";
import { soundEngine } from "../../engine/audioManager";
import {
  MultiplayerClient,
  type RoomInitPayload,
  type StateSyncPayload,
} from "../../engine/multiplayerClient";
import {
  applyQualityToRenderer,
  cancelScheduledFrame,
  detectSoftwareWebGL,
  QUALITY_PROFILES,
  scheduleNextFrame,
} from "../../engine/qualityProfiles";
import type {
  BattleRoyaleZoneState,
  KillFeedItem,
  LootDropItem,
  MapId,
  MatchHudState,
  MatchMode,
  QualityLevel,
  RemoteActorSnapshot,
  WeaponAttachments,
  WeaponFinishId,
  WeaponSpec,
} from "../../types/fps";

export interface TouchInputBridge {
  moveX: number;
  moveY: number;
  lookDeltaX: number;
  lookDeltaY: number;
  firing: boolean;
  aiming: boolean;
  sprinting: boolean;
  requestJump: boolean;
  requestReload: boolean;
  requestCrouchToggle: boolean;
  requestSlide: boolean;
  requestSwap: boolean;
  requestInspect: boolean;
}

interface MatchCanvasProps {
  mapId: MapId;
  mode: MatchMode;
  operatorId: string;
  primaryWeaponId: string;
  secondaryWeaponId: string;
  weaponFinish: WeaponFinishId;
  attachments: WeaponAttachments;
  qualityLevel: QualityLevel;
  paused: boolean;
  touchRef: React.MutableRefObject<TouchInputBridge>;
  onHudUpdate: (state: MatchHudState) => void;
  onActiveWeaponChange: (spec: WeaponSpec) => void;
  onAiMapResolved?: (resolvedMapId: MapId, aiReason: string) => void;
}

interface RemoteActorEntity {
  id: string;
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  actions: Record<string, THREE.AnimationAction>;
  activeAnim: string;
  targetPos: THREE.Vector3;
  targetYaw: number;
  alive: boolean;
  isBot: boolean;
  isRobot: boolean;
  deathTilt: number;
}

interface TracerBeam {
  line: THREE.Line;
  age: number;
}

function resolveCircleAABB(
  pos: THREE.Vector3,
  radius: number,
  colliders: MapCollider[]
) {
  for (const c of colliders) {
    if (pos.y > c.box.max.y + 0.2) continue;
    const closestX = Math.max(c.box.min.x, Math.min(pos.x, c.box.max.x));
    const closestZ = Math.max(c.box.min.z, Math.min(pos.z, c.box.max.z));
    const dx = pos.x - closestX;
    const dz = pos.z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius && distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      const push = radius - dist;
      pos.x += (dx / dist) * push;
      pos.z += (dz / dist) * push;
    }
  }
  pos.x = THREE.MathUtils.clamp(pos.x, -40, 40);
  pos.z = THREE.MathUtils.clamp(pos.z, -40, 40);
}

export function MatchCanvas({
  mapId,
  mode,
  operatorId,
  primaryWeaponId,
  secondaryWeaponId,
  weaponFinish,
  attachments,
  qualityLevel,
  paused,
  touchRef,
  onHudUpdate,
  onActiveWeaponChange,
  onAiMapResolved,
}: MatchCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    const quality = QUALITY_PROFILES[qualityLevel];
    const renderer = new THREE.WebGLRenderer({
      antialias: qualityLevel !== "low",
      powerPreference: "high-performance",
    });
    const isSoftwareGl = detectSoftwareWebGL(renderer);
    applyQualityToRenderer(renderer, quality, isSoftwareGl);
    renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      72,
      (container.clientWidth || 1280) / (container.clientHeight || 720),
      0.05,
      quality.drawDistance
    );
    camera.rotation.order = "YXZ";
    scene.add(camera);

    const viewmodelAnchor = new THREE.Group();
    camera.add(viewmodelAnchor);

    const vfx = new VfxManager(scene, quality.maxParticles);
    vfx.preloadAll();

    const primarySpec =
      WEAPON_CATALOG.find((w) => w.id === primaryWeaponId) ?? WEAPON_CATALOG[0];
    const secondarySpec =
      WEAPON_CATALOG.find((w) => w.id === secondaryWeaponId) ??
      WEAPON_CATALOG.find((w) => w.category === "PISTOLS") ??
      WEAPON_CATALOG[16];

    soundEngine.preload([
      primarySpec.fireSoundPath,
      secondarySpec.fireSoundPath,
      ...AUDIO_ASSETS.footstepsStone,
      ...AUDIO_ASSETS.explosions,
      ...AUDIO_ASSETS.impacts,
      AUDIO_ASSETS.jump,
      AUDIO_ASSETS.hurt,
    ]);

    let activeSlot: 0 | 1 = 0;
    const slots: Array<{
      spec: WeaponSpec;
      rig: RiggedWeaponInstance | null;
      ammoInMag: number;
      ammoReserve: number;
    }> = [
      {
        spec: primarySpec,
        rig: null,
        ammoInMag: primarySpec.magSize,
        ammoReserve: primarySpec.reserveAmmo,
      },
      {
        spec: secondarySpec,
        rig: null,
        ammoInMag: secondarySpec.magSize,
        ammoReserve: secondarySpec.reserveAmmo,
      },
    ];
    onActiveWeaponChange(primarySpec);

    const playerPos = new THREE.Vector3(0, 0, 26);
    let yaw = 0;
    let pitch = 0;
    let vy = 0;
    let grounded = true;
    let crouching = false;
    let slideTimer = 0;
    const slideDir = new THREE.Vector3();
    let health = 100;
    let armor = mode === "battle_royale" ? 50 : 100;
    let kills = 0;
    let deaths = 0;
    let score = 0;
    let fireCooldown = 0;
    let reloadTimer = 0;
    let recoilPitch = 0;
    let recoilBack = 0;
    let hitmarkerTimer = 0;
    let footstepAccum = 0;
    let matchElapsedSec = 0;
    let pointerLocked = false;
    let bobPhase = 0;

    // Network & Battle Royale State
    let pingMs = 0;
    let serverConnected = false;
    let connectedHumans = 1;
    let aliveSurvivors = 9;
    let totalSurvivors = 9;
    let brZone: BattleRoyaleZoneState | undefined;
    let aiArenaReason = "";
    let victoryState: "playing" | "victory" | "eliminated" = "playing";
    const killFeed: KillFeedItem[] = [];

    let builtMap: Awaited<ReturnType<typeof buildCombatMap>> | null = null;
    let activeMapId: MapId = mapId;
    const remoteActors = new Map<string, RemoteActorEntity>();
    const spawningIds = new Set<string>();
    const lootMeshes = new Map<string, THREE.Mesh>();
    const tracers: TracerBeam[] = [];

    // Battle Royale Glowing Storm Wall Cylinder
    const stormWallMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const stormWall = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 36, 48, 1, true),
      stormWallMat
    );
    stormWall.visible = false;
    scene.add(stormWall);

    const keys = new Set<string>();
    let mouseDown = false;
    let rightMouseDown = false;
    const raycaster = new THREE.Raycaster();

    function switchAnim(ent: RemoteActorEntity, pat: RegExp, timeScale = 1.0) {
      if (!ent.mixer) return;
      const found = Object.keys(ent.actions).find((n) => pat.test(n));
      if (!found || ent.activeAnim === found) return;
      const prev = ent.actions[ent.activeAnim];
      const next = ent.actions[found];
      next.reset().setEffectiveTimeScale(timeScale).play();
      if (prev && prev !== next) prev.crossFadeTo(next, 0.24, true);
      ent.activeAnim = found;
    }

    async function ensureRemoteActor(snap: RemoteActorSnapshot) {
      if (disposed || remoteActors.has(snap.id) || spawningIds.has(snap.id)) return;
      spawningIds.add(snap.id);
      try {
        const opSpec =
          OPERATOR_CATALOG.find((o) => o.id === snap.operatorId) ??
          OPERATOR_CATALOG[0];
        const { scene: charObj, animations } = await assetLoader.instantiateModel(
          opSpec.glbPath,
          {
            castShadow: quality.shadowsEnabled,
            receiveShadow: true,
            envMapIntensity: quality.envMapIntensity,
          }
        );
        if (disposed) return;

        const isRobot = opSpec.id === "sentinel_unit";
        charObj.scale.setScalar(opSpec.scale);
        charObj.position.set(snap.x, snap.y, snap.z);
        charObj.traverse((c) => {
          c.userData.actorId = snap.id;
        });

        const hand =
          charObj.getObjectByName("mixamorig:RightHand") ??
          charObj.getObjectByName("Hand.R");
        if (hand) {
          const wSpec =
            WEAPON_CATALOG.find((w) => w.id === snap.weaponId) ?? WEAPON_CATALOG[0];
          const wRig = await createRiggedWeapon(wSpec.glbPath);
          if (disposed) return;
          if (isRobot) {
            wRig.root.scale.setScalar(1.8);
            wRig.root.position.set(0.05, 0.05, 0.15);
            wRig.root.rotation.set(Math.PI / 2, 0, 0);
          } else {
            wRig.root.scale.setScalar(95);
            wRig.root.position.set(-4, 14, 4);
            wRig.root.rotation.set(Math.PI * 0.45, 0, Math.PI * 0.48);
          }
          hand.add(wRig.root);
        }

        scene.add(charObj);
        let mixer: THREE.AnimationMixer | null = null;
        const actions: Record<string, THREE.AnimationAction> = {};
        let activeAnim = "";
        if (animations.length > 0) {
          mixer = new THREE.AnimationMixer(charObj);
          animations.forEach((c) => {
            actions[c.name] = mixer!.clipAction(c);
          });
          const first =
            animations.find((a) => /walk|run/i.test(a.name))?.name ??
            animations[0].name;
          actions[first].play();
          activeAnim = first;
        }

        remoteActors.set(snap.id, {
          id: snap.id,
          root: charObj,
          mixer,
          actions,
          activeAnim,
          targetPos: new THREE.Vector3(snap.x, snap.y, snap.z),
          targetYaw: snap.yaw,
          alive: snap.alive,
          isBot: snap.isBot,
          isRobot,
          deathTilt: 0,
        });
      } finally {
        spawningIds.delete(snap.id);
      }
    }

    function syncLootMeshes(lootList: LootDropItem[]) {
      const seen = new Set<string>();
      for (const item of lootList) {
        seen.add(item.id);
        let mesh = lootMeshes.get(item.id);
        if (!mesh && !item.collected) {
          const color =
            item.kind === "medkit"
              ? 0x10b981
              : item.kind === "armor"
              ? 0x38bdf8
              : item.kind === "supply"
              ? 0xf59e0b
              : 0xe2e8f0;
          mesh = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.45, 0),
            new THREE.MeshStandardMaterial({
              color,
              emissive: color,
              emissiveIntensity: 0.55,
              metalness: 0.7,
              roughness: 0.25,
            })
          );
          mesh.position.set(item.x, 0.75, item.z);
          scene.add(mesh);
          lootMeshes.set(item.id, mesh);
        }
        if (mesh) {
          mesh.visible = !item.collected;
        }
      }
    }

    let mpClient: MultiplayerClient | null = null;

    async function loadArena(resolvedMapId: MapId) {
      if (builtMap) {
        builtMap.dispose();
        builtMap = null;
      }
      activeMapId = resolvedMapId;
      builtMap = await buildCombatMap(renderer, scene, resolvedMapId, quality);
      if (disposed) return;

      // Load viewmodel weapons once
      if (!slots[0].rig) {
        for (let i = 0; i < 2; i++) {
          const s = slots[i];
          const rig = await createRiggedWeapon(s.spec.glbPath, {
            anisotropy: quality.anisotropy,
            envMapIntensity: quality.envMapIntensity * 1.25,
          });
          await rig.applyFinish(weaponFinish, quality.anisotropy);
          if (i === 0) await rig.setAttachments(attachments);
          if (disposed) return;
          rig.root.scale.setScalar(0.32);
          rig.root.rotation.set(0, Math.PI, 0);
          rig.root.visible = i === activeSlot;
          viewmodelAnchor.add(rig.root);
          s.rig = rig;
        }
      }
    }

    function applyServerActors(actors: RemoteActorSnapshot[]) {
      const selfId = mpClient?.playerId;
      const seen = new Set<string>();
      for (const a of actors) {
        if (a.id === selfId) {
          kills = a.kills;
          score = kills * 150;
          continue;
        }
        seen.add(a.id);
        const existing = remoteActors.get(a.id);
        if (!existing) {
          ensureRemoteActor(a);
        } else {
          existing.targetPos.set(a.x, a.y, a.z);
          existing.targetYaw = a.yaw;
          if (existing.alive && !a.alive) {
            existing.alive = false;
            switchAnim(existing, /death|sad|idle/i, 1.0);
          } else if (!existing.alive && a.alive) {
            existing.alive = true;
            existing.deathTilt = 0;
            existing.root.rotation.x = 0;
          }
          if (existing.alive) {
            if (a.stance === "sprinting") switchAnim(existing, /run|walk/i, 1.15);
            else switchAnim(existing, /idle|stand/i, 1.0);
          }
        }
      }
      for (const [id, ent] of remoteActors.entries()) {
        if (!seen.has(id)) {
          scene.remove(ent.root);
          remoteActors.delete(id);
        }
      }
    }

    if (mode === "classic") {
      loadArena(mapId).then(() => {
        if (builtMap) {
          playerPos.copy(builtMap.spawnPoints[0]);
          // Classic mode populates local arena bots via server-synced snapshot or offline fallback
          builtMap.enemySpawns.forEach((sp, i) => {
            ensureRemoteActor({
              id: `classic_bot_${i}`,
              callsign: `HOSTILE-${i + 1}`,
              x: sp.x,
              y: sp.y,
              z: sp.z,
              yaw: 0,
              stance: "sprinting",
              weaponId: "rifle_assault_east",
              operatorId: i % 2 === 0 ? "vanguard_soldier" : "sentinel_unit",
              hp: 100,
              armor: 50,
              alive: true,
              kills: 0,
              isBot: true,
            });
          });
        }
      });
    } else {
      // Connect immediately to authoritative WebSocket Multiplayer / Battle Royale IA Server
      mpClient = new MultiplayerClient(
        {
          mode,
          requestedMapId: mapId,
          callsign: "CMDR-VANGUARD",
          operatorId,
          weaponId: primaryWeaponId,
        },
        {
          onInit(msg: RoomInitPayload) {
            if (disposed) return;
            aiArenaReason = msg.aiReason;
            brZone = msg.zone;
            if (onAiMapResolved && msg.mapId !== activeMapId) {
              onAiMapResolved(msg.mapId, msg.aiReason);
            }
            const selfSnap = msg.actors.find((a) => a.id === msg.playerId);
            if (selfSnap) playerPos.set(selfSnap.x, 0, selfSnap.z);
            loadArena(msg.mapId).then(() => {
              applyServerActors(msg.actors);
              syncLootMeshes(msg.loot);
            });
          },
          onSync(msg: StateSyncPayload) {
            if (disposed) return;
            brZone = msg.zone;
            aliveSurvivors = msg.aliveSurvivors;
            totalSurvivors = msg.totalSurvivors;
            connectedHumans = msg.connectedHumans;
            if (msg.winnerId && mode === "battle_royale") {
              victoryState =
                msg.winnerId === mpClient?.playerId ? "victory" : victoryState;
            }
            applyServerActors(msg.actors);
            syncLootMeshes(msg.loot);
          },
          onKillFeed(entry: KillFeedItem) {
            killFeed.unshift(entry);
            if (killFeed.length > 5) killFeed.pop();
          },
          onSelfDamaged(hp: number, arm: number) {
            health = hp;
            armor = arm;
            soundEngine.play(AUDIO_ASSETS.hurt, 0.7);
            if (health <= 0) {
              deaths += 1;
              if (mode === "battle_royale") {
                victoryState = "eliminated";
              } else {
                health = 100;
                armor = 100;
                mpClient?.sendRespawnRequest();
              }
            }
          },
          onPingUpdate(rtt: number, conn: boolean) {
            pingMs = rtt;
            serverConnected = conn;
          },
        }
      );
    }

    function swapWeapon() {
      if (reloadTimer > 0) reloadTimer = 0;
      activeSlot = activeSlot === 0 ? 1 : 0;
      slots.forEach((s, idx) => {
        if (s.rig) s.rig.root.visible = idx === activeSlot;
      });
      onActiveWeaponChange(slots[activeSlot].spec);
      soundEngine.play(AUDIO_ASSETS.uiClick, 0.7);
    }

    function startReload() {
      const slot = slots[activeSlot];
      if (reloadTimer > 0 || slot.ammoInMag >= slot.spec.magSize || slot.ammoReserve <= 0) {
        return;
      }
      reloadTimer = slot.spec.reloadTimeSec;
      slot.rig?.triggerReload(slot.spec.reloadTimeSec);
      soundEngine.play(AUDIO_ASSETS.uiBack, 0.55);
    }

    function spawnTracer(start: THREE.Vector3, end: THREE.Vector3) {
      const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
      const mat = new THREE.LineBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.75,
      });
      const line = new THREE.Line(geo, mat);
      scene.add(line);
      tracers.push({ line, age: 0 });
    }

    function fireWeapon() {
      if (victoryState !== "playing") return;
      const slot = slots[activeSlot];
      if (reloadTimer > 0 || fireCooldown > 0) return;
      if (slot.ammoInMag <= 0) {
        startReload();
        return;
      }

      slot.ammoInMag -= 1;
      fireCooldown = 60 / slot.spec.fireRateRpm;
      slot.rig?.triggerFire();
      recoilPitch += slot.spec.recoilKick * (attachments.grip && activeSlot === 0 ? 0.75 : 1);
      recoilBack = Math.min(0.085, recoilBack + 0.042);

      soundEngine.play(
        slot.spec.fireSoundPath,
        attachments.muzzle && activeSlot === 0 ? 0.52 : 0.9,
        0.04
      );

      const muzzleWorld = new THREE.Vector3();
      if (slot.rig) {
        slot.rig.muzzleWorldAnchor.getWorldPosition(muzzleWorld);
        vfx.spawnMuzzleFlash(muzzleWorld);
      }

      const pellets = slot.spec.pelletCount ?? 1;
      const spreadFactor =
        (rightMouseDown || touchRef.current.aiming ? 0.35 : 1.0) *
        (attachments.grip && activeSlot === 0 ? 0.72 : 1.0);

      for (let p = 0; p < pellets; p++) {
        const dir = new THREE.Vector3(
          (Math.random() - 0.5) * slot.spec.spreadRad * spreadFactor,
          (Math.random() - 0.5) * slot.spec.spreadRad * spreadFactor,
          -1
        )
          .normalize()
          .applyQuaternion(camera.quaternion);

        raycaster.set(camera.position, dir);
        raycaster.far = slot.spec.rangeMeters;

        const targets: THREE.Object3D[] = [];
        remoteActors.forEach((a) => {
          if (a.alive) targets.push(a.root);
        });
        if (builtMap) {
          builtMap.barrels.forEach((br) => {
            if (!br.exploded) targets.push(br.mesh);
          });
          targets.push(builtMap.group);
        }

        const hits = raycaster.intersectObjects(targets, true);
        if (hits.length > 0) {
          const hit = hits[0];
          if (p === 0 && muzzleWorld.lengthSq() > 0) {
            spawnTracer(muzzleWorld, hit.point);
          }
          const normal = hit.face
            ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
            : new THREE.Vector3(0, 1, 0);
          vfx.spawnImpactSparks(hit.point, normal);

          const actorId = hit.object.userData.actorId as string | undefined;
          if (actorId) {
            hitmarkerTimer = 0.16;
            soundEngine.play(AUDIO_ASSETS.impacts[0], 0.65);
            if (mpClient) {
              mpClient.sendHit(actorId, slot.spec.damage, slot.spec.name);
            } else {
              // Classic solo local hit
              const ent = remoteActors.get(actorId);
              if (ent) {
                kills += 1;
                score += 100;
                ent.alive = false;
                switchAnim(ent, /death|sad|idle/i, 1.0);
                window.setTimeout(() => {
                  if (!disposed && builtMap) {
                    const sp =
                      builtMap.enemySpawns[
                        Math.floor(Math.random() * builtMap.enemySpawns.length)
                      ];
                    ent.targetPos.copy(sp);
                    ent.root.position.copy(sp);
                    ent.root.rotation.x = 0;
                    ent.alive = true;
                    switchAnim(ent, /run|walk/i, 1.0);
                  }
                }, 3800);
              }
            }
          } else if (builtMap) {
            const bIdx = builtMap.barrels.findIndex((br) => {
              let cur: THREE.Object3D | null = hit.object;
              while (cur) {
                if (cur === br.mesh) return true;
                cur = cur.parent;
              }
              return false;
            });
            if (bIdx >= 0) {
              builtMap.barrels[bIdx].hp -= slot.spec.damage;
              if (builtMap.barrels[bIdx].hp <= 0 && !builtMap.barrels[bIdx].exploded) {
                const br = builtMap.barrels[bIdx];
                br.exploded = true;
                br.mesh.visible = false;
                vfx.spawnExplosion(br.position);
                soundEngine.play(AUDIO_ASSETS.explosions[0], 0.95);
              }
            }
          }
        }
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      keys.add(e.code);
      if (pausedRef.current) return;
      if (e.code === "KeyR") startReload();
      if (e.code === "KeyC") crouching = !crouching;
      if (e.code === "KeyI") slots[activeSlot].rig?.triggerInspect();
      if (e.code === "KeyQ" || e.code === "Digit1" || e.code === "Digit2") swapWeapon();
      if (e.code === "Space" && grounded) {
        vy = 6.2;
        grounded = false;
        soundEngine.play(AUDIO_ASSETS.jump, 0.7);
      }
      if (e.code === "KeyF" && grounded && slideTimer <= 0) {
        slideTimer = 0.55;
        slideDir.set(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    const onMouseMove = (e: MouseEvent) => {
      if (!pointerLocked || pausedRef.current) return;
      yaw -= e.movementX * 0.0022;
      pitch = THREE.MathUtils.clamp(
        pitch - e.movementY * 0.0022,
        -Math.PI * 0.44,
        Math.PI * 0.44
      );
    };
    const onMouseDown = (e: MouseEvent) => {
      soundEngine.unlock();
      if (pausedRef.current || victoryState !== "playing") return;
      if (e.button === 0) {
        mouseDown = true;
        if (!pointerLocked && window.matchMedia("(pointer: fine)").matches) {
          renderer.domElement.requestPointerLock?.();
        }
      } else if (e.button === 2) {
        rightMouseDown = true;
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) mouseDown = false;
      if (e.button === 2) rightMouseDown = false;
    };
    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onPointerLockChange = () => {
      pointerLocked = document.pointerLockElement === renderer.domElement;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("mousemove", onMouseMove);
    renderer.domElement.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    renderer.domElement.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("pointerlockchange", onPointerLockChange);

    const clock = new THREE.Clock();
    let hudEmitTimer = 0;
    let netSyncTimer = 0;

    const animate = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);

      if (!pausedRef.current) {
        matchElapsedSec += dt;

        const t = touchRef.current;
        if (t.lookDeltaX !== 0 || t.lookDeltaY !== 0) {
          yaw -= t.lookDeltaX * 0.0042;
          pitch = THREE.MathUtils.clamp(
            pitch - t.lookDeltaY * 0.0042,
            -Math.PI * 0.44,
            Math.PI * 0.44
          );
          t.lookDeltaX = 0;
          t.lookDeltaY = 0;
        }
        if (t.requestJump && grounded) {
          vy = 6.2;
          grounded = false;
          soundEngine.play(AUDIO_ASSETS.jump, 0.7);
        }
        t.requestJump = false;
        if (t.requestReload) startReload();
        t.requestReload = false;
        if (t.requestCrouchToggle) crouching = !crouching;
        t.requestCrouchToggle = false;
        if (t.requestSlide && grounded && slideTimer <= 0) {
          slideTimer = 0.55;
          slideDir.set(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize();
        }
        t.requestSlide = false;
        if (t.requestSwap) swapWeapon();
        t.requestSwap = false;
        if (t.requestInspect) slots[activeSlot].rig?.triggerInspect();
        t.requestInspect = false;

        let forward = (keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0) + t.moveY;
        let strafe = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0) + t.moveX;
        const moveMag = Math.hypot(forward, strafe);
        if (moveMag > 1) {
          forward /= moveMag;
          strafe /= moveMag;
        }

        const isAiming = rightMouseDown || t.aiming;
        const sprinting =
          (keys.has("ShiftLeft") || t.sprinting) &&
          forward > 0.25 &&
          !isAiming &&
          !crouching;

        const speed =
          victoryState !== "playing"
            ? 0
            : slideTimer > 0
            ? 12.2
            : crouching
            ? 3.8
            : sprinting
            ? 9.2
            : isAiming
            ? 4.4
            : 6.4;

        const moveVec = new THREE.Vector3();
        if (slideTimer > 0) {
          slideTimer = Math.max(0, slideTimer - dt);
          moveVec.copy(slideDir).multiplyScalar(speed * dt);
        } else {
          const sinY = Math.sin(yaw);
          const cosY = Math.cos(yaw);
          moveVec.x = (-sinY * forward + cosY * strafe) * speed * dt;
          moveVec.z = (-cosY * forward - sinY * strafe) * speed * dt;
        }

        playerPos.x += moveVec.x;
        playerPos.z += moveVec.z;

        if (builtMap) resolveCircleAABB(playerPos, 0.58, builtMap.colliders);

        vy -= 17.5 * dt;
        playerPos.y += vy * dt;
        if (playerPos.y <= 0) {
          playerPos.y = 0;
          vy = 0;
          grounded = true;
        }

        // Check nearby Loot Crates auto-pickup
        lootMeshes.forEach((mesh, lootId) => {
          mesh.rotation.y += dt * 1.8;
          if (mesh.visible) {
            const d = Math.hypot(
              playerPos.x - mesh.position.x,
              playerPos.z - mesh.position.z
            );
            if (d < 1.8) {
              mesh.visible = false;
              mpClient?.sendPickupLoot(lootId);
              soundEngine.play(AUDIO_ASSETS.uiConfirm, 0.8);
              health = Math.min(100, health + 25);
              armor = Math.min(100, armor + 25);
              slots[activeSlot].ammoReserve += 30;
            }
          }
        });

        // Update Battle Royale Storm Cylinder
        if (brZone) {
          stormWall.visible = true;
          stormWall.position.set(brZone.centerX, 16, brZone.centerZ);
          stormWall.scale.set(brZone.currentRadius, 1, brZone.currentRadius);
        } else {
          stormWall.visible = false;
        }

        if (grounded && Math.abs(moveVec.x) + Math.abs(moveVec.z) > 0.015) {
          footstepAccum += Math.hypot(moveVec.x, moveVec.z);
          if (footstepAccum >= (sprinting ? 2.1 : 2.55)) {
            footstepAccum = 0;
            const bank =
              activeMapId === "military_desert"
                ? AUDIO_ASSETS.footstepsSand
                : AUDIO_ASSETS.footstepsStone;
            soundEngine.play(bank[Math.floor(Math.random() * bank.length)], 0.38, 0.08);
          }
          bobPhase += dt * (sprinting ? 13 : 9);
        } else {
          bobPhase += dt * 1.6;
        }

        if (reloadTimer > 0) {
          reloadTimer = Math.max(0, reloadTimer - dt);
          if (reloadTimer === 0) {
            const s = slots[activeSlot];
            const load = Math.min(s.spec.magSize - s.ammoInMag, s.ammoReserve);
            s.ammoInMag += load;
            s.ammoReserve -= load;
          }
        }

        fireCooldown = Math.max(0, fireCooldown - dt);
        if (mouseDown || t.firing) fireWeapon();

        recoilPitch = THREE.MathUtils.lerp(recoilPitch, 0, Math.min(1, dt * 10));
        recoilBack = THREE.MathUtils.lerp(recoilBack, 0, Math.min(1, dt * 12));
        hitmarkerTimer = Math.max(0, hitmarkerTimer - dt);

        const targetEye = slideTimer > 0 ? 0.92 : crouching ? 1.08 : 1.66;
        const smoothEye = THREE.MathUtils.lerp(
          camera.position.y - playerPos.y || targetEye,
          targetEye,
          Math.min(1, dt * 12)
        );
        camera.position.set(playerPos.x, playerPos.y + smoothEye, playerPos.z);
        camera.rotation.set(
          THREE.MathUtils.clamp(pitch + recoilPitch, -1.42, 1.42),
          yaw,
          slideTimer > 0 ? -0.14 : 0
        );

        const activeSpec = slots[activeSlot].spec;
        const targetFov = isAiming ? activeSpec.zoomFov ?? 50 : sprinting ? 78 : 72;
        if (Math.abs(camera.fov - targetFov) > 0.1) {
          camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 15));
          camera.updateProjectionMatrix();
        }

        // CODM Precision ADS Viewmodel Alignment
        const bobAmp = isAiming ? 0.0012 : moveMag > 0.1 ? 0.011 : 0.0022;
        const bobX = Math.cos(bobPhase * 0.5) * bobAmp;
        const bobY = Math.sin(bobPhase) * bobAmp;
        const reloadDip = reloadTimer > 0 ? -0.1 : 0;
        const targetVmX = isAiming ? 0.0 : sprinting ? 0.11 : 0.21;
        const targetVmY = (isAiming ? -0.118 : sprinting ? -0.21 : -0.19) + reloadDip;
        const targetVmZ = (isAiming ? -0.3 : -0.44) + recoilBack;

        viewmodelAnchor.position.x = THREE.MathUtils.lerp(
          viewmodelAnchor.position.x,
          targetVmX + bobX,
          Math.min(1, dt * 18)
        );
        viewmodelAnchor.position.y = THREE.MathUtils.lerp(
          viewmodelAnchor.position.y,
          targetVmY + bobY,
          Math.min(1, dt * 18)
        );
        viewmodelAnchor.position.z = THREE.MathUtils.lerp(
          viewmodelAnchor.position.z,
          targetVmZ,
          Math.min(1, dt * 18)
        );
        slots[activeSlot].rig?.updateAnimation(dt, { isAiming, isSprinting: sprinting, moveMag });

        // Smooth interpolation of remote players & server-authoritative bots
        remoteActors.forEach((ent) => {
          if (ent.mixer) ent.mixer.update(dt);
          ent.root.position.lerp(ent.targetPos, Math.min(1, dt * 14));
          ent.root.rotation.y = ent.targetYaw;
          if (!ent.alive && !ent.isRobot) {
            ent.root.rotation.x = THREE.MathUtils.lerp(
              ent.root.rotation.x,
              -Math.PI / 2,
              Math.min(1, dt * 9)
            );
          }
        });

        // Fade tracers
        for (let i = tracers.length - 1; i >= 0; i--) {
          tracers[i].age += dt;
          if (tracers[i].age > 0.07) {
            scene.remove(tracers[i].line);
            tracers[i].line.geometry.dispose();
            (tracers[i].line.material as THREE.Material).dispose();
            tracers.splice(i, 1);
          }
        }

        vfx.update(dt);

        // 20 Hz Network Position Sync
        netSyncTimer += dt;
        if (mpClient && netSyncTimer >= 0.05) {
          netSyncTimer = 0;
          mpClient.sendMove({
            x: playerPos.x,
            y: playerPos.y,
            z: playerPos.z,
            yaw,
            stance:
              slideTimer > 0
                ? "sliding"
                : crouching
                ? "crouching"
                : sprinting
                ? "sprinting"
                : "standing",
            weaponId: slots[activeSlot].spec.id,
          });
        }

        hudEmitTimer += dt;
        if (hudEmitTimer >= 0.075) {
          hudEmitTimer = 0;
          const slot = slots[activeSlot];
          onHudUpdate({
            health: Math.max(0, Math.round(health)),
            maxHealth: 100,
            armor: Math.max(0, Math.round(armor)),
            maxArmor: 100,
            ammoInMag: slot.ammoInMag,
            ammoReserve: slot.ammoReserve,
            isReloading: reloadTimer > 0,
            isInspecting: slot.rig?.isInspecting() ?? false,
            stance:
              slideTimer > 0
                ? "sliding"
                : crouching
                ? "crouching"
                : sprinting
                ? "sprinting"
                : "standing",
            isAiming,
            kills,
            deaths,
            score,
            wave: brZone?.phase ?? 1,
            hitmarkerActive: hitmarkerTimer > 0,
            pointerLocked,
            playerPos: { x: playerPos.x, z: playerPos.z, yaw },
            enemies: Array.from(remoteActors.values()).map((a) => ({
              x: a.root.position.x,
              z: a.root.position.z,
              alive: a.alive,
              isHuman: !a.isBot,
            })),
            matchElapsedSec,
            pingMs,
            serverConnected,
            connectedHumans,
            aliveSurvivors,
            totalSurvivors,
            zone: brZone,
            aiArenaReason,
            killFeed: [...killFeed],
            victoryState,
          });
        }
      }

      renderer.render(scene, camera);
      rafId = scheduleNextFrame(animate, isSoftwareGl);
    };

    rafId = scheduleNextFrame(animate, isSoftwareGl);

    const ro = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = container.clientWidth || 1280;
      const h = container.clientHeight || 720;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      disposed = true;
      mpClient?.dispose();
      cancelScheduledFrame(rafId, isSoftwareGl);
      ro.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("mousemove", onMouseMove);
      renderer.domElement.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      renderer.domElement.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("pointerlockchange", onPointerLockChange);
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      vfx.dispose();
      builtMap?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [
    mapId,
    mode,
    operatorId,
    primaryWeaponId,
    secondaryWeaponId,
    weaponFinish,
    attachments,
    qualityLevel,
  ]);

  return <div ref={containerRef} className="absolute inset-0 w-full h-full touch-none" />;
}
