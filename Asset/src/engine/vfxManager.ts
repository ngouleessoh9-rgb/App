import * as THREE from "three";
import { assetLoader } from "./assetLoader";
import { VFX_ASSETS } from "./assetCatalog";

interface ActiveParticle {
  sprite: THREE.Sprite;
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  gravity: number;
}

export class VfxManager {
  private scene: THREE.Scene;
  private particles: ActiveParticle[] = [];
  private maxParticles: number;
  private texCache = new Map<string, THREE.Texture>();

  constructor(scene: THREE.Scene, maxParticles: number) {
    this.scene = scene;
    this.maxParticles = maxParticles;
  }

  public setMaxParticles(max: number) {
    this.maxParticles = max;
  }

  private getTexture(url: string): THREE.Texture | null {
    if (this.texCache.has(url)) return this.texCache.get(url)!;
    assetLoader
      .loadTexture(url, { isColor: true })
      .then((tex) => {
        this.texCache.set(url, tex);
      })
      .catch(() => {});
    return null;
  }

  public preloadAll() {
    [
      ...VFX_ASSETS.muzzleFlash,
      ...VFX_ASSETS.sparks,
      ...VFX_ASSETS.smoke,
      ...VFX_ASSETS.explosions,
    ].forEach((u) => this.getTexture(u));
  }

  private spawnSprite(
    url: string,
    position: THREE.Vector3,
    velocity: THREE.Vector3,
    opts: {
      color?: number;
      maxAge: number;
      startScale: number;
      endScale: number;
      gravity?: number;
      additive?: boolean;
    }
  ) {
    if (this.particles.length >= this.maxParticles) {
      const oldest = this.particles.shift();
      if (oldest) {
        this.scene.remove(oldest.sprite);
        oldest.sprite.material.dispose();
      }
    }
    const tex = this.getTexture(url);
    const mat = new THREE.SpriteMaterial({
      map: tex ?? undefined,
      color: opts.color ?? 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(position);
    sprite.scale.setScalar(opts.startScale);
    this.scene.add(sprite);

    this.particles.push({
      sprite,
      velocity,
      age: 0,
      maxAge: opts.maxAge,
      startScale: opts.startScale,
      endScale: opts.endScale,
      gravity: opts.gravity ?? 0,
    });
  }

  public spawnMuzzleFlash(worldPos: THREE.Vector3) {
    const texUrl =
      VFX_ASSETS.muzzleFlash[
        Math.floor(Math.random() * VFX_ASSETS.muzzleFlash.length)
      ];
    this.spawnSprite(texUrl, worldPos, new THREE.Vector3(), {
      color: 0xffd27d,
      maxAge: 0.075,
      startScale: 0.42,
      endScale: 0.65,
      additive: true,
    });
  }

  public spawnImpactSparks(worldPos: THREE.Vector3, normal: THREE.Vector3) {
    const count = Math.max(2, Math.min(6, Math.floor(this.maxParticles / 12)));
    for (let i = 0; i < count; i++) {
      const texUrl =
        VFX_ASSETS.sparks[Math.floor(Math.random() * VFX_ASSETS.sparks.length)];
      const vel = normal
        .clone()
        .multiplyScalar(2.4 + Math.random() * 2.5)
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 3.2,
            Math.random() * 2.4,
            (Math.random() - 0.5) * 3.2
          )
        );
      this.spawnSprite(texUrl, worldPos, vel, {
        color: 0xffb347,
        maxAge: 0.26,
        startScale: 0.24,
        endScale: 0.05,
        gravity: 9.5,
        additive: true,
      });
    }
    const smokeUrl = VFX_ASSETS.smoke[0];
    this.spawnSprite(
      smokeUrl,
      worldPos.clone().addScaledVector(normal, 0.08),
      normal.clone().multiplyScalar(0.8),
      {
        color: 0xcbd5e1,
        maxAge: 0.55,
        startScale: 0.35,
        endScale: 1.05,
        gravity: -0.4,
      }
    );
  }

  public spawnExplosion(worldPos: THREE.Vector3) {
    const flash = VFX_ASSETS.explosions[0];
    this.spawnSprite(flash, worldPos.clone().add(new THREE.Vector3(0, 0.9, 0)), new THREE.Vector3(), {
      color: 0xffaa44,
      maxAge: 0.45,
      startScale: 1.8,
      endScale: 6.8,
      additive: true,
    });

    const smokeCount = Math.max(4, Math.min(10, Math.floor(this.maxParticles / 6)));
    for (let i = 0; i < smokeCount; i++) {
      const smokeUrl =
        VFX_ASSETS.smoke[Math.floor(Math.random() * VFX_ASSETS.smoke.length)];
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 5.2,
        2.0 + Math.random() * 4.5,
        (Math.random() - 0.5) * 5.2
      );
      this.spawnSprite(smokeUrl, worldPos.clone().add(new THREE.Vector3(0, 0.6, 0)), vel, {
        color: 0x475569,
        maxAge: 1.25,
        startScale: 1.2,
        endScale: 3.8,
        gravity: -0.7,
      });
    }
  }

  public update(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.scene.remove(p.sprite);
        p.sprite.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const t = p.age / p.maxAge;
      p.velocity.y -= p.gravity * dt;
      p.sprite.position.addScaledVector(p.velocity, dt);
      const scale = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      p.sprite.scale.setScalar(scale);
      p.sprite.material.opacity = Math.max(0, 1 - t * t);
    }
  }

  public dispose() {
    for (const p of this.particles) {
      this.scene.remove(p.sprite);
      p.sprite.material.dispose();
    }
    this.particles = [];
  }
}
