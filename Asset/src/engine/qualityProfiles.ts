import * as THREE from "three";
import type { QualityLevel, QualityProfileConfig } from "../types/fps";

export const QUALITY_PROFILES: Record<QualityLevel, QualityProfileConfig> = {
  low: {
    id: "low",
    label: "Basse",
    description:
      "Optimisé GPU mobile entrée de gamme : résolution 0.75x, ombres désactivées, filtrage 1x, LOD agressif et limite particules 18.",
    maxPixelRatio: 0.75,
    shadowsEnabled: false,
    shadowMapSize: 512,
    anisotropy: 1,
    envMapIntensity: 0.75,
    maxParticles: 18,
    drawDistance: 105,
    lodDistanceScale: 0.55,
    fogDistanceScale: 0.7,
    propDensity: 0.55,
  },
  medium: {
    id: "medium",
    label: "Moyenne",
    description:
      "Équilibre Android 60 FPS : résolution 1.0x, ombres 1024px, anisotropie 4x, IBL HDRI complet et LOD équilibré.",
    maxPixelRatio: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    anisotropy: 4,
    envMapIntensity: 1.0,
    maxParticles: 56,
    drawDistance: 175,
    lodDistanceScale: 0.85,
    fogDistanceScale: 0.9,
    propDensity: 0.8,
  },
  high: {
    id: "high",
    label: "Élevée",
    description:
      "Qualité maximale : pixel ratio natif (jusqu'à 2x), ombres douces PCF 2048px, anisotropie max, particules 140 et distance de vue étendue.",
    maxPixelRatio: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    anisotropy: 16,
    envMapIntensity: 1.25,
    maxParticles: 140,
    drawDistance: 270,
    lodDistanceScale: 1.2,
    fogDistanceScale: 1.15,
    propDensity: 1.0,
  },
};

export function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const raw = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "")
      : String(gl.getParameter(gl.RENDERER) || "");
    return /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(raw);
  } catch {
    return false;
  }
}

export function applyQualityToRenderer(
  renderer: THREE.WebGLRenderer,
  profile: QualityProfileConfig,
  isSoftwareGl: boolean
) {
  const targetRatio = isSoftwareGl
    ? Math.min(profile.maxPixelRatio, 1.0)
    : Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio);
  renderer.setPixelRatio(targetRatio);
  renderer.shadowMap.enabled = profile.shadowsEnabled && !isSoftwareGl;
  renderer.shadowMap.type =
    profile.id === "high" ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = profile.id === "high" ? 1.08 : 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
}

export function scheduleNextFrame(
  cb: FrameRequestCallback,
  isSoftwareGl: boolean
): number {
  if (isSoftwareGl) {
    return window.setTimeout(() => cb(performance.now()), 32);
  }
  return window.requestAnimationFrame(cb);
}

export function cancelScheduledFrame(id: number, isSoftwareGl: boolean) {
  if (isSoftwareGl) window.clearTimeout(id);
  else window.cancelAnimationFrame(id);
}
