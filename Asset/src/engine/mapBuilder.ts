import * as THREE from "three";
import { assetLoader } from "./assetLoader";
import { MAP_CATALOG } from "./assetCatalog";
import type { MapId, QualityProfileConfig } from "../types/fps";

export interface MapCollider {
  box: THREE.Box3;
  tag: "building" | "prop" | "barrier";
}

export interface ExplosiveBarrel {
  id: string;
  mesh: THREE.Object3D;
  position: THREE.Vector3;
  hp: number;
  exploded: boolean;
}

export interface BuiltMapResult {
  group: THREE.Group;
  colliders: MapCollider[];
  barrels: ExplosiveBarrel[];
  spawnPoints: THREE.Vector3[];
  enemySpawns: THREE.Vector3[];
  sunLight: THREE.DirectionalLight;
  dispose: () => void;
}

interface PlacementSpec {
  url: string;
  pos: [number, number, number];
  rotY?: number;
  scale?: number;
  collider?: boolean;
  isBarrel?: boolean;
  lodDist?: number;
}

function getPlacementsForMap(mapId: MapId): PlacementSpec[] {
  const B = "/GAME_ASSETS/ENVIRONMENTS/BUILDINGS";
  const U = "/GAME_ASSETS/ENVIRONMENTS/URBAN_AREAS";
  const UC = "/GAME_ASSETS/ENVIRONMENTS/URBAN_AREAS/commercial";
  const MB = "/GAME_ASSETS/ENVIRONMENTS/MILITARY_BASES";
  const MBI = "/GAME_ASSETS/ENVIRONMENTS/MILITARY_BASES/industrial";
  const R = "/GAME_ASSETS/ENVIRONMENTS/ROADS";
  const T = "/GAME_ASSETS/ENVIRONMENTS/TERRAIN";
  const V = "/GAME_ASSETS/ENVIRONMENTS/VEGETATION";

  const sharedPerimeterBarriers: PlacementSpec[] = [
    { url: `${MB}/barrier_half_gltf.glb`, pos: [-12, 0, -8], rotY: 0.2, scale: 1.4, collider: true },
    { url: `${MB}/barrier_half_gltf.glb`, pos: [12, 0, 8], rotY: -0.4, scale: 1.4, collider: true },
    { url: `${R}/construction-barrier.glb`, pos: [-4, 0, 14], rotY: 0, scale: 2.0, collider: true },
    { url: `${R}/construction-barrier.glb`, pos: [6, 0, -14], rotY: Math.PI / 2, scale: 2.0, collider: true },
  ];

  switch (mapId) {
    case "military_base":
      return [
        // Hangars & Command Center
        { url: `${MBI}/building-a.glb`, pos: [-26, 0, -24], rotY: 0, scale: 5.2, collider: true },
        { url: `${MBI}/building-c.glb`, pos: [26, 0, -24], rotY: Math.PI, scale: 5.2, collider: true },
        { url: `${B}/building-sample-tower-a.glb`, pos: [0, 0, -34], rotY: 0, scale: 4.0, collider: true },
        { url: `${MBI}/building-f.glb`, pos: [-28, 0, 22], rotY: Math.PI / 2, scale: 4.8, collider: true },
        { url: `${MBI}/building-h.glb`, pos: [28, 0, 22], rotY: -Math.PI / 2, scale: 4.8, collider: true },
        // Shipping containers & tactical cover
        { url: `${MBI}/shipping-container-a.glb`, pos: [-10, 0, -14], rotY: 0.15, scale: 3.4, collider: true },
        { url: `${MBI}/shipping-container-b.glb`, pos: [11, 0, -10], rotY: -0.2, scale: 3.4, collider: true },
        { url: `${MBI}/shipping-container-a.glb`, pos: [-9, 0, 14], rotY: 1.5, scale: 3.4, collider: true },
        { url: `${MB}/cannon_01_1k.glb`, pos: [0, 0, -18], rotY: 0, scale: 1.5, collider: true },
        { url: `${R}/vehicle_spacetruck.glb`, pos: [14, 0, 16], rotY: -0.7, scale: 1.5, collider: true },
        { url: `${B}/rollershutter_door_1k.glb`, pos: [-20, 0, -24], rotY: Math.PI / 2, scale: 1.2 },
        // Explosive barrels
        { url: `${MB}/Barrel_01_1k.glb`, pos: [-5, 0, -6], scale: 1.3, isBarrel: true, collider: true },
        { url: `${MB}/Barrel_01_1k.glb`, pos: [8, 0, 4], scale: 1.3, isBarrel: true, collider: true },
        { url: `${MB}/Barrel_01_1k.glb`, pos: [-15, 0, 6], scale: 1.3, isBarrel: true, collider: true },
        { url: `${R}/light-square-double.glb`, pos: [0, 0, 0], scale: 3.5 },
        ...sharedPerimeterBarriers,
      ];

    case "abandoned_city":
      return [
        { url: `${B}/building-sample-tower-b.glb`, pos: [-24, 0, -24], rotY: 0.1, scale: 4.4, collider: true },
        { url: `${B}/building-sample-house-b.glb`, pos: [24, 0, -22], rotY: -0.3, scale: 4.2, collider: true },
        { url: `${UC}/building-d.glb`, pos: [-26, 0, 18], rotY: Math.PI / 2, scale: 4.6, collider: true },
        { url: `${UC}/building-g.glb`, pos: [25, 0, 20], rotY: -Math.PI / 2, scale: 4.6, collider: true },
        { url: `${R}/vehicle_car_police.glb`, pos: [-7, 0, -4], rotY: 0.85, scale: 1.4, collider: true },
        { url: `${R}/vehicle_car_sedan.glb`, pos: [8, 0, -12], rotY: -1.1, scale: 1.4, collider: true },
        { url: `${R}/vehicle_ambulance.glb`, pos: [2, 0, 17], rotY: 2.2, scale: 1.45, collider: true },
        { url: `${U}/dumpster.glb`, pos: [-14, 0, 8], rotY: 0.4, scale: 2.2, collider: true },
        { url: `${U}/fire_hydrant_1k.glb`, pos: [12, 0, 3], scale: 1.4 },
        { url: `${V}/Dead Tree.glb`, pos: [-16, 0, -10], scale: 1.8, lodDist: 45 },
        { url: `${V}/Dead Tree.glb`, pos: [18, 0, 10], scale: 1.9, lodDist: 45 },
        { url: `${MB}/Barrel_01_1k.glb`, pos: [4, 0, -6], scale: 1.3, isBarrel: true, collider: true },
        { url: `${MB}/Barrel_01_1k.glb`, pos: [-11, 0, -15], scale: 1.3, isBarrel: true, collider: true },
        ...sharedPerimeterBarriers,
      ];

    case "industrial_zone":
      return [
        { url: `${MBI}/building-d.glb`, pos: [-26, 0, -22], rotY: 0, scale: 5.5, collider: true },
        { url: `${MBI}/building-l.glb`, pos: [26, 0, -22], rotY: Math.PI, scale: 5.5, collider: true },
        { url: `${MBI}/chimney-large.glb`, pos: [-28, 0, 0], scale: 5.0, collider: true },
        { url: `${MBI}/chimney-medium.glb`, pos: [28, 0, 4], scale: 4.8, collider: true },
        { url: `${MBI}/detail-tank-large.glb`, pos: [0, 0, -26], scale: 4.6, collider: true },
        { url: `${MBI}/detail-tank.glb`, pos: [-12, 0, 16], scale: 4.2, collider: true },
        { url: `${MBI}/shipping-container-b.glb`, pos: [10, 0, -6], rotY: 0.3, scale: 3.5, collider: true },
        { url: `${MBI}/shipping-container-a.glb`, pos: [-10, 0, -4], rotY: -0.25, scale: 3.5, collider: true },
        { url: `${B}/modular_airduct_rectangular_01_1k.glb`, pos: [0, 4.2, -16], scale: 2.2 },
        { url: `${R}/vehicle_spacetruck_large.glb`, pos: [14, 0, 18], rotY: -0.9, scale: 1.5, collider: true },
        { url: `${MB}/Barrel_01_1k.glb`, pos: [2, 0, 6], scale: 1.3, isBarrel: true, collider: true },
        { url: `${MB}/Barrel_01_1k.glb`, pos: [-7, 0, -12], scale: 1.3, isBarrel: true, collider: true },
        { url: `${MB}/Barrel_01_1k.glb`, pos: [16, 0, -10], scale: 1.3, isBarrel: true, collider: true },
        ...sharedPerimeterBarriers,
      ];

    case "military_desert":
      return [
        { url: `${MBI}/building-b.glb`, pos: [-24, 0, -22], rotY: 0.4, scale: 4.8, collider: true },
        { url: `${B}/building-sample-tower-c.glb`, pos: [24, 0, -24], rotY: -0.3, scale: 4.2, collider: true },
        { url: `${MBI}/shipping-container-a.glb`, pos: [0, 0, -14], rotY: 0, scale: 3.6, collider: true },
        { url: `${MBI}/shipping-container-b.glb`, pos: [-14, 0, 10], rotY: 1.1, scale: 3.4, collider: true },
        { url: `${MB}/cannon_01_1k.glb`, pos: [12, 0, -8], rotY: -2.4, scale: 1.6, collider: true },
        { url: `${V}/Rock Medium.glb`, pos: [-18, 0, -6], scale: 2.6, collider: true, lodDist: 45 },
        { url: `${V}/Rock Medium.glb`, pos: [18, 0, 12], scale: 2.8, collider: true, lodDist: 45 },
        { url: `${V}/Dead Tree.glb`, pos: [-22, 0, 22], scale: 1.8, lodDist: 40 },
        { url: `${V}/Dead Tree.glb`, pos: [8, 0, 24], scale: 1.6, lodDist: 40 },
        { url: `${MB}/Barrel_01_1k.glb`, pos: [-4, 0, 4], scale: 1.3, isBarrel: true, collider: true },
        { url: `${MB}/Barrel_01_1k.glb`, pos: [9, 0, -2], scale: 1.3, isBarrel: true, collider: true },
        ...sharedPerimeterBarriers,
      ];

    case "village":
      return [
        { url: `${U}/building-type-a.glb`, pos: [-22, 0, -20], rotY: 0.2, scale: 4.5, collider: true },
        { url: `${U}/building-type-f.glb`, pos: [22, 0, -20], rotY: -0.2, scale: 4.5, collider: true },
        { url: `${U}/building-type-l.glb`, pos: [-22, 0, 18], rotY: 1.4, scale: 4.5, collider: true },
        { url: `${U}/building-type-p.glb`, pos: [22, 0, 18], rotY: -1.4, scale: 4.5, collider: true },
        { url: `${B}/building-sample-house-a.glb`, pos: [0, 0, -28], rotY: 0, scale: 4.2, collider: true },
        { url: `${U}/fence-1x4.glb`, pos: [-8, 0, -8], rotY: 0.4, scale: 3.2, collider: true },
        { url: `${U}/fence-1x4.glb`, pos: [8, 0, 8], rotY: -0.4, scale: 3.2, collider: true },
        { url: `${V}/Pine.glb`, pos: [-14, 0, -2], scale: 2.2, lodDist: 42 },
        { url: `${V}/Pine.glb`, pos: [14, 0, -4], rotY: 1.2, scale: 2.4, lodDist: 42 },
        { url: `${V}/Bush with Flowers.glb`, pos: [-6, 0, 22], scale: 1.9, lodDist: 42 },
        { url: `${V}/Bush.glb`, pos: [6, 0, -14], scale: 1.8, lodDist: 35 },
        { url: `${V}/Bush.glb`, pos: [-12, 0, 10], scale: 1.7, lodDist: 35 },
        { url: `${R}/vehicle_car_hatchback.glb`, pos: [2, 0, 14], rotY: 1.1, scale: 1.4, collider: true },
        { url: `${MB}/Barrel_01_1k.glb`, pos: [0, 0, 0], scale: 1.3, isBarrel: true, collider: true },
        ...sharedPerimeterBarriers,
      ];

    case "port_zone":
      return [
        { url: `${T}/modular_wooden_pier_1k.glb`, pos: [0, 0, 24], rotY: 0, scale: 1.6, collider: true },
        { url: `${T}/modular_wooden_pier_1k.glb`, pos: [-14, 0, 24], rotY: 0, scale: 1.6, collider: true },
        { url: `${T}/ocean_buoy_1k.glb`, pos: [-10, -0.35, 36], scale: 1.5 },
        { url: `${T}/lateral_sea_marker_1k.glb`, pos: [14, -0.35, 37], scale: 1.5 },
        { url: `${MBI}/building-e.glb`, pos: [-25, 0, -20], rotY: 0, scale: 5.0, collider: true },
        { url: `${MBI}/building-k.glb`, pos: [25, 0, -20], rotY: Math.PI, scale: 5.0, collider: true },
        { url: `${MBI}/shipping-container-a.glb`, pos: [-10, 0, -6], rotY: 0, scale: 3.6, collider: true },
        { url: `${MBI}/shipping-container-b.glb`, pos: [10, 0, -6], rotY: 0, scale: 3.6, collider: true },
        { url: `${MBI}/shipping-container-a.glb`, pos: [-12, 0, 8], rotY: 1.57, scale: 3.6, collider: true },
        { url: `${MB}/Barrel_01_1k.glb`, pos: [0, 0, 6], scale: 1.3, isBarrel: true, collider: true },
        { url: `${MB}/Barrel_01_1k.glb`, pos: [14, 0, 4], scale: 1.3, isBarrel: true, collider: true },
        ...sharedPerimeterBarriers,
      ];

    case "urban_complex":
      return [
        { url: `${UC}/building-skyscraper-a.glb`, pos: [-28, 0, -26], rotY: 0, scale: 5.5, collider: true },
        { url: `${UC}/building-skyscraper-b.glb`, pos: [28, 0, -26], rotY: Math.PI, scale: 5.5, collider: true },
        { url: `${UC}/building-skyscraper-c.glb`, pos: [-28, 0, 24], rotY: Math.PI / 2, scale: 5.2, collider: true },
        { url: `${UC}/building-skyscraper-d.glb`, pos: [28, 0, 24], rotY: -Math.PI / 2, scale: 5.2, collider: true },
        { url: `${B}/building-sample-tower-d.glb`, pos: [0, 0, -32], rotY: 0, scale: 4.5, collider: true },
        { url: `${R}/road-bridge.glb`, pos: [0, 0, 0], rotY: Math.PI / 2, scale: 4.2, collider: true },
        { url: `${R}/vehicle_car_police.glb`, pos: [-10, 0, -10], rotY: 0.6, scale: 1.45, collider: true },
        { url: `${R}/vehicle_hatchback-sports.glb`, pos: [11, 0, 11], rotY: -2.2, scale: 1.45, collider: true },
        { url: `${U}/utility_box_01_1k.glb`, pos: [-14, 0, 4], scale: 1.3, collider: true },
        { url: `${U}/fire_hydrant_1k.glb`, pos: [14, 0, -4], scale: 1.4 },
        { url: `${R}/light-curved-double.glb`, pos: [0, 0, 14], scale: 3.6 },
        { url: `${MB}/Barrel_01_1k.glb`, pos: [-6, 0, 8], scale: 1.3, isBarrel: true, collider: true },
        { url: `${MB}/Barrel_01_1k.glb`, pos: [7, 0, -8], scale: 1.3, isBarrel: true, collider: true },
        ...sharedPerimeterBarriers,
      ];
  }
}

export async function buildCombatMap(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  mapId: MapId,
  quality: QualityProfileConfig
): Promise<BuiltMapResult> {
  const spec = MAP_CATALOG.find((m) => m.id === mapId) ?? MAP_CATALOG[0];
  const group = new THREE.Group();
  const colliders: MapCollider[] = [];
  const barrels: ExplosiveBarrel[] = [];

  // 1. HDRI Skybox & IBL
  await assetLoader.applyHDRIEnvironment(renderer, scene, spec.hdriPath, true);
  scene.fog = new THREE.FogExp2(
    spec.fogColor,
    0.0085 / Math.max(0.6, quality.fogDistanceScale)
  );

  // 2. Lighting
  const hemi = new THREE.HemisphereLight(spec.ambientSky, spec.ambientGround, 0.72);
  group.add(hemi);

  const sunLight = new THREE.DirectionalLight(spec.sunColor, spec.sunIntensity);
  sunLight.position.set(34, 48, 26);
  sunLight.castShadow = quality.shadowsEnabled;
  sunLight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 140;
  sunLight.shadow.camera.left = -45;
  sunLight.shadow.camera.right = 45;
  sunLight.shadow.camera.top = 45;
  sunLight.shadow.camera.bottom = -45;
  sunLight.shadow.bias = -0.0005;
  group.add(sunLight);

  // 3. PBR Ground Plane (tiled)
  const groundMat = await assetLoader.loadPBRMaterial(
    spec.groundTextureDir,
    spec.groundTexturePrefix,
    [22, 22],
    quality.anisotropy,
    0xffffff
  );
  const groundGeo = new THREE.PlaneGeometry(120, 120);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // Port Zone Ocean Water Surface
  if (spec.waterLevel !== undefined) {
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0c4a6e,
      metalness: 0.75,
      roughness: 0.16,
      transparent: true,
      opacity: 0.88,
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(160, 75), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, spec.waterLevel, 54);
    water.receiveShadow = true;
    group.add(water);
  }

  // Perimeter Boundary Walls with PBR Masonry/Metal
  const wallMat = await assetLoader.loadPBRMaterial(
    spec.wallTextureDir,
    spec.wallTexturePrefix,
    [16, 2],
    quality.anisotropy,
    0xdbe4ee
  );
  const arenaHalf = 42;
  const wallSpecs: Array<[number, number, number, number, number]> = [
    [0, 2.5, -arenaHalf, arenaHalf * 2, 1.5],
    [0, 2.5, arenaHalf, arenaHalf * 2, 1.5],
    [-arenaHalf, 2.5, 0, 1.5, arenaHalf * 2],
    [arenaHalf, 2.5, 0, 1.5, arenaHalf * 2],
  ];
  wallSpecs.forEach(([x, y, z, w, d]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 5, d), wallMat);
    mesh.position.set(x, y, z);
    mesh.castShadow = quality.shadowsEnabled;
    mesh.receiveShadow = true;
    group.add(mesh);
    colliders.push({
      box: new THREE.Box3().setFromObject(mesh),
      tag: "barrier",
    });
  });

  // 4. Instantiate Real GLB Assets (capped gracefully by propDensity on Low)
  const placements = getPlacementsForMap(mapId);
  const limit = Math.max(
    8,
    Math.round(placements.length * quality.propDensity)
  );
  const activePlacements = placements.slice(0, limit);

  await Promise.all(
    activePlacements.map(async (p, idx) => {
      try {
        const { scene: obj } = await assetLoader.instantiateModel(p.url, {
          castShadow: quality.shadowsEnabled,
          receiveShadow: quality.shadowsEnabled,
          envMapIntensity: quality.envMapIntensity,
        });
        obj.position.set(p.pos[0], p.pos[1], p.pos[2]);
        if (p.rotY) obj.rotation.y = p.rotY;
        if (p.scale) obj.scale.setScalar(p.scale);

        // Ground snap so no object floats
        obj.updateMatrixWorld(true);
        const bbox = new THREE.Box3().setFromObject(obj);
        if (Number.isFinite(bbox.min.y)) {
          obj.position.y += p.pos[1] - bbox.min.y;
        }
        obj.updateMatrixWorld(true);

        if (p.lodDist) {
          const lod = new THREE.LOD();
          lod.position.copy(obj.position);
          obj.position.set(0, 0, 0);
          lod.addLevel(obj, 0);
          lod.addLevel(new THREE.Object3D(), p.lodDist * quality.lodDistanceScale);
          group.add(lod);
        } else {
          group.add(obj);
        }

        if (p.isBarrel) {
          // Tint barrel red hazard band for tactical readability
          obj.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const m = child as THREE.Mesh;
              const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
              if (mat && mat.color) {
                const cloned = mat.clone();
                cloned.color.lerp(new THREE.Color(0xc2410c), 0.55);
                m.material = cloned;
              }
            }
          });
          barrels.push({
            id: `barrel_${idx}`,
            mesh: obj,
            position: new THREE.Vector3(p.pos[0], p.pos[1] + 0.75, p.pos[2]),
            hp: 55,
            exploded: false,
          });
        }

        if (p.collider) {
          const box = new THREE.Box3().setFromObject(obj);
          // Trim slightly on Y so player feet don't snag on flat overhangs
          if (!box.isEmpty()) {
            colliders.push({
              box,
              tag: p.isBarrel ? "prop" : "building",
            });
          }
        }
      } catch (err) {
        console.warn(`Map GLB failed to load (${p.url}):`, err);
      }
    })
  );

  scene.add(group);

  return {
    group,
    colliders,
    barrels,
    sunLight,
    spawnPoints: [new THREE.Vector3(0, 0, 26)],
    enemySpawns: [
      new THREE.Vector3(-18, 0, -14),
      new THREE.Vector3(18, 0, -14),
      new THREE.Vector3(0, 0, -24),
      new THREE.Vector3(-20, 0, 6),
      new THREE.Vector3(20, 0, 6),
    ],
    dispose() {
      scene.remove(group);
      groundGeo.dispose();
      groundMat.dispose();
      wallMat.dispose();
    },
  };
}
