import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { assetLoader } from "../../engine/assetLoader";
import { OPERATOR_CATALOG, WEAPON_CATALOG } from "../../engine/assetCatalog";
import { createRiggedWeapon } from "../../engine/weaponRig";
import {
  applyQualityToRenderer,
  cancelScheduledFrame,
  detectSoftwareWebGL,
  QUALITY_PROFILES,
  scheduleNextFrame,
} from "../../engine/qualityProfiles";
import type { QualityLevel, WeaponFinishId } from "../../types/fps";

interface OperatorCanvasProps {
  operatorId: string;
  weaponId: string;
  weaponFinish: WeaponFinishId;
  gasMaskEquipped: boolean;
  previewAnim: string;
  qualityLevel: QualityLevel;
}

export function OperatorCanvas({
  operatorId,
  weaponId,
  weaponFinish,
  gasMaskEquipped,
  previewAnim,
  qualityLevel,
}: OperatorCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Record<string, THREE.AnimationAction>>({});
  const activeActionRef = useRef<THREE.AnimationAction | null>(null);

  useEffect(() => {
    const actions = actionsRef.current;
    const next = actions[previewAnim];
    if (next && activeActionRef.current !== next) {
      next.reset().play();
      if (activeActionRef.current) {
        activeActionRef.current.crossFadeTo(next, 0.35, true);
      }
      activeActionRef.current = next;
    }
  }, [previewAnim]);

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
    scene.background = new THREE.Color(0x0a0f18);

    const camera = new THREE.PerspectiveCamera(
      40,
      (container.clientWidth || 1280) / (container.clientHeight || 720),
      0.1,
      50
    );
    camera.position.set(0.55, 1.45, 3.15);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.8;
    controls.maxDistance = 4.6;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.target.set(0, 0.96, 0);

    const key = new THREE.DirectionalLight(0xffe9ca, 2.3);
    key.position.set(2.5, 4.2, 3.2);
    key.castShadow = quality.shadowsEnabled;
    scene.add(key);

    const rim = new THREE.SpotLight(0xf59e0b, 10, 12, Math.PI / 4, 0.55);
    rim.position.set(-2.5, 2.8, -2.5);
    scene.add(rim);

    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x111827, 0.75);
    scene.add(hemi);

    const dais = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.05, 0.08, 40),
      new THREE.MeshStandardMaterial({ color: 0x161f2e, metalness: 0.85, roughness: 0.28 })
    );
    dais.position.y = 0.04;
    dais.receiveShadow = true;
    scene.add(dais);

    async function loadOp() {
      await assetLoader.applyHDRIEnvironment(
        renderer,
        scene,
        "/GAME_ASSETS/ENVIRONMENTS/SKYBOXES/kloppenheim_02_puresky_2k.hdr",
        false
      );
      if (disposed) return;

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
      charScene.position.y = 0.08;
      scene.add(charScene);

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
        if (disposed) return;
        if (op.id === "sentinel_unit") {
          wRig.root.scale.setScalar(1.9);
          wRig.root.position.set(0.05, 0.05, 0.15);
          wRig.root.rotation.set(Math.PI / 2, 0, 0);
        } else {
          wRig.root.scale.setScalar(95);
          wRig.root.position.set(-4, 14, 4);
          wRig.root.rotation.set(Math.PI * 0.45, Math.PI * 0.05, Math.PI * 0.48);
        }
        handBone.add(wRig.root);
      }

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

      if (animations.length > 0) {
        const mixer = new THREE.AnimationMixer(charScene);
        mixerRef.current = mixer;
        const map: Record<string, THREE.AnimationAction> = {};
        animations.forEach((c) => {
          map[c.name] = mixer.clipAction(c);
        });
        actionsRef.current = map;
        const initial = map[previewAnim] ?? map[animations[0].name];
        initial.play();
        activeActionRef.current = initial;
      }
    }

    loadOp();

    const clock = new THREE.Clock();
    const animate = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      controls.update();
      if (mixerRef.current) mixerRef.current.update(dt);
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
      mixerRef.current = null;
      actionsRef.current = {};
      activeActionRef.current = null;
      cancelScheduledFrame(rafId, isSoftwareGl);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [operatorId, weaponId, weaponFinish, gasMaskEquipped, qualityLevel]);

  return <div ref={containerRef} className="absolute inset-0 w-full h-full touch-none" />;
}
