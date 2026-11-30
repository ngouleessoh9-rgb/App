import { useEffect, useRef } from "react";
import * as THREE from "three";
import { assetLoader } from "../../engine/assetLoader";
import {
  MAP_CATALOG,
  OPERATOR_CATALOG,
  WEAPON_CATALOG,
} from "../../engine/assetCatalog";
import { createRiggedWeapon } from "../../engine/weaponRig";
import {
  applyQualityToRenderer,
  cancelScheduledFrame,
  detectSoftwareWebGL,
  QUALITY_PROFILES,
  scheduleNextFrame,
} from "../../engine/qualityProfiles";
import type {
  MapId,
  QualityLevel,
  WeaponAttachments,
  WeaponFinishId,
} from "../../types/fps";

interface LobbyCanvasProps {
  operatorId: string;
  weaponId: string;
  weaponFinish: WeaponFinishId;
  attachments: WeaponAttachments;
  gasMaskEquipped: boolean;
  mapId: MapId;
  qualityLevel: QualityLevel;
}

export function LobbyCanvas({
  operatorId,
  weaponId,
  weaponFinish,
  attachments,
  gasMaskEquipped,
  mapId,
  qualityLevel,
}: LobbyCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);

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
    scene.fog = new THREE.FogExp2(0x0c111a, 0.032);

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 1280) / (container.clientHeight || 720),
      0.1,
      140
    );
    camera.position.set(1.15, 1.52, 4.1);
    camera.lookAt(0.15, 1.08, 0);

    // Tactical 3-Point + Volumetric Rim Lighting
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.65);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe7c2, 2.2);
    keyLight.position.set(3.5, 5.5, 4.5);
    keyLight.castShadow = quality.shadowsEnabled;
    keyLight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    scene.add(keyLight);

    const rimLight = new THREE.SpotLight(0x38bdf8, 12, 16, Math.PI / 4, 0.6);
    rimLight.position.set(-3.2, 3.0, -3.5);
    scene.add(rimLight);

    const warmAccent = new THREE.PointLight(0xf59e0b, 6, 10);
    warmAccent.position.set(2.4, 1.2, -1.8);
    scene.add(warmAccent);

    let mixer: THREE.AnimationMixer | null = null;
    const actions: Record<string, THREE.AnimationAction> = {};
    let activeAction: THREE.AnimationAction | null = null;
    let dustPoints: THREE.Points | null = null;

    async function setupScene() {
      const mapSpec = MAP_CATALOG.find((m) => m.id === mapId) ?? MAP_CATALOG[0];
      await assetLoader.applyHDRIEnvironment(renderer, scene, mapSpec.hdriPath, true);
      if (disposed) return;

      // PBR Tactical Hangar Pad
      const padMat = await assetLoader.loadPBRMaterial(
        "/GAME_ASSETS/TEXTURES/CONCRETE/Concrete034",
        "Concrete034_2K-JPG",
        [6, 6],
        quality.anisotropy,
        0x9ca3af
      );
      const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 48), padMat);
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      scene.add(floor);

      const trimMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xb45309,
        emissiveIntensity: 0.45,
        metalness: 0.85,
        roughness: 0.25,
      });
      const dais = new THREE.Mesh(
        new THREE.CylinderGeometry(1.18, 1.32, 0.08, 36),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.35 })
      );
      dais.position.y = 0.04;
      dais.receiveShadow = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.018, 12, 48), trimMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.085;
      scene.add(dais, ring);

      // Background Industrial Hangar Props (real GLBs, no cubes)
      try {
        const bgBuilds = [
          {
            url: "/GAME_ASSETS/ENVIRONMENTS/MILITARY_BASES/industrial/shipping-container-a.glb",
            pos: [-4.6, 0, -4.5] as [number, number, number],
            rotY: 0.55,
            scale: 2.3,
          },
          {
            url: "/GAME_ASSETS/ENVIRONMENTS/MILITARY_BASES/Barrel_01_1k.glb",
            pos: [-2.1, 0, -2.2] as [number, number, number],
            rotY: 0.2,
            scale: 1.15,
          },
          {
            url: "/GAME_ASSETS/ENVIRONMENTS/MILITARY_BASES/barrier_half_gltf.glb",
            pos: [2.8, 0, -2.8] as [number, number, number],
            rotY: -0.65,
            scale: 1.2,
          },
        ];
        await Promise.all(
          bgBuilds.map(async (b) => {
            const { scene: prop } = await assetLoader.instantiateModel(b.url, {
              castShadow: quality.shadowsEnabled,
              receiveShadow: true,
              envMapIntensity: quality.envMapIntensity,
            });
            if (disposed) return;
            prop.position.set(...b.pos);
            prop.rotation.y = b.rotY;
            prop.scale.setScalar(b.scale);
            scene.add(prop);
          })
        );
      } catch {
        // Non-fatal prop skip
      }

      // Rigged 3D Soldier / Operator on Center Platform
      const op =
        OPERATOR_CATALOG.find((o) => o.id === operatorId) ?? OPERATOR_CATALOG[0];
      const { scene: charScene, animations } = await assetLoader.instantiateModel(
        op.glbPath,
        {
          castShadow: quality.shadowsEnabled,
          receiveShadow: true,
          envMapIntensity: quality.envMapIntensity * 1.15,
        }
      );
      if (disposed) return;

      charScene.scale.setScalar(op.scale);
      charScene.position.set(0.25, 0.08, 0);
      charScene.rotation.y = 0.28;
      scene.add(charScene);

      // Attach primary 3D weapon onto Soldier's right hand bone
      const wSpec =
        WEAPON_CATALOG.find((w) => w.id === weaponId) ?? WEAPON_CATALOG[0];
      const handBone =
        charScene.getObjectByName("mixamorig:RightHand") ??
        charScene.getObjectByName("Hand.R");
      if (handBone) {
        const wRig = await createRiggedWeapon(wSpec.glbPath, {
          anisotropy: quality.anisotropy,
          envMapIntensity: quality.envMapIntensity,
        });
        await wRig.applyFinish(weaponFinish, quality.anisotropy);
        await wRig.setAttachments(attachments);
        if (disposed) return;

        if (op.id === "sentinel_unit") {
          wRig.root.scale.setScalar(1.9);
          wRig.root.position.set(0.05, 0.05, 0.15);
          wRig.root.rotation.set(Math.PI / 2, 0, 0);
        } else {
          // Mixamo bone scale is ~100x
          wRig.root.scale.setScalar(95);
          wRig.root.position.set(-4, 14, 4);
          wRig.root.rotation.set(Math.PI * 0.45, Math.PI * 0.05, Math.PI * 0.48);
        }
        handBone.add(wRig.root);
      }

      // Optional Tactical Gas Mask on Head Bone
      if (gasMaskEquipped && op.supportsGasMask) {
        const headBone = charScene.getObjectByName("mixamorig:Head");
        if (headBone) {
          try {
            const { scene: mask } = await assetLoader.instantiateModel(
              "/GAME_ASSETS/CHARACTERS/OPERATORS/old_gas_mask_1k.glb",
              { castShadow: true }
            );
            if (!disposed) {
              mask.scale.setScalar(48);
              mask.position.set(0, 7, 10);
              headBone.add(mask);
            }
          } catch {
            // Optional mask skip
          }
        }
      }

      // Smooth AnimationMixer with seamless Idle <-> Walk/Pose transitions
      if (animations.length > 0) {
        mixer = new THREE.AnimationMixer(charScene);
        animations.forEach((clip) => {
          actions[clip.name] = mixer!.clipAction(clip);
        });
        const idleName =
          animations.find((a) => /idle/i.test(a.name))?.name ?? animations[0].name;
        activeAction = actions[idleName];
        activeAction.play();
      }

      // Atmospheric drifting dust motes (bounded by quality profile)
      const count = Math.min(90, Math.max(18, quality.maxParticles));
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 9;
        positions[i * 3 + 1] = 0.3 + Math.random() * 3.4;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 7;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        color: 0xfde68a,
        size: 0.03,
        transparent: true,
        opacity: 0.48,
      });
      dustPoints = new THREE.Points(geo, mat);
      scene.add(dustPoints);
    }

    setupScene();

    const clock = new THREE.Clock();
    let elapsed = 0;
    let swapped = false;

    const animate = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt;

      if (mixer) {
        mixer.update(dt);
        // Subtle live crossFade between Idle and Sneak/Walk preview every 9s
        if (!swapped && elapsed > 9 && actions["Walk"]) {
          swapped = true;
          const prev = activeAction;
          const next = actions["Walk"];
          next.reset().setEffectiveTimeScale(0.7).play();
          if (prev && prev !== next) prev.crossFadeTo(next, 0.45, true);
          activeAction = next;
          window.setTimeout(() => {
            if (disposed || !actions["Idle"]) return;
            const p = activeAction;
            const i = actions["Idle"];
            i.reset().play();
            if (p && p !== i) p.crossFadeTo(i, 0.55, true);
            activeAction = i;
          }, 2600);
        }
      }

      // Subtle cinematic breathing camera sway
      camera.position.x = 1.15 + Math.sin(elapsed * 0.35) * 0.14;
      camera.position.y = 1.52 + Math.cos(elapsed * 0.5) * 0.04;
      camera.lookAt(0.18, 1.08, 0);

      if (dustPoints) {
        dustPoints.rotation.y = elapsed * 0.03;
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
      cancelScheduledFrame(rafId, isSoftwareGl);
      ro.disconnect();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [operatorId, weaponId, weaponFinish, attachments, gasMaskEquipped, mapId, qualityLevel]);

  return <div ref={containerRef} className="absolute inset-0 w-full h-full" />;
}
