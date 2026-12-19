import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import {
  NEOFETCH_MODELS,
  buildMediaCacheKey,
  hasPlayableSrc,
  listAllPlayableEntries,
  type MediaAssetType,
  type MediaColorMode,
  type NeofetchMediaEntry,
  type PhotoSamplingOptions,
} from '../config/neofetchModels';
import { DOT_COUNT_NEOFETCH } from './dotBudget';
import { loadModelFromUrl, type HeadPointCloudData } from './headGeometry';

/** Share of the neofetch dot budget spent on surface dots; the rest is ambient mist. */
const SURFACE_SHARE = 0.9;

export interface MediaPointCloudData extends HeadPointCloudData {
  /** Per-point sRGB color [r, g, b] in 0..1 when available */
  colors?: Float32Array;
  /** True when per-point RGB drives fragment color (`colorMode: "rgb"`) */
  useRgbColor?: boolean;
  /** True for non-bust 3D models & photos so bottom [-1.05..-0.74] stays fully opaque */
  disableBustFade?: boolean;
}

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'svg', 'avif', 'gif', 'bmp']);
const MODEL_EXTENSIONS = new Set(['glb', 'gltf', 'obj', 'ply', 'bin']);

const resolvedCache = new Map<string, MediaPointCloudData>();
const inflightCache = new Map<string, Promise<MediaPointCloudData | null>>();

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStringSeed(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0 || 0x1337c0de;
}

export function getExtension(pathOrName: string): string {
  const clean = pathOrName.split('?')[0].split('#')[0];
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1).toLowerCase() : '';
}

export function inferAssetType(src: string, explicit?: MediaAssetType): 'model' | 'photo' {
  if (explicit === 'model' || explicit === 'photo') return explicit;
  const ext = getExtension(src);
  if (IMAGE_EXTENSIONS.has(ext)) return 'photo';
  if (MODEL_EXTENSIONS.has(ext)) return 'model';
  return 'model';
}

export function isSupportedDropFile(file: File): boolean {
  const ext = getExtension(file.name);
  return IMAGE_EXTENSIONS.has(ext) || MODEL_EXTENSIONS.has(ext) || file.type.startsWith('image/');
}

export function getCachedMediaCloud(entry: NeofetchMediaEntry): MediaPointCloudData | null {
  if (!hasPlayableSrc(entry)) return null;
  return resolvedCache.get(buildMediaCacheKey(entry)) ?? null;
}

export async function loadMediaFromEntry(
  entry: NeofetchMediaEntry | null | undefined,
): Promise<MediaPointCloudData | null> {
  if (!hasPlayableSrc(entry)) return null;
  const key = buildMediaCacheKey(entry);
  const hit = resolvedCache.get(key);
  if (hit) return hit;

  const existing = inflightCache.get(key);
  if (existing) return existing;

  const promise = loadUncachedMedia(entry)
    .then((cloud) => {
      inflightCache.delete(key);
      if (cloud) {
        resolvedCache.set(key, cloud);
      }
      return cloud;
    })
    .catch(() => {
      inflightCache.delete(key);
      return null;
    });

  inflightCache.set(key, promise);
  return promise;
}

/** Staggered background idle preloader so first hover explodes without network delay. */
export function warmNeofetchMediaCache(): void {
  const items = listAllPlayableEntries();
  if (!items.length) return;

  let index = 0;
  const scheduleNext = (): void => {
    if (index >= items.length) return;
    const current = items[index++];
    const run = (): void => {
      void loadMediaFromEntry(current.entry).finally(() => {
        if (index < items.length) {
          window.setTimeout(scheduleNext, 55);
        }
      });
    };

    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number })
      .requestIdleCallback;
    if (typeof ric === 'function') {
      ric(run, { timeout: 1200 });
    } else {
      window.setTimeout(run, 80);
    }
  };

  window.setTimeout(scheduleNext, 350);
}

async function loadUncachedMedia(
  entry: NeofetchMediaEntry & { src: string },
): Promise<MediaPointCloudData | null> {
  const defaults = NEOFETCH_MODELS.resolvedDefaults;
  const kind = inferAssetType(entry.src, entry.type);
  const colorMode: MediaColorMode = entry.colorMode ?? defaults.colorMode;
  const targetPoints = THREE.MathUtils.clamp(
    entry.targetPoints ?? defaults.targetPoints,
    4000,
    DOT_COUNT_NEOFETCH * 3,
  );
  const label = entry.label ?? entry.src.split('/').pop() ?? 'preview';

  if (kind === 'photo') {
    return loadPhotoUrlToCloud(entry.src, {
      label,
      colorMode,
      targetPoints,
      scale: entry.scale,
      rotation: entry.rotation,
      offset: entry.offset,
      photo: entry.photo,
    });
  }

  return loadModelUrlToCloud(entry.src, {
    label,
    colorMode,
    targetPoints,
    scale: entry.scale,
    rotation: entry.rotation,
    offset: entry.offset,
  });
}

export async function loadMediaFromDroppedFile(
  file: File,
  overrides?: Partial<NeofetchMediaEntry>,
): Promise<MediaPointCloudData> {
  const ext = getExtension(file.name);
  const isImage = IMAGE_EXTENSIONS.has(ext) || file.type.startsWith('image/');
  const label = overrides?.label ?? file.name;
  const targetPoints = overrides?.targetPoints ?? NEOFETCH_MODELS.resolvedDefaults.targetPoints;

  if (isImage) {
    const objectUrl = URL.createObjectURL(file);
    try {
      const cloud = await loadPhotoUrlToCloud(objectUrl, {
        label,
        colorMode: overrides?.colorMode ?? 'rgb',
        targetPoints,
        scale: overrides?.scale,
        rotation: overrides?.rotation,
        offset: overrides?.offset,
        photo: overrides?.photo ?? { depth: 0.22, bgMask: 'alpha', bgThreshold: 0.1 },
      });
      if (!cloud) throw new Error(`Could not sample image '${file.name}'.`);
      return cloud;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  const buffer = await file.arrayBuffer();
  const cloud = await parse3DBufferToMediaCloud(buffer, ext, {
    label,
    colorMode: overrides?.colorMode ?? 'palette',
    targetPoints,
    scale: overrides?.scale,
    rotation: overrides?.rotation,
    offset: overrides?.offset,
  });
  if (!cloud) {
    throw new Error(`Unsupported or empty 3D/image format: ${file.name}`);
  }
  return cloud;
}

/* ============================================================================
   1. 3D Model Sampler (.glb / .gltf / .obj / .ply / .bin) with Material Colors
   ============================================================================ */

interface TransformOpts {
  label: string;
  colorMode: MediaColorMode;
  /** Total dot budget (surface + ambient mist) */
  targetPoints: number;
  scale?: number;
  rotation?: [number, number, number];
  offset?: [number, number, number];
}

function applyTransformToCloud(
  positions: Float32Array,
  normals: Float32Array,
  scale = 1,
  rotation?: [number, number, number],
  offset?: [number, number, number],
): void {
  const hasRot = Boolean(rotation && (rotation[0] !== 0 || rotation[1] !== 0 || rotation[2] !== 0));
  const hasOff = Boolean(offset && (offset[0] !== 0 || offset[1] !== 0 || offset[2] !== 0));
  if (scale === 1 && !hasRot && !hasOff) return;

  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(rotation?.[0] ?? 0),
    THREE.MathUtils.degToRad(rotation?.[1] ?? 0),
    THREE.MathUtils.degToRad(rotation?.[2] ?? 0),
    'YXZ',
  );
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const ox = offset?.[0] ?? 0;
  const oy = offset?.[1] ?? 0;
  const oz = offset?.[2] ?? 0;
  const v = new THREE.Vector3();

  for (let i = 0; i < positions.length; i += 3) {
    v.set(positions[i], positions[i + 1], positions[i + 2]);
    if (hasRot) v.applyQuaternion(quat);
    v.multiplyScalar(scale);
    positions[i] = v.x + ox;
    positions[i + 1] = v.y + oy;
    positions[i + 2] = v.z + oz;

    if (hasRot) {
      v.set(normals[i], normals[i + 1], normals[i + 2]).applyQuaternion(quat).normalize();
      normals[i] = v.x;
      normals[i + 1] = v.y;
      normals[i + 2] = v.z;
    }
  }
}

async function loadModelUrlToCloud(
  url: string,
  opts: TransformOpts,
): Promise<MediaPointCloudData | null> {
  const ext = getExtension(url);
  if (ext === 'bin') {
    const base = await loadModelFromUrl(url);
    if (!base) return null;
    const positions = new Float32Array(base.positions);
    const normals = new Float32Array(base.normals);
    applyTransformToCloud(positions, normals, opts.scale ?? 1, opts.rotation, opts.offset);
    return {
      ...base,
      positions,
      normals,
      sourceLabel: opts.label || base.sourceLabel,
      disableBustFade: true,
    };
  }

  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') ?? '';
    if (ct.includes('text/html')) return null;
    const buffer = await res.arrayBuffer();
    return parse3DBufferToMediaCloud(buffer, ext, opts);
  } catch {
    return null;
  }
}

interface MeshWithColor {
  geometry: THREE.BufferGeometry;
  baseColor: THREE.Color;
  texData: ImageData | null;
}

function extractTextureData(mat: THREE.Material | undefined): ImageData | null {
  const std = mat as THREE.MeshStandardMaterial | undefined;
  const img = std?.map?.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined;
  if (!img || !('width' in img) || !img.width || !img.height) return null;
  try {
    const w = Math.min(256, img.width);
    const h = Math.min(256, img.height);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  } catch {
    return null;
  }
}

function collectColoredMeshes(root: THREE.Object3D): MeshWithColor[] {
  const out: MeshWithColor[] = [];
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const std = mat as THREE.MeshStandardMaterial | undefined;
    if (std && std.transparent && typeof std.opacity === 'number' && std.opacity < 0.2) {
      return;
    }
    const baseColor =
      std?.color instanceof THREE.Color ? std.color.clone() : new THREE.Color(0.84, 0.84, 0.86);
    // Convert linear glTF material color to display sRGB so RGB & luma read accurately
    baseColor.convertLinearToSRGB();
    const cloned = obj.geometry.clone();
    cloned.applyMatrix4(obj.matrixWorld);
    out.push({
      geometry: cloned,
      baseColor,
      texData: extractTextureData(mat),
    });
  });
  return out;
}

async function parse3DBufferToMediaCloud(
  buffer: ArrayBuffer,
  ext: string,
  opts: TransformOpts,
): Promise<MediaPointCloudData | null> {
  if (ext === 'bin') {
    const blob = new Blob([buffer]);
    const url = URL.createObjectURL(blob);
    try {
      return await loadModelUrlToCloud(url, opts);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  let meshes: MeshWithColor[] = [];
  if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    const gltf = await loader.parseAsync(buffer, '');
    meshes = collectColoredMeshes(gltf.scene);
  } else if (ext === 'obj') {
    const loader = new OBJLoader();
    const group = loader.parse(new TextDecoder().decode(buffer));
    meshes = collectColoredMeshes(group);
  } else if (ext === 'ply') {
    const loader = new PLYLoader();
    const geo = loader.parse(buffer);
    meshes = [{ geometry: geo, baseColor: new THREE.Color(0.85, 0.85, 0.88), texData: null }];
  } else {
    return null;
  }

  if (!meshes.length) return null;
  return sampleColoredMeshes(meshes, opts);
}

function sampleColoredMeshes(meshes: MeshWithColor[], opts: TransformOpts): MediaPointCloudData {
  const rand = mulberry32(hashStringSeed(opts.label));

  const rotEuler = new THREE.Euler(
    THREE.MathUtils.degToRad(opts.rotation?.[0] ?? 0),
    THREE.MathUtils.degToRad(opts.rotation?.[1] ?? 0),
    THREE.MathUtils.degToRad(opts.rotation?.[2] ?? 0),
    'YXZ',
  );
  const rotMatrix = new THREE.Matrix4().makeRotationFromEuler(rotEuler);
  const hasRot = Boolean(
    opts.rotation && (opts.rotation[0] !== 0 || opts.rotation[1] !== 0 || opts.rotation[2] !== 0),
  );

  const box = new THREE.Box3();
  for (const m of meshes) {
    if (hasRot) {
      m.geometry.applyMatrix4(rotMatrix);
    }
    if (!m.geometry.getAttribute('normal')) {
      m.geometry.computeVertexNormals();
    }
    m.geometry.computeBoundingBox();
    if (m.geometry.boundingBox) box.union(m.geometry.boundingBox);
  }

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const normScale = (1.84 / maxDim) * (opts.scale ?? 1.0);
  const ox = opts.offset?.[0] ?? 0;
  const oy = opts.offset?.[1] ?? 0;
  const oz = opts.offset?.[2] ?? 0;

  interface ColoredTri {
    ax: number; ay: number; az: number;
    bx: number; by: number; bz: number;
    cx: number; cy: number; cz: number;
    nax: number; nay: number; naz: number;
    nbx: number; nby: number; nbz: number;
    ncx: number; ncy: number; ncz: number;
    crA: number; cgA: number; cbA: number;
    crB: number; cgB: number; cbB: number;
    crC: number; cgC: number; cbC: number;
    uA: number; vA: number; uB: number; vB: number; uC: number; vC: number;
    tex: ImageData | null;
    cumArea: number;
  }

  const tris: ColoredTri[] = [];
  let totalArea = 0;
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();
  const tmpCol = new THREE.Color();

  for (const m of meshes) {
    const geo = m.geometry;
    const pos = geo.getAttribute('position');
    if (!pos) continue;
    const norm = geo.getAttribute('normal');
    const vCol = geo.getAttribute('color');
    const uv = geo.getAttribute('uv');
    const index = geo.getIndex();

    const readVCol = (idx: number): [number, number, number] => {
      if (!vCol) return [m.baseColor.r, m.baseColor.g, m.baseColor.b];
      tmpCol.setRGB(vCol.getX(idx), vCol.getY(idx), vCol.getZ(idx));
      tmpCol.convertLinearToSRGB();
      return [
        tmpCol.r * m.baseColor.r,
        tmpCol.g * m.baseColor.g,
        tmpCol.b * m.baseColor.b,
      ];
    };

    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    for (let i = 0; i < triCount; i++) {
      const ia = index ? index.getX(i * 3) : i * 3;
      const ib = index ? index.getX(i * 3 + 1) : i * 3 + 1;
      const ic = index ? index.getX(i * 3 + 2) : i * 3 + 2;

      const ax = (pos.getX(ia) - center.x) * normScale + ox;
      const ay = (pos.getY(ia) - center.y) * normScale + oy;
      const az = (pos.getZ(ia) - center.z) * normScale + oz;
      const bx = (pos.getX(ib) - center.x) * normScale + ox;
      const by = (pos.getY(ib) - center.y) * normScale + oy;
      const bz = (pos.getZ(ib) - center.z) * normScale + oz;
      const cx = (pos.getX(ic) - center.x) * normScale + ox;
      const cy = (pos.getY(ic) - center.y) * normScale + oy;
      const cz = (pos.getZ(ic) - center.z) * normScale + oz;

      ab.set(bx - ax, by - ay, bz - az);
      ac.set(cx - ax, cy - ay, cz - az);
      cross.crossVectors(ab, ac);
      const area = cross.length() * 0.5;
      if (area < 1e-8) continue;
      totalArea += area;

      const [crA, cgA, cbA] = readVCol(ia);
      const [crB, cgB, cbB] = readVCol(ib);
      const [crC, cgC, cbC] = readVCol(ic);

      tris.push({
        ax, ay, az, bx, by, bz, cx, cy, cz,
        nax: norm ? norm.getX(ia) : 0,
        nay: norm ? norm.getY(ia) : 0,
        naz: norm ? norm.getZ(ia) : 1,
        nbx: norm ? norm.getX(ib) : 0,
        nby: norm ? norm.getY(ib) : 0,
        nbz: norm ? norm.getZ(ib) : 1,
        ncx: norm ? norm.getX(ic) : 0,
        ncy: norm ? norm.getY(ic) : 0,
        ncz: norm ? norm.getZ(ic) : 1,
        crA, cgA, cbA, crB, cgB, cbB, crC, cgC, cbC,
        uA: uv ? uv.getX(ia) : 0,
        vA: uv ? uv.getY(ia) : 0,
        uB: uv ? uv.getX(ib) : 0,
        vB: uv ? uv.getY(ib) : 0,
        uC: uv ? uv.getX(ic) : 0,
        vC: uv ? uv.getY(ic) : 0,
        tex: uv ? m.texData : null,
        cumArea: totalArea,
      });
    }
  }

  const posList: number[] = [];
  const normList: number[] = [];
  const randList: number[] = [];
  const ambList: number[] = [];
  const partList: number[] = [];
  const lumaList: number[] = [];
  const colList: number[] = [];

  if (tris.length > 0 && totalArea > 0) {
    const surfaceTarget = Math.round(opts.targetPoints * SURFACE_SHARE);
    for (let i = 0; i < surfaceTarget; i++) {
      const r = rand() * totalArea;
      let lo = 0;
      let hi = tris.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (tris[mid].cumArea < r) lo = mid + 1;
        else hi = mid;
      }
      const t = tris[lo];
      let u = rand();
      let v = rand();
      if (u + v > 1) {
        u = 1 - u;
        v = 1 - v;
      }
      const w = 1 - u - v;

      const x = t.ax * w + t.bx * u + t.cx * v;
      const y = t.ay * w + t.by * u + t.cy * v;
      const z = t.az * w + t.bz * u + t.cz * v;

      let nx = t.nax * w + t.nbx * u + t.ncx * v;
      let ny = t.nay * w + t.nby * u + t.ncy * v;
      let nz = t.naz * w + t.nbz * u + t.ncz * v;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;

      let cr = t.crA * w + t.crB * u + t.crC * v;
      let cg = t.cgA * w + t.cgB * u + t.cgC * v;
      let cb = t.cbA * w + t.cbB * u + t.cbC * v;

      if (t.tex) {
        const tu = (((t.uA * w + t.uB * u + t.uC * v) % 1) + 1) % 1;
        const tv = (((t.vA * w + t.vB * u + t.vC * v) % 1) + 1) % 1;
        const px = Math.min(t.tex.width - 1, Math.floor(tu * t.tex.width));
        const py = Math.min(t.tex.height - 1, Math.floor((1 - tv) * t.tex.height));
        const pOff = (py * t.tex.width + px) * 4;
        cr *= t.tex.data[pOff] / 255;
        cg *= t.tex.data[pOff + 1] / 255;
        cb *= t.tex.data[pOff + 2] / 255;
      }

      const luma = THREE.MathUtils.clamp(0.2126 * cr + 0.7152 * cg + 0.0722 * cb, 0.04, 0.99);
      const silhouette = 1.0 - Math.max(0, nz);
      const mistAff = THREE.MathUtils.clamp(0.08 + silhouette * 0.34, 0.06, 0.78);

      posList.push(x, y, z);
      normList.push(nx, ny, nz);
      randList.push(rand(), mistAff, 0.76 + rand() * 0.56);
      ambList.push(0);
      // Map bright accent surfaces to wire/highlight catchlight in palette mode for multi-material readability
      partList.push(luma > 0.88 ? 4 : luma < 0.22 ? 1 : 0);
      lumaList.push(luma);
      colList.push(cr, cg, cb);
    }
  }

  const surfCount = posList.length / 3;
  const ambientCount = Math.max(0, opts.targetPoints - surfCount);
  for (let i = 0; i < ambientCount; i++) {
    const ptIdx = Math.floor(rand() * Math.max(1, surfCount));
    const p3 = ptIdx * 3;
    const sx = posList[p3] ?? 0;
    const sy = posList[p3 + 1] ?? 0;
    const sz = posList[p3 + 2] ?? 0;
    const nx = normList[p3] ?? 0;
    const ny = normList[p3 + 1] ?? 0;
    const nz = normList[p3 + 2] ?? 1;
    const spread = 0.04 + Math.pow(rand(), 1.5) * 0.22;

    posList.push(
      sx + nx * spread + (rand() - 0.5) * 0.08,
      sy + ny * spread + (rand() - 0.4) * 0.09,
      sz + nz * spread + (rand() - 0.5) * 0.08,
    );
    normList.push(nx, ny, nz);
    randList.push(rand(), 0.72 + rand() * 0.28, 0.82 + rand() * 0.82);
    ambList.push(1);
    partList.push(0);
    lumaList.push(lumaList[ptIdx] ?? 0.7);
    colList.push(colList[p3] ?? 0.8, colList[p3 + 1] ?? 0.8, colList[p3 + 2] ?? 0.8);
  }

  for (const m of meshes) {
    m.geometry.dispose();
  }

  const totalCount = posList.length / 3;
  return {
    positions: new Float32Array(posList),
    normals: new Float32Array(normList),
    randoms: new Float32Array(randList),
    isAmbient: new Float32Array(ambList),
    part: new Float32Array(partList),
    luma: new Float32Array(lumaList),
    colors: new Float32Array(colList),
    usePhotoTexture: false,
    isPhotoRelief: false,
    useRgbColor: opts.colorMode === 'rgb',
    disableBustFade: true,
    count: totalCount,
    sourceLabel: opts.label,
  };
}

/* ============================================================================
   2. 2D Photo / SVG / Raster Image -> 2.5D Point-Cloud Sampler
   ============================================================================ */

interface PhotoLoadOpts extends TransformOpts {
  photo?: PhotoSamplingOptions;
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

function rasterizeImage(img: HTMLImageElement, maxSide = 340): ImageData | null {
  const natW = img.naturalWidth || img.width || 512;
  const natH = img.naturalHeight || img.height || 512;
  const scale = maxSide / Math.max(natW, natH, 1);
  const w = Math.max(16, Math.round(natW * scale));
  const h = Math.max(16, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

async function loadPhotoUrlToCloud(
  url: string,
  opts: PhotoLoadOpts,
): Promise<MediaPointCloudData | null> {
  let img: HTMLImageElement;
  try {
    img = await loadHtmlImage(url);
  } catch {
    return null;
  }

  const imgData = rasterizeImage(img, 340);
  if (!imgData) return null;

  let depthData: ImageData | null = null;
  if (opts.photo?.depthMap) {
    try {
      const dImg = await loadHtmlImage(opts.photo.depthMap);
      depthData = rasterizeImage(dImg, 340);
    } catch {
      depthData = null;
    }
  }

  return sampleImageDataToCloud(imgData, depthData, opts);
}

function sampleImageDataToCloud(
  imgData: ImageData,
  depthData: ImageData | null,
  opts: PhotoLoadOpts,
): MediaPointCloudData {
  const rand = mulberry32(hashStringSeed(opts.label));
  const { width: w, height: h, data } = imgData;
  const totalPixels = w * h;

  const photoCfg = opts.photo ?? {};
  const depthAmp = photoCfg.depth ?? 0.22;
  const bgMask = photoCfg.bgMask ?? 'alpha';
  const threshold = THREE.MathUtils.clamp(photoCfg.bgThreshold ?? 0.12, 0.01, 0.95);
  const invertLuma = Boolean(photoCfg.invertLuma);

  // Estimate corner background color for 'auto' masking
  const cornerCoords = [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1],
  ];
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let bgA = 0;
  for (const [cx, cy] of cornerCoords) {
    const idx = (cy * w + cx) * 4;
    bgR += data[idx] / 255;
    bgG += data[idx + 1] / 255;
    bgB += data[idx + 2] / 255;
    bgA += data[idx + 3] / 255;
  }
  bgR *= 0.25;
  bgG *= 0.25;
  bgB *= 0.25;
  bgA *= 0.25;

  const mask = new Uint8Array(totalPixels);
  const rawLuma = new Float32Array(totalPixels);
  let fgCount = 0;
  let hasTransparency = false;

  for (let i = 0; i < totalPixels; i++) {
    const p4 = i * 4;
    const r = data[p4] / 255;
    const g = data[p4 + 1] / 255;
    const b = data[p4 + 2] / 255;
    const a = data[p4 + 3] / 255;
    if (a < 0.96) hasTransparency = true;

    let l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (invertLuma) l = 1.0 - l;
    rawLuma[i] = l;

    let keep = true;
    if (bgMask === 'none') {
      keep = a > 0.02;
    } else if (bgMask === 'alpha') {
      keep = a >= threshold;
    } else if (bgMask === 'dark') {
      keep = a >= 0.08 && l >= threshold;
    } else if (bgMask === 'light') {
      keep = a >= 0.08 && 1.0 - l >= threshold;
    } else if (bgMask === 'auto') {
      if (bgA < 0.25) {
        keep = a >= threshold;
      } else {
        const dist = Math.hypot(r - bgR, g - bgG, b - bgB) / Math.sqrt(3);
        keep = a >= 0.08 && dist >= threshold;
      }
    }

    if (keep) {
      mask[i] = 1;
      fgCount += 1;
    }
  }

  // Fallback: if strict masking culled everything, keep all visible pixels
  if (fgCount < 32) {
    fgCount = 0;
    for (let i = 0; i < totalPixels; i++) {
      if (data[i * 4 + 3] > 5) {
        mask[i] = 1;
        fgCount += 1;
      }
    }
  }

  // Build smooth heightmap for organic 2.5D relief & crisp surface normals
  const heightField = new Float32Array(totalPixels);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (!mask[idx]) continue;

      if (depthData) {
        const dx = Math.min(depthData.width - 1, Math.floor((x / w) * depthData.width));
        const dy = Math.min(depthData.height - 1, Math.floor((y / h) * depthData.height));
        const dp = (dy * depthData.width + dx) * 4;
        const dl =
          (0.2126 * depthData.data[dp] +
            0.7152 * depthData.data[dp + 1] +
            0.0722 * depthData.data[dp + 2]) /
          255;
        heightField[idx] = (dl - 0.45) * depthAmp;
      } else {
        // Box-smoothed 5x5 neighborhood luminance + subtle central pillow contour
        let sum = 0;
        let cnt = 0;
        for (let ky = -2; ky <= 2; ky++) {
          const ny = Math.min(h - 1, Math.max(0, y + ky));
          for (let kx = -2; kx <= 2; kx++) {
            const nx = Math.min(w - 1, Math.max(0, x + kx));
            const nIdx = ny * w + nx;
            if (mask[nIdx]) {
              sum += rawLuma[nIdx];
              cnt += 1;
            }
          }
        }
        const smoothL = cnt > 0 ? sum / cnt : rawLuma[idx];
        const ux = (x / Math.max(1, w - 1)) * 2 - 1;
        const uy = (y / Math.max(1, h - 1)) * 2 - 1;
        const dome = Math.max(0, 1.0 - (ux * ux + uy * uy) * 0.45) * 0.35;
        heightField[idx] = ((smoothL - 0.42) * 0.65 + dome) * depthAmp;
      }
    }
  }

  // Detect silhouette edge proximity so interior stays crisp and perimeter wisps softly
  const isEdge = new Uint8Array(totalPixels);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (!mask[idx]) continue;
      if (!mask[idx - 1] || !mask[idx + 1] || !mask[idx - w] || !mask[idx + w]) {
        isEdge[idx] = 1;
      }
    }
  }

  const aspect = w / h;
  const maxSpan = 0.88 * (opts.scale ?? 1.0);
  const halfW = aspect >= 1 ? maxSpan : maxSpan * aspect;
  const halfH = aspect >= 1 ? maxSpan / aspect : maxSpan;

  // Stratified jittered grid density calibrated to hit `opts.targetPoints` across `fgCount`
  const fgRatio = Math.max(0.03, fgCount / totalPixels);
  const totalCells = (opts.targetPoints * SURFACE_SHARE) / fgRatio;
  const gridW = THREE.MathUtils.clamp(Math.round(Math.sqrt(totalCells * aspect)), 48, 300);
  const gridH = THREE.MathUtils.clamp(Math.round(gridW / aspect), 48, 300);

  const posList: number[] = [];
  const normList: number[] = [];
  const randList: number[] = [];
  const ambList: number[] = [];
  const partList: number[] = [];
  const lumaList: number[] = [];
  const colList: number[] = [];
  const edgeIndices: number[] = [];

  for (let gy = 0; gy < gridH; gy++) {
    for (let gx = 0; gx < gridW; gx++) {
      const u = (gx + 0.5 + (rand() - 0.5) * 0.76) / gridW;
      const v = (gy + 0.5 + (rand() - 0.5) * 0.76) / gridH;
      const px = THREE.MathUtils.clamp(Math.floor(u * w), 0, w - 1);
      const py = THREE.MathUtils.clamp(Math.floor(v * h), 0, h - 1);
      const pIdx = py * w + px;
      if (!mask[pIdx]) continue;

      const p4 = pIdx * 4;
      const cr = data[p4] / 255;
      const cg = data[p4 + 1] / 255;
      const cb = data[p4 + 2] / 255;
      const ca = data[p4 + 3] / 255;
      const luma = THREE.MathUtils.clamp(rawLuma[pIdx] * ca, 0.05, 0.99);

      const x = (u * 2 - 1) * halfW;
      const y = (1 - v * 2) * halfH;
      const z = heightField[pIdx];

      // Analytical normal from relief height gradient
      const xL = Math.max(0, px - 1);
      const xR = Math.min(w - 1, px + 1);
      const yU = Math.max(0, py - 1);
      const yD = Math.min(h - 1, py + 1);
      const dzdx = (heightField[py * w + xR] - heightField[py * w + xL]) * (w / (4 * halfW || 1));
      const dzdy = (heightField[yU * w + px] - heightField[yD * w + px]) * (h / (4 * halfH || 1));
      let nx = -dzdx * 0.55;
      let ny = -dzdy * 0.55;
      let nz = 1.0;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;

      const borderDist = Math.min(u, 1 - u, v, 1 - v);
      const frameEdge = !hasTransparency && bgMask === 'alpha' ? THREE.MathUtils.smoothstep(0.08, 0.0, borderDist) : 0;
      const silEdge = isEdge[pIdx] ? 0.58 : frameEdge * 0.72;
      const mistAff = THREE.MathUtils.clamp(0.06 + silEdge, 0.05, 0.92);

      const ptIndex = posList.length / 3;
      if (isEdge[pIdx] || frameEdge > 0.35) {
        edgeIndices.push(ptIndex);
      }

      posList.push(x, y, z);
      normList.push(nx, ny, nz);
      randList.push(rand(), mistAff, 0.78 + rand() * 0.52);
      ambList.push(0);
      partList.push(0);
      lumaList.push(luma);
      colList.push(cr, cg, cb);
    }
  }

  // Ambient mist particles drifting gently off silhouette edges
  const surfCount = posList.length / 3;
  const ambientCount = Math.max(0, Math.min(opts.targetPoints - surfCount, Math.round(opts.targetPoints * 0.25)));
  for (let i = 0; i < ambientCount; i++) {
    const ptIdx =
      edgeIndices.length > 0 && rand() < 0.78
        ? edgeIndices[Math.floor(rand() * edgeIndices.length)]
        : Math.floor(rand() * Math.max(1, surfCount));
    const p3 = ptIdx * 3;
    const sx = posList[p3] ?? 0;
    const sy = posList[p3 + 1] ?? 0;
    const sz = posList[p3 + 2] ?? 0;
    const spread = 0.035 + Math.pow(rand(), 1.5) * 0.19;
    const ang = rand() * Math.PI * 2;

    posList.push(
      sx + Math.cos(ang) * spread,
      sy + Math.sin(ang) * spread,
      sz + (rand() - 0.45) * 0.12,
    );
    normList.push(0, 0, 1);
    randList.push(rand(), 0.74 + rand() * 0.26, 0.8 + rand() * 0.78);
    ambList.push(1);
    partList.push(0);
    lumaList.push(lumaList[ptIdx] ?? 0.65);
    colList.push(colList[p3] ?? 0.8, colList[p3 + 1] ?? 0.8, colList[p3 + 2] ?? 0.8);
  }

  const positions = new Float32Array(posList);
  const normals = new Float32Array(normList);
  applyTransformToCloud(positions, normals, 1.0, opts.rotation, opts.offset);

  const totalCount = positions.length / 3;
  return {
    positions,
    normals,
    randoms: new Float32Array(randList),
    isAmbient: new Float32Array(ambList),
    part: new Float32Array(partList),
    luma: new Float32Array(lumaList),
    colors: new Float32Array(colList),
    usePhotoTexture: true,
    isPhotoRelief: true,
    useRgbColor: opts.colorMode === 'rgb',
    disableBustFade: true,
    count: totalCount,
    sourceLabel: opts.label,
  };
}
