import {
  extractLocalFallbackUrl,
  resolveGameAssetUrl,
} from "./assetResolver";

class SoundEngine {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();
  public volume = 0.78;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public async preload(urls: string[]): Promise<void> {
    await Promise.all(urls.map((u) => this.loadBuffer(u)));
  }

  private async fetchArrayBufferWithFallback(resolvedUrl: string): Promise<ArrayBuffer> {
    try {
      const res = await fetch(resolvedUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.arrayBuffer();
    } catch (err) {
      const fallback = extractLocalFallbackUrl(resolvedUrl);
      if (!fallback) throw err;
      const res2 = await fetch(fallback);
      if (!res2.ok) throw new Error(`HTTP ${res2.status}`);
      return await res2.arrayBuffer();
    }
  }

  private loadBuffer(url: string): Promise<AudioBuffer | null> {
    if (this.buffers.has(url)) return Promise.resolve(this.buffers.get(url)!);
    if (this.loading.has(url)) return this.loading.get(url)!;
    const ctx = this.ensureContext();
    if (!ctx) return Promise.resolve(null);

    const resolved = resolveGameAssetUrl(url);
    const p = this.fetchArrayBufferWithFallback(resolved)
      .then((buf) => ctx.decodeAudioData(buf))
      .then((decoded) => {
        this.buffers.set(url, decoded);
        return decoded;
      })
      .catch(() => null);

    this.loading.set(url, p);
    return p;
  }

  public async play(url: string, gainScale = 1.0, pitchJitter = 0.04) {
    if (this.muted || this.volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    let buffer = this.buffers.get(url);
    if (!buffer) {
      buffer = (await this.loadBuffer(url)) ?? undefined;
      if (!buffer) return;
    }

    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      if (pitchJitter > 0) {
        src.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitchJitter;
      }
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, this.volume * gainScale));
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(0);
    } catch {
      // Audio decode/start ignored on ununlocked mobile context
    }
  }
}

export const soundEngine = new SoundEngine();
