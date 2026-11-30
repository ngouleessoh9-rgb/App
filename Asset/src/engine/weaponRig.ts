import * as THREE from "three";
import { assetLoader } from "./assetLoader";
import { WEAPON_FINISHES } from "./assetCatalog";
import type { WeaponAttachments, WeaponFinishId } from "../types/fps";

export interface RiggedWeaponInstance {
  root: THREE.Group;
  boltBone: THREE.Object3D | null;
  triggerBone: THREE.Object3D | null;
  chargingHandleBone: THREE.Object3D | null;
  magazineBone: THREE.Object3D | null;
  scopeAnchor: THREE.Object3D | null;
  muzzleAnchor: THREE.Object3D | null;
  gripAnchor: THREE.Object3D | null;
  muzzleWorldAnchor: THREE.Object3D;
  updateAnimation: (
    dt: number,
    pose?: { isAiming?: boolean; isSprinting?: boolean; moveMag?: number }
  ) => void;
  triggerFire: () => void;
  triggerReload: (durationSec: number) => void;
  triggerInspect: () => void;
  isInspecting: () => boolean;
  applyFinish: (finish: WeaponFinishId, anisotropy: number) => Promise<void>;
  setAttachments: (att: WeaponAttachments) => Promise<void>;
}

const ATTACHMENT_TAG = "__fps_attachment__";

async function buildScopeMesh(): Promise<THREE.Object3D> {
  const group = new THREE.Group();
  group.name = ATTACHMENT_TAG;
  try {
    const { scene } = await assetLoader.instantiateModel(
      "/GAME_ASSETS/WEAPONS/WEAPON_TEXTURES/blaster-kit/blaster-g.glb",
      { castShadow: true }
    );
    scene.scale.set(0.085, 0.06, 0.14);
    scene.position.set(0, 0.018, 0);
    group.add(scene);
  } catch {
    // Fallback composed metallic optic housing
  }
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.016, 0.068, 16),
    new THREE.MeshStandardMaterial({ color: 0x1b2028, metalness: 0.85, roughness: 0.3 })
  );
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 0.022, 0);
  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.012, 16),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.95,
      metalness: 0.95,
      roughness: 0.1,
    })
  );
  lens.position.set(0, 0.022, 0.035);
  group.add(body, lens);
  return group;
}

function buildSuppressorMesh(): THREE.Object3D {
  const group = new THREE.Group();
  group.name = ATTACHMENT_TAG;
  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.014, 0.135, 16),
    new THREE.MeshStandardMaterial({ color: 0x202630, metalness: 0.88, roughness: 0.34 })
  );
  tube.rotation.x = Math.PI / 2;
  tube.position.set(0, 0, 0.068);
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 0.024, 16),
    new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.92, roughness: 0.25 })
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0, 0.012);
  group.add(tube, collar);
  return group;
}

function buildGripMesh(): THREE.Object3D {
  const group = new THREE.Group();
  group.name = ATTACHMENT_TAG;
  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(0.024, 0.012, 0.052),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.45 })
  );
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.013, 0.072, 12),
    new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.3, roughness: 0.78 })
  );
  stem.position.set(0, -0.04, 0);
  stem.rotation.x = -0.15;
  group.add(rail, stem);
  return group;
}

function clearAttachmentChildren(anchor: THREE.Object3D | null) {
  if (!anchor) return;
  for (let i = anchor.children.length - 1; i >= 0; i--) {
    if (anchor.children[i].name === ATTACHMENT_TAG) {
      anchor.remove(anchor.children[i]);
    }
  }
}

export async function createRiggedWeapon(
  glbPath: string,
  opts?: { anisotropy?: number; envMapIntensity?: number }
): Promise<RiggedWeaponInstance> {
  const { scene } = await assetLoader.instantiateModel(glbPath, {
    castShadow: true,
    receiveShadow: true,
    envMapIntensity: opts?.envMapIntensity ?? 1.15,
  });

  const root = new THREE.Group();
  const animPivot = new THREE.Group();
  animPivot.add(scene);
  root.add(animPivot);

  const boltBone = scene.getObjectByName("Bolt") ?? null;
  const triggerBone = scene.getObjectByName("Trigger") ?? null;
  const chargingHandleBone = scene.getObjectByName("Charging Handle") ?? null;
  const magazineBone = scene.getObjectByName("Magazine") ?? null;
  const scopeAnchor =
    scene.getObjectByName("Attach_Scope") ??
    scene.getObjectByName("Attach_Rail.Top") ??
    null;
  const muzzleAnchor = scene.getObjectByName("Attach_Muzzle") ?? null;
  const gripAnchor = scene.getObjectByName("Attach_Rail.Bottom") ?? null;

  const muzzleWorldAnchor = new THREE.Object3D();
  if (muzzleAnchor) {
    muzzleAnchor.add(muzzleWorldAnchor);
  } else {
    muzzleWorldAnchor.position.set(0, 0.06, 0.48);
    animPivot.add(muzzleWorldAnchor);
  }

  const basePos = {
    bolt: boltBone ? boltBone.position.clone() : null,
    charge: chargingHandleBone ? chargingHandleBone.position.clone() : null,
    mag: magazineBone ? magazineBone.position.clone() : null,
    triggerRot: triggerBone ? triggerBone.rotation.clone() : null,
  };

  let fireTimer = 0;
  let reloadTimer = 0;
  let reloadDuration = 1.8;
  let inspectTimer = 0;
  const inspectDuration = 2.8;

  return {
    root,
    boltBone,
    triggerBone,
    chargingHandleBone,
    magazineBone,
    scopeAnchor,
    muzzleAnchor,
    gripAnchor,
    muzzleWorldAnchor,
    triggerFire() {
      fireTimer = 0.095;
      inspectTimer = 0;
    },
    triggerReload(durationSec: number) {
      reloadDuration = Math.max(0.4, durationSec);
      reloadTimer = reloadDuration;
      inspectTimer = 0;
    },
    triggerInspect() {
      if (reloadTimer <= 0) {
        inspectTimer = inspectDuration;
      }
    },
    isInspecting() {
      return inspectTimer > 0;
    },
    updateAnimation(dt: number, pose) {
      // Bolt + Trigger Fire Cycle
      if (fireTimer > 0) {
        fireTimer = Math.max(0, fireTimer - dt);
        const phase = Math.sin((fireTimer / 0.095) * Math.PI);
        if (boltBone && basePos.bolt) {
          boltBone.position.z = basePos.bolt.z - phase * 0.048;
        }
        if (triggerBone && basePos.triggerRot) {
          triggerBone.rotation.x = basePos.triggerRot.x + phase * 0.38;
        }
      } else {
        if (boltBone && basePos.bolt) boltBone.position.copy(basePos.bolt);
        if (triggerBone && basePos.triggerRot) triggerBone.rotation.copy(basePos.triggerRot);
      }

      // Magazine Drop + Charging Handle Rack Reload
      let targetPivotRotX = 0;
      let targetPivotRotY = 0;
      let targetPivotRotZ = 0;

      if (reloadTimer > 0) {
        reloadTimer = Math.max(0, reloadTimer - dt);
        const p = 1 - reloadTimer / reloadDuration;
        targetPivotRotZ = Math.sin(p * Math.PI) * 0.38;
        targetPivotRotX = Math.sin(p * Math.PI) * 0.18;
        if (magazineBone && basePos.mag) {
          const drop = p < 0.5 ? Math.sin(p * Math.PI) : Math.sin((1 - p) * Math.PI);
          magazineBone.position.y = basePos.mag.y - drop * 0.17;
        }
        if (chargingHandleBone && basePos.charge && p > 0.72) {
          const pull = Math.sin(((p - 0.72) / 0.28) * Math.PI);
          chargingHandleBone.position.z = basePos.charge.z - pull * 0.055;
        }
      } else {
        if (magazineBone && basePos.mag) magazineBone.position.copy(basePos.mag);
        if (chargingHandleBone && basePos.charge)
          chargingHandleBone.position.copy(basePos.charge);

        // CODM Weapon Inspect Rotation
        if (inspectTimer > 0) {
          inspectTimer = Math.max(0, inspectTimer - dt);
          const p = 1 - inspectTimer / inspectDuration;
          const env = Math.sin(p * Math.PI);
          targetPivotRotY = Math.sin(p * Math.PI * 2) * 0.55 * env;
          targetPivotRotZ = 0.42 * env;
          targetPivotRotX = -0.18 * env;
        } else if (pose?.isSprinting && !pose?.isAiming) {
          // CODM Tactical Sprint Cross-Chest Cant
          targetPivotRotY = 0.52;
          targetPivotRotZ = 0.22;
          targetPivotRotX = -0.12;
        } else if (pose?.isAiming) {
          // Subtle iron/optic micro-cant leveling
          targetPivotRotY = 0;
          targetPivotRotZ = 0;
          targetPivotRotX = 0;
        }
      }

      animPivot.rotation.x = THREE.MathUtils.lerp(
        animPivot.rotation.x,
        targetPivotRotX,
        Math.min(1, dt * 14)
      );
      animPivot.rotation.y = THREE.MathUtils.lerp(
        animPivot.rotation.y,
        targetPivotRotY,
        Math.min(1, dt * 14)
      );
      animPivot.rotation.z = THREE.MathUtils.lerp(
        animPivot.rotation.z,
        targetPivotRotZ,
        Math.min(1, dt * 14)
      );
    },
    async applyFinish(finish: WeaponFinishId, anisotropy: number) {
      const cfg = WEAPON_FINISHES[finish];
      let pbrMat: THREE.MeshStandardMaterial | null = null;
      if (cfg.texDir && cfg.texPrefix) {
        pbrMat = await assetLoader.loadPBRMaterial(
          cfg.texDir,
          cfg.texPrefix,
          [2, 2],
          anisotropy,
          cfg.colorTint
        );
        pbrMat.metalness = cfg.metalness;
        pbrMat.roughness = cfg.roughness;
      }

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (finish === "factory_steel") {
            const orig = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
            if (orig && "metalness" in orig) {
              (orig as THREE.MeshStandardMaterial).envMapIntensity = 1.25;
            }
          } else if (pbrMat) {
            mesh.material = pbrMat.clone();
          }
        }
      });
    },
    async setAttachments(att: WeaponAttachments) {
      clearAttachmentChildren(scopeAnchor);
      clearAttachmentChildren(muzzleAnchor);
      clearAttachmentChildren(gripAnchor);
      if (att.scope && scopeAnchor) scopeAnchor.add(await buildScopeMesh());
      if (att.muzzle && muzzleAnchor) muzzleAnchor.add(buildSuppressorMesh());
      if (att.grip && gripAnchor) gripAnchor.add(buildGripMesh());
    },
  };
}
