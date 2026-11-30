import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  extractLocalFallbackUrl,
  resolveGameAssetUrl,
} from "./assetResolver";

class GameAssetLoader {
  private gltfLoader = new GLTFLoader();
  private rgbeLoader = new RGBELoader();
  private textureLoader = new THREE.TextureLoader();

  private gltfCache = new Map<string, Promise<GLTF>>();
  private textureCache = new Map<string, Promise<THREE.Texture>>();
  private hdriCache = new Map<string, Promise<THREE.Texture>>();

  constructor() {
    this.gltfLoader.setCrossOrigin("anonymous");
    this.rgbeLoader.setCrossOrigin("anonymous");
    this.textureLoader.setCrossOrigin("anonymous");
  }

  public loadGLTF(url: string): Promise<GLTF> {
    const resolved = resolveGameAssetUrl(url);
    if (!this.gltfCache.has(resolved)) {
      this.gltfCache.set(
        resolved,
        new Promise((resolve, reject) => {
          this.gltfLoader.load(resolved, resolve, undefined, (err) => {
            const fallback = extractLocalFallbackUrl(resolved);
            if (fallback) {
              this.gltfLoader.load(fallback, resolve, undefined, reject);
            } else {
              reject(err);
            }
          });
        })
      );
    }
    return this.gltfCache.get(resolved)!;
  }

  public async instantiateModel(
    url: string,
    opts?: { castShadow?: boolean; receiveShadow?: boolean; envMapIntensity?: number }
  ): Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] }> {
    const gltf = await this.loadGLTF(url);
    const cloned = cloneSkinned(gltf.scene);
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.frustumCulled = true;
        if (opts?.castShadow !== undefined) mesh.castShadow = opts.castShadow;
        if (opts?.receiveShadow !== undefined) mesh.receiveShadow = opts.receiveShadow;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          if (m && "envMapIntensity" in m && opts?.envMapIntensity !== undefined) {
            (m as THREE.MeshStandardMaterial).envMapIntensity = opts.envMapIntensity;
          }
        });
      }
    });
    return {
      scene: cloned,
      animations: gltf.animations,
    };
  }

  public loadTexture(
    url: string,
    opts?: {
      isColor?: boolean;
      repeat?: [number, number];
      anisotropy?: number;
    }
  ): Promise<THREE.Texture> {
    const resolved = resolveGameAssetUrl(url);
    const cacheKey = `${resolved}|${opts?.isColor ? "srgb" : "lin"}|${opts?.repeat?.join(",") ?? "1,1"}`;
    if (!this.textureCache.has(cacheKey)) {
      const configureTex = (tex: THREE.Texture) => {
        tex.colorSpace = opts?.isColor
          ? THREE.SRGBColorSpace
          : THREE.NoColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        if (opts?.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
        if (opts?.anisotropy) tex.anisotropy = opts.anisotropy;
        tex.needsUpdate = true;
        return tex;
      };

      this.textureCache.set(
        cacheKey,
        new Promise((resolve, reject) => {
          this.textureLoader.load(
            resolved,
            (tex) => resolve(configureTex(tex)),
            undefined,
            (err) => {
              const fallback = extractLocalFallbackUrl(resolved);
              if (fallback) {
                this.textureLoader.load(
                  fallback,
                  (tex) => resolve(configureTex(tex)),
                  undefined,
                  reject
                );
              } else {
                reject(err);
              }
            }
          );
        })
      );
    }
    return this.textureCache.get(cacheKey)!;
  }

  public async loadPBRMaterial(
    dir: string,
    prefix: string,
    repeat: [number, number],
    anisotropy: number,
    tintHex = 0xffffff
  ): Promise<THREE.MeshStandardMaterial> {
    try {
      const [map, normalMap, roughnessMap] = await Promise.all([
        this.loadTexture(`${dir}/${prefix}_Color.jpg`, {
          isColor: true,
          repeat,
          anisotropy,
        }),
        this.loadTexture(`${dir}/${prefix}_NormalGL.jpg`, {
          isColor: false,
          repeat,
          anisotropy,
        }),
        this.loadTexture(`${dir}/${prefix}_Roughness.jpg`, {
          isColor: false,
          repeat,
          anisotropy,
        }),
      ]);
      return new THREE.MeshStandardMaterial({
        color: tintHex,
        map,
        normalMap,
        roughnessMap,
        roughness: 1.0,
        metalness: 0.08,
      });
    } catch {
      return new THREE.MeshStandardMaterial({
        color: tintHex,
        roughness: 0.8,
        metalness: 0.1,
      });
    }
  }

  public async applyHDRIEnvironment(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    hdriUrl: string,
    useAsBackground = true
  ): Promise<THREE.Texture> {
    const resolved = resolveGameAssetUrl(hdriUrl);
    try {
      if (!this.hdriCache.has(resolved)) {
        const toEnvMap = (rawHdr: THREE.DataTexture) => {
          const pmrem = new THREE.PMREMGenerator(renderer);
          pmrem.compileEquirectangularShader();
          const envTex = pmrem.fromEquirectangular(rawHdr).texture;
          rawHdr.dispose();
          pmrem.dispose();
          return envTex;
        };

        this.hdriCache.set(
          resolved,
          new Promise((resolve, reject) => {
            this.rgbeLoader.load(
              resolved,
              (rawHdr) => resolve(toEnvMap(rawHdr)),
              undefined,
              (err) => {
                const fallback = extractLocalFallbackUrl(resolved);
                if (fallback) {
                  this.rgbeLoader.load(
                    fallback,
                    (rawHdr) => resolve(toEnvMap(rawHdr)),
                    undefined,
                    reject
                  );
                } else {
                  reject(err);
                }
              }
            );
          })
        );
      }
      const envMap = await this.hdriCache.get(resolved)!;
      scene.environment = envMap;
      if (useAsBackground) {
        scene.background = envMap;
        scene.backgroundBlurriness = 0.06;
      }
      return envMap;
    } catch {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
      scene.environment = envTex;
      return envTex;
    }
  }
}

export const assetLoader = new GameAssetLoader();
