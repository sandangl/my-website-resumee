/**
 * JSON-driven hover model & photo configuration for neofetch spec rows and sub-tokens.
 * Loaded from `./assets/neofetch-models.json` independently of `portfolio.json`.
 */

import { DOT_COUNT_NEOFETCH } from '../scene/dotBudget';

export type MediaColorMode = 'palette' | 'rgb';
export type MediaAssetType = 'auto' | 'model' | 'photo';
export type PhotoBgMask = 'alpha' | 'auto' | 'dark' | 'light' | 'none';

export interface PhotoSamplingOptions {
  /** 2.5D Z-relief amplitude from luminance / depthMap (0 = flat 2D plane). Default: 0.22 */
  depth?: number;
  /** Optional grayscale depth map URL under `public/` */
  depthMap?: string;
  /** Foreground extraction mode for images. Default: 'alpha' */
  bgMask?: PhotoBgMask;
  /** Alpha or background color-distance threshold [0..1]. Default: 0.12 */
  bgThreshold?: number;
  /** Invert luminance values (helpful for dark-ink logos in palette mode). Default: false */
  invertLuma?: boolean;
}

export interface NeofetchMediaEntry {
  /** Asset URL under `public/` (.glb/.gltf/.obj/.ply/.bin or .png/.jpg/.jpeg/.webp/.svg/.avif). Null disables hover. */
  src?: string | null;
  /** Explicit asset type ('auto' infers from file extension). Default: 'auto' */
  type?: MediaAssetType;
  /** Caption displayed in `.dothead-meta` while hovered */
  label?: string;
  /** 'palette' maps shading to active terminal theme; 'rgb' preserves photo/mesh RGB colors */
  colorMode?: MediaColorMode;
  /** Uniform scale multiplier around normalized [-1..1] bounds. Default: 1.0 */
  scale?: number;
  /** Euler rotation [pitchDeg, yawDeg, rollDeg] in degrees. Default: [0, 0, 0] */
  rotation?: [number, number, number];
  /** Position offset [x, y, z] in stage space. Default: [0, 0, 0] */
  offset?: [number, number, number];
  /** Total dot budget (surface + ambient mist); defaults to DOT_COUNT_NEOFETCH */
  targetPoints?: number;
  /** Photo / 2D image point-cloud sampling options */
  photo?: PhotoSamplingOptions;
  /** Optional sub-voice token mappings (e.g. individual technologies inside `Stack`) */
  tokens?: Record<string, NeofetchMediaEntry | null>;
}

export interface NeofetchModelsDefaults {
  hoverDelayMs: number;
  leaveDelayMs: number;
  colorMode: MediaColorMode;
  targetPoints: number;
}

export interface NeofetchModelsConfig {
  defaults?: Partial<NeofetchModelsDefaults>;
  specs?: Record<string, NeofetchMediaEntry | null>;
}

export interface SpecValueSegment {
  text: string;
  isSeparator: boolean;
  tokenKey?: string;
  entry?: NeofetchMediaEntry | null;
}

export const DEFAULT_NEOFETCH_MODELS_DEFAULTS: NeofetchModelsDefaults = {
  hoverDelayMs: 90,
  leaveDelayMs: 65,
  colorMode: 'palette',
  targetPoints: DOT_COUNT_NEOFETCH,
};

export let NEOFETCH_MODELS: Required<NeofetchModelsConfig> & {
  resolvedDefaults: NeofetchModelsDefaults;
} = {
  defaults: { ...DEFAULT_NEOFETCH_MODELS_DEFAULTS },
  specs: {},
  resolvedDefaults: { ...DEFAULT_NEOFETCH_MODELS_DEFAULTS },
};

export async function loadNeofetchModels(
  url = './assets/neofetch-models.json',
): Promise<typeof NEOFETCH_MODELS> {
  try {
    const res = await fetch(url);
    if (!res.ok) {
      return NEOFETCH_MODELS;
    }
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('text/html')) {
      return NEOFETCH_MODELS;
    }
    const raw = (await res.json()) as NeofetchModelsConfig;
    const resolvedDefaults: NeofetchModelsDefaults = {
      ...DEFAULT_NEOFETCH_MODELS_DEFAULTS,
      ...(raw.defaults ?? {}),
    };
    NEOFETCH_MODELS = {
      defaults: raw.defaults ?? {},
      specs: raw.specs ?? {},
      resolvedDefaults,
    };
  } catch {
    // Gracefully keep empty config if optional neofetch-models.json is absent
  }
  return NEOFETCH_MODELS;
}

export function hasPlayableSrc(
  entry: NeofetchMediaEntry | null | undefined,
): entry is NeofetchMediaEntry & { src: string } {
  return Boolean(entry && typeof entry.src === 'string' && entry.src.trim().length > 0);
}

export function findSpecMediaConfig(specKey: string): NeofetchMediaEntry | null {
  const specs = NEOFETCH_MODELS.specs;
  if (!specs) return null;
  if (specKey in specs) return specs[specKey] ?? null;
  const lower = specKey.trim().toLowerCase();
  for (const [k, val] of Object.entries(specs)) {
    if (k.trim().toLowerCase() === lower) {
      return val ?? null;
    }
  }
  return null;
}

export function findTokenMediaConfig(
  tokensMap: Record<string, NeofetchMediaEntry | null> | undefined,
  tokenName: string,
): { key: string; entry: NeofetchMediaEntry | null } | null {
  if (!tokensMap) return null;
  if (tokenName in tokensMap) {
    return { key: tokenName, entry: tokensMap[tokenName] ?? null };
  }
  const lower = tokenName.trim().toLowerCase();
  for (const [k, val] of Object.entries(tokensMap)) {
    if (k.trim().toLowerCase() === lower) {
      return { key: k, entry: val ?? null };
    }
  }
  return null;
}

/**
 * Splits a multi-voice spec string (such as Stack's `"Java/Quarkus · Angular/Nx · C++ · Docker · Linux"`)
 * into exact text & delimiter segments while matching configured `tokens` keys (both atomic technologies
 * like `Java`, `Quarkus`, `C++` and compound keys like `Java/Quarkus` if configured).
 */
export function tokenizeSpecValue(
  value: string,
  tokensMap?: Record<string, NeofetchMediaEntry | null>,
): SpecValueSegment[] {
  const segments: SpecValueSegment[] = [];
  const primaryParts = value.split(/(\s*·\s*)/);

  for (const part of primaryParts) {
    if (!part) continue;
    if (/^\s*·\s*$/.test(part)) {
      segments.push({ text: part, isSeparator: true });
      continue;
    }

    // If the entire `·`-separated group matches a configured key directly (e.g. "Java/Quarkus"), keep it whole
    const directMatch = findTokenMediaConfig(tokensMap, part);
    if (directMatch) {
      segments.push({
        text: part,
        isSeparator: false,
        tokenKey: directMatch.key,
        entry: directMatch.entry,
      });
      continue;
    }

    // Otherwise split further on `/` so individual technologies (`Java`, `Quarkus`, `Angular`, `Nx`) bind cleanly
    const subParts = part.split(/(\s*\/\s*)/);
    for (const sub of subParts) {
      if (!sub) continue;
      if (/^\s*\/\s*$/.test(sub)) {
        segments.push({ text: sub, isSeparator: true });
        continue;
      }
      const trimmed = sub.trim();
      if (!trimmed) {
        segments.push({ text: sub, isSeparator: true });
        continue;
      }
      const subMatch = findTokenMediaConfig(tokensMap, trimmed);
      segments.push({
        text: sub,
        isSeparator: false,
        tokenKey: subMatch?.key ?? trimmed,
        entry: subMatch?.entry ?? null,
      });
    }
  }

  return segments;
}

/** Collects all unique playable media entries across all specs and tokens for background idle warmup. */
export function listAllPlayableEntries(): Array<{
  cacheKey: string;
  entry: NeofetchMediaEntry & { src: string };
}> {
  const out: Array<{ cacheKey: string; entry: NeofetchMediaEntry & { src: string } }> = [];
  const seen = new Set<string>();

  const pushEntry = (entry: NeofetchMediaEntry | null | undefined): void => {
    if (!hasPlayableSrc(entry)) return;
    const key = buildMediaCacheKey(entry);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ cacheKey: key, entry });
  };

  for (const specEntry of Object.values(NEOFETCH_MODELS.specs)) {
    if (!specEntry) continue;
    pushEntry(specEntry);
    if (specEntry.tokens) {
      for (const tokEntry of Object.values(specEntry.tokens)) {
        pushEntry(tokEntry);
      }
    }
  }

  return out;
}

export function buildMediaCacheKey(entry: NeofetchMediaEntry): string {
  return JSON.stringify({
    src: entry.src ?? '',
    type: entry.type ?? 'auto',
    colorMode: entry.colorMode ?? NEOFETCH_MODELS.resolvedDefaults.colorMode,
    scale: entry.scale ?? 1,
    rotation: entry.rotation ?? [0, 0, 0],
    offset: entry.offset ?? [0, 0, 0],
    targetPoints: entry.targetPoints ?? NEOFETCH_MODELS.resolvedDefaults.targetPoints,
    photo: entry.photo ?? null,
  });
}
