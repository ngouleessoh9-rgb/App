import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { assetLoader } from "../../engine/assetLoader";
import { WEAPON_CATALOG } from "../../engine/assetCatalog";
import { createRiggedWeapon, type RiggedWeaponInstance } from "../../engine/weaponRig";
import { soundEngine } from "../../engine/audioManager";
import {
  applyQualityToRenderer,
  cancelScheduledFrame,
  detectSoftwareWebGL,
  QUALITY_PROFILES,
  scheduleNextFrame,
} from "../../engine/qualityProfiles";
import type {
  QualityLevel,
  WeaponAttachments,
  WeaponFinishId,
} from "../../types/fps";

interface ArmoryCanvasProps {
  weaponId: string;
  finish: WeaponFinishId;
  attachments: WeaponAttachments;
  qualityLevel: QualityLevel;
  autoInspect: boolean;
  fireTriggerNonce: number;
  reloadTriggerNonce: number;
}

export function ArmoryCanvas({
  weaponId,
  finish,
  attachments,
  qualityLevel,
  autoInspect,
  fireTriggerNonce,
  reloadTriggerNonce,
}: ArmoryCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<RiggedWeaponInstance | null>(null);
  const autoInspectRef = useRef(autoInspect);
  autoInspectRef.current = autoInspect;

  useEffect(() => {
    if (fireTriggerNonce > 0 && rigRef.current) {
      rigRef.current.triggerFire();
      const spec = WEAPON_CATALOG.find((w) => w.id === weaponId);
      if (spec) soundEngine.play(spec.fireSoundPath, 0.85);
    }
  }, [fireTriggerNonce, weaponId]);

  useEffect(() => {
    if (reloadTriggerNonce > 0 && rigRef.current) {
      const spec = WEAPON_CATALOG.find((w) => w.id === weaponId);
      rigRef.current.triggerReload(spec?.reloadTimeSec ?? 1.8);
    }
  }, [reloadTriggerNonce, weaponId]);

  useEffect(() => {
    if (!rigRef.current) return;
    const quality = QUALITY_PROFILES[qualityLevel];
    rigRef.current.applyFinish(finish, quality.anisotropy);
  }, [finish, qualityLevel]);

  useEffect(() => {
    if (!rigRef.current) return;
    rigRef.current.setAttachments(attachments);
  }, [attachments]);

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
    scene.background = new THREE.Color(0x090d14);

    const camera = new THREE.PerspectiveCamera(
      38,
      (container.clientWidth || 1280) / (container.clientHeight || 720),
      0.05,
      50
    );
    camera.position.set(0.62, 0.24, 0.68);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 0.35;
    controls.maxDistance = 1.65;
    controls.target.set(0, 0.04, 0);

    const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
    key.position.set(2.2, 3.0, 2.4);
    key.castShadow = quality.shadowsEnabled;
    scene.add(key);

    const rim = new THREE.SpotLight(0x38bdf8, 8, 8, Math.PI / 4, 0.5);
    rim.position.set(-2.0, 1.5, -2.2);
    scene.add(rim);

    const fill = new THREE.HemisphereLight(0x94a3b8, 0x0f172a, 0.9);
    scene.add(fill);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.52, 0.04, 48),
      new THREE.MeshStandardMaterial({ color: 0x161d29, metalness: 0.85, roughness: 0.25 })
    );
    pedestal.position.y = -0.22;
    pedestal.receiveShadow = true;
    scene.add(pedestal);

    async function mount() {
      await assetLoader.applyHDRIEnvironment(
        renderer,
        scene,
        "/GAME_ASSETS/ENVIRONMENTS/SKYBOXES/urban_alley_01_2k.hdr",
        false
      );
      if (disposed) return;

      const spec =
        WEAPON_CATALOG.find((w) => w.id === weaponId) ?? WEAPON_CATALOG[0];
      const rig = await createRiggedWeapon(spec.glbPath, {
        anisotropy: quality.anisotropy,
        envMapIntensity: quality.envMapIntensity * 1.25,
      });
      if (disposed) return;

      // Normalize and center weapon on workbench
      const box = new THREE.Box3().setFromObject(rig.root);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const targetLen = 0.78;
      const scale = targetLen / maxDim;
      rig.root.scale.setScalar(scale);
      rig.root.position.set(-center.x * scale, -center.y * scale + 0.04, -center.z * scale);
      rig.root.rotation.y = Math.PI / 2;

      await rig.applyFinish(finish, quality.anisotropy);
      await rig.setAttachments(attachments);
      if (disposed) return;

      scene.add(rig.root);
      rigRef.current = rig;
    }

    mount();

    const clock = new THREE.Clock();
    const animate = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      controls.autoRotate = autoInspectRef.current;
      controls.autoRotateSpeed = 1.4;
      controls.update();

      if (rigRef.current) {
        rigRef.current.updateAnimation(dt);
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
      rigRef.current = null;
      cancelScheduledFrame(rafId, isSoftwareGl);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [weaponId, qualityLevel]);

  return <div ref={containerRef} className="absolute inset-0 w-full h-full touch-none" />;
}
