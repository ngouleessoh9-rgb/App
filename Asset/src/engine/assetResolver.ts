const STORAGE_KEY = "vanguard_github_assets_url";

export function normalizeGithubAssetsUrl(input: string): string {
  const raw = input.trim().replace(/\/+$/, "");
  if (!raw) return "";

  // Format court "utilisateur/depot" ou "utilisateur/depot@branche"
  const shortMatch = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:@([A-Za-z0-9_.-]+))?$/.exec(raw);
  if (shortMatch) {
    const [, user, repo, branch = "main"] = shortMatch;
    return `https://cdn.jsdelivr.net/gh/${user}/${repo}@${branch}/GAME_ASSETS`;
  }

  // URL GitHub classique (/tree/, /upload/, /blob/ ou racine) -> conversion vers jsDelivr CDN (CORS natif + rapide)
  const ghWebMatch = /^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/(?:tree|upload|blob)\/([^/]+)(?:\/(.*))?)?\/?$/.exec(
    raw
  );
  if (ghWebMatch) {
    const [, user, repo, branch = "main", subPath = "GAME_ASSETS"] = ghWebMatch;
    const cleanSub = subPath.replace(/^\/+|\/+$/g, "") || "GAME_ASSETS";
    return `https://cdn.jsdelivr.net/gh/${user}/${repo}@${branch}/${cleanSub}`;
  }

  return raw;
}

export function getConfiguredGithubAssetsUrl(): string {
  if (typeof window !== "undefined") {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored !== null) {
      return normalizeGithubAssetsUrl(stored);
    }
  }
  const envVal = (import.meta.env?.VITE_GITHUB_ASSETS_BASE_URL as string | undefined) ?? "";
  return normalizeGithubAssetsUrl(envVal);
}

export function setConfiguredGithubAssetsUrl(value: string): string {
  const normalized = normalizeGithubAssetsUrl(value);
  if (typeof window !== "undefined") {
    if (normalized) {
      window.localStorage.setItem(STORAGE_KEY, normalized);
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }
  return normalized;
}

export function resolveGameAssetUrl(url: string): string {
  if (!url.startsWith("/GAME_ASSETS/")) return url;
  const base = getConfiguredGithubAssetsUrl();
  if (!base) return url;
  const rel = url.slice("/GAME_ASSETS/".length);
  const encodedRel = rel
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  return `${base}/${encodedRel}`;
}

export function extractLocalFallbackUrl(resolvedUrl: string): string | null {
  if (resolvedUrl.startsWith("/GAME_ASSETS/")) return null;
  const idx = resolvedUrl.indexOf("/GAME_ASSETS/");
  if (idx === -1) return null;
  try {
    return decodeURI(resolvedUrl.slice(idx));
  } catch {
    return resolvedUrl.slice(idx);
  }
}
