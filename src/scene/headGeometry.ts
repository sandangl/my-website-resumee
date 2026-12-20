import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { DOT_COUNT_BAKED, DOT_COUNT_MESH } from './dotBudget';

export interface HeadPointCloudData {
  positions: Float32Array;
  normals: Float32Array;
  /** x: phase [0..1], y: mistAffinity [0..1], z: sizeScale [0.6..1.5] */
  randoms: Float32Array;
  /** 1 = ambient mist satellite particle, 0 = surface dot */
  isAmbient: Float32Array;
  /** 0 = skin/face, 1 = curly hair/brows, 2 = round glasses frame, 3 = collar/jacket */
  part: Float32Array;
  /** Photographic luminance [0..1] when baked from a real portrait photo */
  luma: Float32Array;
  eye?: Float32Array;
  /** True when luminance texture drives shading (both 2.5D depth relief and 360° photo-textured head) */
  usePhotoTexture: boolean;
  /** True only for 2.5D neural depth relief (constrains gaze rotation & flattens Z) */
  isPhotoRelief: boolean;
  count: number;
  sourceLabel: string;
}

/* ---------- Smooth SDF Primitives ---------- */

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0.0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

function sdEllipsoid(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
): number {
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  const k0 = Math.hypot(dx / rx, dy / ry, dz / rz);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1 = Math.hypot(dx / (rx * rx), dy / (ry * ry), dz / (rz * rz));
  return (k0 * (k0 - 1.0)) / k1;
}

function sdSphere(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  r: number,
): number {
  return Math.hypot(px - cx, py - cy, pz - cz) - r;
}

function sdCapsule(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  ra: number,
  rb: number,
): number {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const lenSq = bax * bax + bay * bay + baz * baz;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / lenSq));
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  const dz = paz - baz * h;
  return Math.hypot(dx, dy, dz) - (ra + (rb - ra) * h);
}

/**
 * Portrait-sculpted SDF shaped after Emanuele's likeness:
 * tall open forehead, clean angular jawline, slightly square chin,
 * well-defined straight nose, expressive brows, warm subtle smile,
 * and athletic neck descending into tailored collar lapels.
 */
function faceSDF(px: number, py: number, pz: number): number {
  const ax = Math.abs(px);

  // 1. Cranium & tall clean forehead
  let d = sdEllipsoid(px, py, pz, 0, 0.27, -0.08, 0.54, 0.65, 0.65);

  // Mid-face oval volume (clean lean proportions)
  const face = sdEllipsoid(px, py, pz, 0, 0.05, 0.14, 0.45, 0.55, 0.46);
  d = smin(d, face, 0.15);

  // Tall clean forehead plane
  const forehead = sdEllipsoid(px, py, pz, 0, 0.36, 0.20, 0.40, 0.25, 0.36);
  d = smin(d, forehead, 0.14);

  // 2. Crisp angular jawline & defined slightly square chin
  const jawCorner = sdCapsule(ax, py, pz, 0.36, -0.10, -0.02, 0.31, -0.34, 0.13, 0.12, 0.115);
  d = smin(d, jawCorner, 0.11);

  const mandible = sdCapsule(ax, py, pz, 0.30, -0.35, 0.14, 0.08, -0.47, 0.38, 0.11, 0.105);
  d = smin(d, mandible, 0.095);

  // Defined chin with clean masculine front plane
  const chin = sdEllipsoid(px, py, pz, 0, -0.46, 0.40, 0.155, 0.115, 0.145);
  d = smin(d, chin, 0.09);

  // 3. Smiling zygomatic cheek apples
  const cheek = sdEllipsoid(ax, py, pz, 0.29, -0.01, 0.37, 0.175, 0.115, 0.17);
  d = smin(d, cheek, 0.11);

  // Subtle lean lower-cheek plane below cheekbones
  const leanCheek = sdEllipsoid(ax, py, pz, 0.43, -0.22, 0.32, 0.13, 0.13, 0.14);
  d = smax(d, -leanCheek, 0.085);

  // 4. Expressive arched brow ridge (clearly above the thin wire rim)
  const brow = sdCapsule(ax, py, pz, 0.05, 0.255, 0.535, 0.335, 0.235, 0.425, 0.058, 0.044);
  d = smin(d, brow, 0.055);

  // 5. Recessed orbital sockets, eyeballs & lively almond lids
  const eyeSocket = sdEllipsoid(ax, py, pz, 0.198, 0.106, 0.545, 0.138, 0.084, 0.122);
  d = smax(d, -eyeSocket, 0.046);

  const eyeBall = sdSphere(ax, py, pz, 0.198, 0.106, 0.474, 0.082);
  d = smin(d, eyeBall, 0.016);

  // Slight upper & lower eyelid framing (smiling squint lift at lower lid)
  const upperLid = sdCapsule(ax, py, pz, 0.118, 0.148, 0.508, 0.274, 0.142, 0.478, 0.022, 0.02);
  d = smin(d, upperLid, 0.02);

  const lowerLid = sdCapsule(ax, py, pz, 0.122, 0.068, 0.512, 0.272, 0.072, 0.482, 0.02, 0.02);
  d = smin(d, lowerLid, 0.024);

  // 6. Confident sculpted nose (straight bridge, defined tip & alar wings)
  const noseBridge = sdCapsule(px, py, pz, 0, 0.165, 0.53, 0, -0.058, 0.735, 0.054, 0.066);
  d = smin(d, noseBridge, 0.045);

  const noseTip = sdSphere(px, py, pz, 0, -0.065, 0.735, 0.066);
  d = smin(d, noseTip, 0.034);

  const alarWing = sdSphere(ax, py, pz, 0.078, -0.09, 0.635, 0.048);
  d = smin(d, alarWing, 0.03);

  const nostrilCut = sdSphere(ax, py, pz, 0.038, -0.12, 0.655, 0.028);
  d = smax(d, -nostrilCut, 0.013);

  // 7. Warm closed-mouth smile (wide gently upturned lip contour)
  const smileT = Math.min(1, ax / 0.18);
  const smileLift = smileT * smileT * 0.038;
  const smileBack = smileT * smileT * 0.08;

  const upperLip = sdEllipsoid(
    ax,
    py - smileLift,
    pz + smileBack * 0.6,
    0.052,
    -0.212,
    0.568,
    0.14,
    0.035,
    0.062,
  );
  d = smin(d, upperLip, 0.025);

  const lowerLip = sdEllipsoid(
    px,
    py - smileLift * 0.75,
    pz + smileBack * 0.55,
    0,
    -0.272,
    0.558,
    0.152,
    0.044,
    0.064,
  );
  d = smin(d, lowerLip, 0.028);

  // Crisp smiling mouth parting seam curving smoothly up toward corners
  const mouthSeam = sdCapsule(
    ax,
    py,
    pz,
    0.0,
    -0.242,
    0.602,
    0.178,
    -0.206,
    0.515,
    0.021,
    0.017,
  );
  d = smax(d, -mouthSeam, 0.012);

  // Subtle smile-corner dimple / nasolabial warmth
  const smileCorner = sdSphere(ax, py, pz, 0.19, -0.20, 0.525, 0.036);
  d = smax(d, -smileCorner, 0.026);

  // Mentolabial indentation above chin
  const chinGroove = sdCapsule(ax, py, pz, 0.0, -0.355, 0.555, 0.11, -0.365, 0.515, 0.03, 0.024);
  d = smax(d, -chinGroove, 0.038);

  // 8. Ears positioned cleanly below temple arms
  const earOuter = sdEllipsoid(ax, py, pz, 0.525, -0.01, -0.06, 0.072, 0.175, 0.105);
  d = smin(d, earOuter, 0.042);

  const earConcha = sdEllipsoid(ax, py, pz, 0.568, -0.01, -0.035, 0.05, 0.10, 0.058);
  d = smax(d, -earConcha, 0.022);

  // 9. Clean athletic neck & tailored collar/jacket shoulder base
  const neck = sdCapsule(px, py, pz, 0, -0.40, -0.09, 0, -1.04, -0.12, 0.245, 0.275);
  d = smin(d, neck, 0.115);

  const scm = sdCapsule(ax, py, pz, 0.24, -0.48, -0.13, 0.10, -0.96, 0.10, 0.06, 0.08);
  d = smin(d, scm, 0.08);

  const shoulders = sdEllipsoid(px, py, pz, 0, -1.14, -0.09, 0.80, 0.34, 0.42);
  d = smin(d, shoulders, 0.18);

  // Subtle tailored lapel ridges framing open shirt collar V
  const lapel = sdCapsule(ax, py, pz, 0.16, -0.82, 0.14, 0.44, -1.08, 0.16, 0.075, 0.11);
  d = smin(d, lapel, 0.08);

  // Horizontal bust cut dissolving into mist
  d = smax(d, -1.05 - py, 0.045);

  return d;
}

/**
 * Tight, crisp multi-octave 3D curl modulation for Emanuele's neat short curly hair.
 */
function curlDisplacement(x: number, y: number, z: number): number {
  const c1 = Math.sin(x * 21.0 + y * 6.5) * Math.cos(z * 20.5 - y * 7.2);
  const c2 = Math.sin(y * 23.0 - z * 16.5 + 1.2) * Math.cos(x * 21.5 + z * 11.0);
  const c3 = Math.sin((x + y + z) * 31.0) * 0.4;
  return (c1 * 0.45 + c2 * 0.4 + c3 * 0.15) * 0.034;
}

/**
 * Close-cropped sides with neat rounded curly crown, leaving Emanuele's
 * wide open rectangular forehead clean and unpinched.
 */
function hairSDF(px: number, py: number, pz: number): number {
  const ax = Math.abs(px);

  // Neat rounded curl crown sitting closely above cranium (not oversized)
  let d = sdEllipsoid(px, py, pz, 0, 0.39, -0.09, 0.555, 0.51, 0.65);

  // Subtle upper-temple curl corner rounding (tighter than before)
  const templeCurls = sdEllipsoid(ax, py, pz, 0.37, 0.43, 0.10, 0.19, 0.25, 0.30);
  d = smin(d, templeCurls, 0.14);

  // Close-cropped temple/sideburn strip running neatly down in front of ears
  const sideHair = sdEllipsoid(ax, py, pz, 0.485, 0.16, -0.05, 0.105, 0.26, 0.25);
  d = smin(d, sideHair, 0.10);

  // Back nape volume
  const backHair = sdEllipsoid(px, py, pz, 0, 0.08, -0.50, 0.45, 0.42, 0.25);
  d = smin(d, backHair, 0.12);

  // Wide, clean open forehead opening: flat-ish horizontal hairline across forehead width
  // Hairline sits high (~0.50) across x in [-0.36..0.36], then steps cleanly down at temples
  const templeStep = THREE.MathUtils.smoothstep(ax, 0.34, 0.47);
  const hairlinePlaneY = 0.50 - templeStep * 0.34;
  const frontMask = pz - (0.04 + templeStep * 0.16);
  const foreheadCut = Math.min(hairlinePlaneY - py, frontMask);
  // Carve out everything below hairlinePlaneY in front of the temple line
  d = smax(d, foreheadCut, 0.042);

  // Keep lower face, jaw & ears cleanly exposed
  const lowerClear = -0.03 - py - (pz + 0.10) * 0.46;
  d = smax(d, lowerClear, 0.05);

  const earClear = sdEllipsoid(ax, py, pz, 0.525, -0.01, -0.06, 0.125, 0.20, 0.145);
  d = smax(d, -earClear, 0.038);

  return d + curlDisplacement(px, py, pz);
}

function combinedSDF(px: number, py: number, pz: number): number {
  return smin(faceSDF(px, py, pz), hairSDF(px, py, pz), 0.025);
}

function sdfNormal(
  fn: (x: number, y: number, z: number) => number,
  px: number,
  py: number,
  pz: number,
  out: [number, number, number],
): void {
  const e = 0.0025;
  const nx = fn(px + e, py, pz) - fn(px - e, py, pz);
  const ny = fn(px, py + e, pz) - fn(px, py - e, pz);
  const nz = fn(px, py, pz + e) - fn(px, py, pz - e);
  const len = Math.hypot(nx, ny, nz) || 1;
  out[0] = nx / len;
  out[1] = ny / len;
  out[2] = nz / len;
}

/** Deterministic fast PRNG */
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

function classifyPart(x: number, y: number, z: number): number {
  const dFace = faceSDF(x, y, z);
  const dHair = hairSDF(x, y, z);
  if (dHair < dFace + 0.012) return 1; // Curly hair

  // Expressive dark eyebrows cleanly above the thin round lenses
  const ax = Math.abs(x);
  if (z > 0.34 && ax > 0.058 && ax < 0.34) {
    const archY = 0.272 - Math.pow((ax - 0.185) / 0.16, 2) * 0.032;
    if (Math.abs(y - archY) < 0.025) {
      return 1;
    }
  }

  // Crisp iris/pupil contrast inside eyes so gaze reads clearly through the thin lenses
  if (z > 0.42 && Math.hypot(ax - 0.198, y - 0.108) < 0.038) {
    return 1;
  }

  // Subtle dark line accent inside smiling mouth crease so the warm smile reads clearly
  if (z > 0.46 && ax < 0.175) {
    const smileT = ax / 0.18;
    const creaseY = -0.242 + smileT * smileT * 0.036;
    if (Math.abs(y - creaseY) < 0.013) {
      return 1;
    }
  }

  // Tailored collar/jacket shoulder base
  if (y < -0.78 && (ax > 0.15 || z < -0.14)) {
    return 3;
  }

  return 0; // Skin / face / neck
}

function computeMistAffinity(
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  part: number,
): number {
  if (part === 2) {
    // Keep glasses frames super crisp at rest (still disperse on hover/click pulse)
    return 0.08;
  }
  const baseFade = THREE.MathUtils.smoothstep(-y, 0.65, 1.06);
  const backness = THREE.MathUtils.smoothstep(-z, -0.05, 0.65);
  const silhouette = 1.0 - Math.max(0, nz);
  const isFaceCore =
    part === 0 && Math.abs(x) < 0.36 && y > -0.35 && y < 0.32 && z > 0.32 ? 0.22 : 1.0;
  const crownLift = THREE.MathUtils.smoothstep(y, 0.56, 1.02) * 0.48;
  const hairBoost = part === 1 ? 0.2 : 0.0;
  const edgeBoost = Math.abs(nx) * 0.18 + Math.max(0, ny) * 0.12;
  return THREE.MathUtils.clamp(
    (baseFade * 0.95 + backness * 0.45 + silhouette * 0.28 + crownLift + hairBoost + edgeBoost) *
      isFaceCore,
    0.05,
    1.0,
  );
}

/**
 * Generates Emanuele's portrait point cloud:
 * - Sculpted anatomical face, warm smile, expressive brows, angular jawline
 * - Volumetric tight curly hair mass
 * - Thin round wire-rimmed glasses (rims, bridge, endpieces & temple arms to ears)
 * - Ambient curling mist wisps
 */
export function buildProceduralHeadCloud(): HeadPointCloudData {
  const rand = mulberry32(0x5a7e91);
  const posList: number[] = [];
  const normList: number[] = [];
  const randList: number[] = [];
  const ambList: number[] = [];
  const partList: number[] = [];

  const voxelSize = 0.022;
  const occupied = new Set<number>();

  const hashPoint = (x: number, y: number, z: number, cell: number): number => {
    const ix = Math.floor((x + 2.5) / cell);
    const iy = Math.floor((y + 2.5) / cell);
    const iz = Math.floor((z + 2.5) / cell);
    return (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791);
  };

  const nTmp: [number, number, number] = [0, 0, 1];

  const tryCommitSurfacePoint = (px: number, py: number, pz: number, fineFace = false): void => {
    let x = px;
    let y = py;
    let z = pz;
    for (let i = 0; i < 3; i++) {
      const d = combinedSDF(x, y, z);
      if (Math.abs(d) < 0.0008) break;
      sdfNormal(combinedSDF, x, y, z, nTmp);
      x -= d * nTmp[0];
      y -= d * nTmp[1];
      z -= d * nTmp[2];
    }
    if (Math.abs(combinedSDF(x, y, z)) > 0.014) return;
    if (y < -1.06 || y > 1.12) return;

    const part = classifyPart(x, y, z);
    const cell = fineFace ? 0.0155 : part === 1 ? 0.0195 : voxelSize;
    const key = hashPoint(x, y, z, cell);
    if (occupied.has(key)) return;
    occupied.add(key);

    sdfNormal(combinedSDF, x, y, z, nTmp);
    const mistAffinity = computeMistAffinity(x, y, z, nTmp[0], nTmp[1], nTmp[2], part);

    // Slight extra volumetric fluff on outer curly hair tips
    if (part === 1) {
      const fluff = (rand() - 0.35) * 0.026;
      x += nTmp[0] * fluff;
      y += nTmp[1] * fluff;
      z += nTmp[2] * fluff;
    }

    posList.push(x, y, z);
    normList.push(nTmp[0], nTmp[1], nTmp[2]);
    randList.push(rand(), mistAffinity, part === 1 ? 0.78 + rand() * 0.68 : 0.72 + rand() * 0.58);
    ambList.push(0);
    partList.push(part);
  };

  // Pass 1: External Fibonacci-sphere rays covering full cranium, curls, face & bust
  const centers: [number, number, number, number][] = [
    [0, 0.28, -0.04, 18000],
    [0, -0.22, 0.04, 8500],
    [0, -0.82, -0.10, 6200],
  ];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (const [cx, cy, cz, rayCount] of centers) {
    for (let i = 0; i < rayCount; i++) {
      const u = (i + rand() * 0.85) / rayCount;
      const yDir = 1 - 2 * u;
      const rDir = Math.sqrt(Math.max(0, 1 - yDir * yDir));
      const theta = goldenAngle * i + (rand() - 0.5) * 0.05;
      const dx = Math.cos(theta) * rDir;
      const dy = yDir;
      const dz = Math.sin(theta) * rDir;

      let t = 1.72;
      for (let step = 0; step < 28; step++) {
        const px = cx + dx * t;
        const py = cy + dy * t;
        const pz = cz + dz * t;
        const d = combinedSDF(px, py, pz);
        if (d < 0.0025) {
          tryCommitSurfacePoint(px, py, pz, false);
          break;
        }
        t -= d * 0.88;
        if (t < 0.05) break;
      }
    }
  }

  // Pass 2: High-resolution front orthographic importance pass for crisp eyes, brows, nose & smile
  const faceRays = 7600;
  for (let i = 0; i < faceRays; i++) {
    const px = (rand() - 0.5) * 1.08;
    const py = -0.56 + rand() * 1.12;
    let pz = 1.18;
    for (let step = 0; step < 26; step++) {
      const d = combinedSDF(px, py, pz);
      if (d < 0.002) {
        tryCommitSurfacePoint(px, py, pz, true);
        break;
      }
      pz -= d * 0.88;
      if (pz < -0.1) break;
    }
  }

  // Pass 3: Signature thin round wire-rimmed glasses (part = 2)
  const addFrameDot = (x: number, y: number, z: number, nx: number, ny: number, nz: number): void => {
    const nl = Math.hypot(nx, ny, nz) || 1;
    posList.push(x, y, z);
    normList.push(nx / nl, ny / nl, nz / nl);
    randList.push(rand(), 0.08, 0.78 + rand() * 0.34);
    ambList.push(0);
    partList.push(2);
  };

  const addTubeSegment = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    radius: number,
    steps: number,
    ringDots: number,
  ): void => {
    const dir = new THREE.Vector3(bx - ax, by - ay, bz - az);
    const len = dir.length();
    if (len < 1e-5) return;
    dir.divideScalar(len);
    const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(dir, up).normalize();
    const v = new THREE.Vector3().crossVectors(dir, u).normalize();

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = ax + (bx - ax) * t;
      const cy = ay + (by - ay) * t;
      const cz = az + (bz - az) * t;
      for (let j = 0; j < ringDots; j++) {
        const ang = (j / ringDots) * Math.PI * 2 + rand() * 0.5;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const nx = u.x * ca + v.x * sa;
        const ny = u.y * ca + v.y * sa;
        const nz = u.z * ca + v.z * sa;
        addFrameDot(cx + nx * radius, cy + ny * radius, cz + nz * radius, nx, ny, nz);
      }
    }
  };

  // Left & Right delicate ultra-thin round wire rims (wrapping gently with facial curve)
  const rimRx = 0.144;
  const rimRy = 0.132;
  const rimTube = 0.0062;
  const rimCenterY = 0.102;
  const rimSteps = 160;

  for (const side of [-1, 1]) {
    const cx = side * 0.208;
    for (let i = 0; i < rimSteps; i++) {
      const theta = (i / rimSteps) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Gentle anatomical wrap-back toward outer temples
      const localX = cosT * rimRx;
      const px = cx + localX;
      const py = rimCenterY + sinT * rimRy;
      const outerWrap = Math.pow(Math.abs(px) / 0.36, 1.8) * 0.075;
      const pz = 0.648 - outerWrap;

      const tx = -sinT * rimRx;
      const ty = cosT * rimRy;
      const tLen = Math.hypot(tx, ty) || 1;
      const rx = ty / tLen;
      const ry = -tx / tLen;

      for (let j = 0; j < 3; j++) {
        const phi = (j / 3) * Math.PI * 2 + rand() * 0.7;
        const nx = rx * Math.cos(phi);
        const ny = ry * Math.cos(phi);
        const nz = Math.sin(phi);
        addFrameDot(px + nx * rimTube, py + ny * rimTube, pz + nz * rimTube, nx, ny, nz);
      }
    }

    // Endpiece hinge lug + ultra-slender straight temple arm resting above ear + ear hook
    const lugStartX = side * 0.35;
    const lugEndX = side * 0.395;
    const lugY = 0.126;
    const lugZ = 0.572;
    addTubeSegment(lugStartX, lugY, lugZ, lugEndX, lugY, lugZ - 0.01, 0.0058, 8, 3);

    const earTopX = side * 0.515;
    const earTopY = 0.122;
    const earTopZ = -0.035;
    addTubeSegment(lugEndX, lugY, lugZ - 0.01, earTopX, earTopY, earTopZ, 0.0052, 42, 3);

    addTubeSegment(earTopX, earTopY, earTopZ, side * 0.495, 0.03, -0.14, 0.0052, 12, 3);
  }

  // Delicate arched nose bridge connecting inner rims
  const bridgeSteps = 24;
  for (let i = 0; i <= bridgeSteps; i++) {
    const t = i / bridgeSteps;
    const x = -0.064 + t * 0.128;
    const arch = Math.sin(t * Math.PI);
    const y = 0.128 + arch * 0.02;
    const z = 0.644 + arch * 0.016;
    for (let j = 0; j < 3; j++) {
      const phi = (j / 3) * Math.PI * 2 + rand() * 0.6;
      const ny = Math.cos(phi);
      const nz = Math.sin(phi);
      addFrameDot(x, y + ny * 0.0056, z + nz * 0.0056, 0, ny, nz);
    }
  }

  // Pass 4: Ambient curling mist particles around silhouette, curls & bust base
  const surfaceCount = posList.length / 3;
  const ambientCount = 2100;
  for (let i = 0; i < ambientCount; i++) {
    const idx = Math.floor(rand() * surfaceCount);
    const pIdx = idx * 3;
    const sx = posList[pIdx];
    const sy = posList[pIdx + 1];
    const sz = posList[pIdx + 2];
    const nx = normList[pIdx];
    const ny = normList[pIdx + 1];
    const nz = normList[pIdx + 2];

    const spread = 0.04 + Math.pow(rand(), 1.5) * 0.24;
    posList.push(
      sx + nx * spread + (rand() - 0.5) * 0.08,
      sy + ny * spread + (rand() - 0.4) * 0.1,
      sz + nz * spread + (rand() - 0.5) * 0.08,
    );
    normList.push(nx, ny, nz);
    randList.push(rand(), 0.72 + rand() * 0.28, 0.8 + rand() * 0.85);
    ambList.push(1);
    partList.push(partList[idx] === 2 ? 0 : partList[idx]);
  }

  const count = posList.length / 3;
  return {
    positions: new Float32Array(posList),
    normals: new Float32Array(normList),
    randoms: new Float32Array(randList),
    isAmbient: new Float32Array(ambList),
    part: new Float32Array(partList),
    luma: new Float32Array(count).fill(0.75),
    usePhotoTexture: false,
    isPhotoRelief: false,
    count,
    sourceLabel: 'procedural bust',
  };
}

/* ---------- Drop-In External 3D Model Sampler (.glb / .gltf / .obj / .ply) ---------- */

interface CollectedMeshPart {
  geometry: THREE.BufferGeometry;
  isEye?: boolean;
  part: number;
  luma: number;
  densityWeight: number;
  sizeMul: number;
  /** 0 = base mesh, 1 = sclera, 2 = iris, 3 = pupil, 4 = lash/brow/mouth/catchlight */
  decalPriority: number;
  lowMist: boolean;
}

function classifyExternalMesh(obj: THREE.Mesh): Omit<CollectedMeshPart, 'geometry'> | null {
  const rawMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
  const stdMat = rawMat as THREE.MeshStandardMaterial | undefined;

  if (stdMat && stdMat.transparent && (stdMat.opacity ?? 1) < 0.35) {
    // Skip transparent lens glass discs so eye decals behind lenses stay crisp
    return null;
  }

  const tag = `${obj.name} ${stdMat?.name ?? ''}`.toLowerCase();
  let matLuma = 0.75;
  if (stdMat?.color) {
    const srgb = { r: 0.75, g: 0.75, b: 0.75 };
    stdMat.color.getRGB(srgb, THREE.SRGBColorSpace);
    matLuma = THREE.MathUtils.clamp(0.2126 * srgb.r + 0.7152 * srgb.g + 0.0722 * srgb.b, 0.02, 1.0);
  }

  if (tag.includes('glass') || tag.includes('frame')) {
    return { part: 2, luma: 0.86, densityWeight: 4.8, sizeMul: 0.88, decalPriority: 0, lowMist: true };
  }
  if (tag.includes('catchlight')) {
    return { part: 4, luma: 1.0, densityWeight: 28.0, sizeMul: 1.16, decalPriority: 4, lowMist: true, isEye: true };
  }
  if (tag.includes('sclera')) {
    return { part: 4, luma: 0.96, densityWeight: 9.5, sizeMul: 0.88, decalPriority: 1, lowMist: true, isEye: true };
  }
  if (tag.includes('iris')) {
    return { part: 1, luma: 0.38, densityWeight: 11.0, sizeMul: 0.88, decalPriority: 2, lowMist: true, isEye: true };
  }
  if (tag.includes('pupil')) {
    return { part: 1, luma: 0.03, densityWeight: 10.0, sizeMul: 0.92, decalPriority: 3, lowMist: true, isEye: true };
  }
  if (tag.includes('lash')) {
    return { part: 1, luma: 0.09, densityWeight: 15.0, sizeMul: 0.94, decalPriority: 4, lowMist: true, isEye: true };
  }
  if (tag.includes('lash') || tag.includes('mouth') || tag.includes('smile')) {
    return { part: 1, luma: 0.09, densityWeight: 15.0, sizeMul: 0.94, decalPriority: 4, lowMist: true };
  }
  if (tag.includes('brow')) {
    return { part: 1, luma: 0.09, densityWeight: 9.5, sizeMul: 0.96, decalPriority: 4, lowMist: true };
  }
  if (tag.includes('hair') || tag.includes('curl')) {
    return { part: 1, luma: 0.22, densityWeight: 0.92, sizeMul: 0.98, decalPriority: 0, lowMist: false };
  }
  if (tag.includes('lapel') || tag.includes('button')) {
    const boost = tag.includes('button') ? 12.0 : 2.6;
    return { part: 3, luma: 0.64, densityWeight: boost, sizeMul: 0.94, decalPriority: 0, lowMist: false };
  }
  if (tag.includes('shirt')) {
    return { part: 3, luma: 0.18, densityWeight: 1.15, sizeMul: 0.94, decalPriority: 0, lowMist: false };
  }
  if (tag.includes('blazer') || tag.includes('jacket') || tag.includes('collar')) {
    return { part: 3, luma: 0.44, densityWeight: 0.95, sizeMul: 0.96, decalPriority: 0, lowMist: false };
  }
  if (tag.includes('skin') || tag.includes('head') || tag.includes('ear') || tag.includes('neck')) {
    return { part: 0, luma: 0.75, densityWeight: 1.35, sizeMul: 0.86, decalPriority: 0, lowMist: false };
  }

  // Fallback for arbitrary dropped .glb/.obj models using material metallic/luminance cues
  if ((stdMat?.metalness ?? 0) > 0.55) {
    return { part: 2, luma: 0.85, densityWeight: 2.0, sizeMul: 0.92, decalPriority: 0, lowMist: true };
  }
  if (matLuma < 0.24) {
    return { part: 1, luma: matLuma, densityWeight: 1.1, sizeMul: 0.96, decalPriority: 0, lowMist: false };
  }
  return { part: 0, luma: matLuma, densityWeight: 1.0, sizeMul: 0.94, decalPriority: 0, lowMist: false };
}

function sampleMeshesToCloud(
  meshParts: CollectedMeshPart[],
  sourceLabel: string,
  targetPoints = Math.round(DOT_COUNT_MESH * 0.9),
): HeadPointCloudData {
  const rand = mulberry32(0x1337c0de);

  const box = new THREE.Box3();
  for (const item of meshParts) {
    item.geometry.computeBoundingBox();
    if (item.geometry.boundingBox) box.union(item.geometry.boundingBox);
  }
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const scale = 2.0 / maxDim;

  interface Tri {
    ax: number; ay: number; az: number;
    bx: number; by: number; bz: number;
    cx: number; cy: number; cz: number;
    nax: number; nay: number; naz: number;
    nbx: number; nby: number; nbz: number;
    ncx: number; ncy: number; ncz: number;
    part: number;
    luma: number;
    isEye?: boolean;
    sizeMul: number;
    decalPriority: number;
    lowMist: boolean;
    cumWeight: number;
  }

  const tris: Tri[] = [];
  let totalWeight = 0;
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();

  // Layered 2D front-face decal priority grid (catchlight/lash/brow/mouth > pupil > iris > sclera > skin)
  const decalCell = 0.0065;
  const decalGrid = new Map<number, number>();
  const decalKey = (x: number, y: number): number => {
    const ix = Math.floor((x + 1.5) / decalCell);
    const iy = Math.floor((y + 1.5) / decalCell);
    return (ix << 16) ^ iy;
  };

  for (const item of meshParts) {
    const geo = item.geometry;
    const pos = geo.getAttribute('position');
    if (!pos) continue;
    if (!geo.getAttribute('normal')) {
      geo.computeVertexNormals();
    }
    const norm = geo.getAttribute('normal');
    const index = geo.getIndex();

    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    for (let i = 0; i < triCount; i++) {
      const ia = index ? index.getX(i * 3) : i * 3;
      const ib = index ? index.getX(i * 3 + 1) : i * 3 + 1;
      const ic = index ? index.getX(i * 3 + 2) : i * 3 + 2;

      const ax = (pos.getX(ia) - center.x) * scale;
      const ay = (pos.getY(ia) - center.y) * scale;
      const az = (pos.getZ(ia) - center.z) * scale;
      const bx = (pos.getX(ib) - center.x) * scale;
      const by = (pos.getY(ib) - center.y) * scale;
      const bz = (pos.getZ(ib) - center.z) * scale;
      const cx = (pos.getX(ic) - center.x) * scale;
      const cy = (pos.getY(ic) - center.y) * scale;
      const cz = (pos.getZ(ic) - center.z) * scale;

      ab.set(bx - ax, by - ay, bz - az);
      ac.set(cx - ax, cy - ay, cz - az);
      cross.crossVectors(ab, ac);
      const area = cross.length() * 0.5;
      if (area < 1e-8) continue;

      if (item.decalPriority > 0 && az + bz + cz > 0.6) {
        const pad = decalCell * 0.3;
        const minX = Math.min(ax, bx, cx) - pad;
        const maxX = Math.max(ax, bx, cx) + pad;
        const minY = Math.min(ay, by, cy) - pad;
        const maxY = Math.max(ay, by, cy) + pad;
        for (let gx = minX; gx <= maxX; gx += decalCell * 0.5) {
          for (let gy = minY; gy <= maxY; gy += decalCell * 0.5) {
            const k = decalKey(gx, gy);
            const prev = decalGrid.get(k) ?? 0;
            if (item.decalPriority > prev) decalGrid.set(k, item.decalPriority);
          }
        }
      }

      const nax = norm ? norm.getX(ia) : 0;
      const nay = norm ? norm.getY(ia) : 0;
      const naz = norm ? norm.getZ(ia) : 1;
      const nbx = norm ? norm.getX(ib) : 0;
      const nby = norm ? norm.getY(ib) : 0;
      const nbz = norm ? norm.getZ(ib) : 1;
      const ncx = norm ? norm.getX(ic) : 0;
      const ncy = norm ? norm.getY(ic) : 0;
      const ncz = norm ? norm.getZ(ic) : 1;

      // Give front-facing face skin extra micro-stipple density so nose, cheeks & forehead read silky-smooth
      const avgNz = (naz + nbz + ncz) / 3;
      const frontFaceBoost =
        item.part === 0 && avgNz > 0.22 && ay + by + cy > -1.05 ? 1.0 + avgNz * 1.15 : 1.0;

      totalWeight += area * item.densityWeight * frontFaceBoost;

      tris.push({
        ax, ay, az,
        bx, by, bz,
        cx, cy, cz,
        nax, nay, naz,
        nbx, nby, nbz,
        ncx, ncy, ncz,
        part: item.part,
        luma: item.luma,
        isEye: item.isEye,
        sizeMul: item.sizeMul,
        decalPriority: item.decalPriority,
        lowMist: item.lowMist,
        cumWeight: totalWeight,
      });
    }
  }

  const posList: number[] = [];
  const normList: number[] = [];
  const randList: number[] = [];
  const ambList: number[] = [];
  const partList: number[] = [];
  const lumaList: number[] = [];
  const eyeList: number[] = [];

  if (tris.length > 0 && totalWeight > 0) {
    let accepted = 0;
    let attempts = 0;
    const maxAttempts = targetPoints * 3;
    while (accepted < targetPoints && attempts < maxAttempts) {
      attempts += 1;
      const r = rand() * totalWeight;
      let lo = 0;
      let hi = tris.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (tris[mid].cumWeight < r) lo = mid + 1;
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

      // Enforce layered front-face decal occlusion (skin < sclera < iris < pupil < lash/catchlight/brow/mouth)
      if (z > 0.25 && decalGrid.size > 0) {
        const topPri = decalGrid.get(decalKey(x, y)) ?? 0;
        if (t.decalPriority < topPri) continue;
      }

      let nx = t.nax * w + t.nbx * u + t.ncx * v;
      let ny = t.nay * w + t.nby * u + t.ncy * v;
      let nz = t.naz * w + t.nbz * u + t.ncz * v;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;

      let mistAff = t.lowMist ? 0.05 : computeMistAffinity(x, y, z, nx, ny, nz, t.part);
      // Keep front/mid curly hair clusters crisp enough to read spherical Mii curls while outer halo mists
      if (t.part === 1 && !t.lowMist && z > -0.08) {
        mistAff *= 0.52;
      }

      posList.push(x, y, z);
      normList.push(nx, ny, nz);
      randList.push(rand(), mistAff, (0.72 + rand() * 0.54) * t.sizeMul);
      ambList.push(0);
      partList.push(t.part);
      lumaList.push(t.luma);
      eyeList.push(t.isEye ? 1 : 0);
      accepted += 1;
    }
  } else {
    for (const item of meshParts) {
      const geo = item.geometry;
      const pos = geo.getAttribute('position');
      const norm = geo.getAttribute('normal');
      if (!pos) continue;
      const stride = Math.max(1, Math.floor(pos.count / targetPoints));
      for (let i = 0; i < pos.count; i += stride) {
        const x = (pos.getX(i) - center.x) * scale;
        const y = (pos.getY(i) - center.y) * scale;
        const z = (pos.getZ(i) - center.z) * scale;
        const nx = norm ? norm.getX(i) : 0;
        const ny = norm ? norm.getY(i) : 0;
        const nz = norm ? norm.getZ(i) : 1;
        posList.push(x, y, z);
        normList.push(nx, ny, nz);
        randList.push(rand(), computeMistAffinity(x, y, z, nx, ny, nz, item.part), 0.72 + rand() * 0.62);
        ambList.push(0);
        partList.push(item.part);
        lumaList.push(item.luma);
        eyeList.push(item.isEye ? 1 : 0);
      }
    }
  }

  const surfCount = posList.length / 3;
  const ambientCount = Math.max(0, DOT_COUNT_MESH - surfCount);
  for (let i = 0; i < ambientCount; i++) {
    const ptIdx = Math.floor(rand() * surfCount);
    const idx = ptIdx * 3;
    const sx = posList[idx];
    const sy = posList[idx + 1];
    const sz = posList[idx + 2];
    const nx = normList[idx];
    const ny = normList[idx + 1];
    const nz = normList[idx + 2];
    const spread = 0.04 + Math.pow(rand(), 1.5) * 0.22;
    posList.push(
      sx + nx * spread + (rand() - 0.5) * 0.08,
      sy + ny * spread + (rand() - 0.4) * 0.1,
      sz + nz * spread + (rand() - 0.5) * 0.08,
    );
    normList.push(nx, ny, nz);
    randList.push(rand(), 0.7 + rand() * 0.3, 0.8 + rand() * 0.9);
    ambList.push(1);
    const srcPart = partList[ptIdx];
    partList.push(srcPart === 2 || srcPart === 4 ? 0 : srcPart);
    lumaList.push(0.75);
    eyeList.push(0);
  }

  const totalCount = posList.length / 3;
  const displayLabel = sourceLabel.toLowerCase() === 'mii-head.glb' ? '3D avatar bust' : sourceLabel;
  return {
    positions: new Float32Array(posList),
    normals: new Float32Array(normList),
    randoms: new Float32Array(randList),
    isAmbient: new Float32Array(ambList),
    part: new Float32Array(partList),
    luma: new Float32Array(lumaList),
    eye: new Float32Array(eyeList),
    usePhotoTexture: false,
    isPhotoRelief: false,
    count: totalCount,
    sourceLabel: displayLabel,
  };
}

function collectObjectGeometries(root: THREE.Object3D): CollectedMeshPart[] {
  const out: CollectedMeshPart[] = [];
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      const meta = classifyExternalMesh(obj);
      if (!meta) return;
      const cloned = obj.geometry.clone();
      cloned.applyMatrix4(obj.matrixWorld);
      out.push({ geometry: cloned, ...meta });
    }
  });
  return out;
}

export async function loadModelFromUrl(url: string): Promise<HeadPointCloudData | null> {
  const ext = url.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('text/html')) return null;
    const buffer = await res.arrayBuffer();
    return await parseModelBuffer(buffer, ext, url.split('/').pop() ?? 'head');
  } catch {
    return null;
  }
}

export async function loadModelFromFile(file: File): Promise<HeadPointCloudData> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const buffer = await file.arrayBuffer();
  const cloud = await parseModelBuffer(buffer, ext, file.name);
  if (!cloud) {
    throw new Error(`Unsupported or empty 3D model format: ${file.name}`);
  }
  return cloud;
}

function parseBakedPortraitBin(buffer: ArrayBuffer): HeadPointCloudData | null {
  if (buffer.byteLength < 8) return null;
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  // 'PTC1' = 2.5D neural depth portrait, 'PTC2' = 360° photo-textured skeletal 3D head
  if (magic !== 0x50544331 && magic !== 0x50544332) return null;
  const isRelief = magic === 0x50544331;
  const srcCount = view.getUint32(4, true);
  if (buffer.byteLength < 8 + srcCount * 20) return null;

  // Evenly thin the baked cloud down to the baked-head dot budget
  const count = Math.min(srcCount, DOT_COUNT_BAKED);

  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const randoms = new Float32Array(count * 3);
  const isAmbient = new Float32Array(count);
  const part = new Float32Array(count);
  const luma = new Float32Array(count);

  let w = 0;
  for (let s = 0; s < srcCount && w < count; s++) {
    if (Math.floor(((s + 1) * count) / srcCount) === Math.floor((s * count) / srcCount)) continue;
    const i = w++;
    const off = 8 + s * 20;
    const p3 = i * 3;
    positions[p3] = view.getFloat32(off, true);
    positions[p3 + 1] = view.getFloat32(off + 4, true);
    positions[p3 + 2] = view.getFloat32(off + 8, true);

    normals[p3] = (view.getUint8(off + 12) / 255) * 2 - 1;
    normals[p3 + 1] = (view.getUint8(off + 13) / 255) * 2 - 1;
    normals[p3 + 2] = (view.getUint8(off + 14) / 255) * 2 - 1;

    luma[i] = view.getUint8(off + 15) / 255;

    randoms[p3] = view.getUint8(off + 16) / 255;
    randoms[p3 + 1] = view.getUint8(off + 17) / 255;
    randoms[p3 + 2] = 0.5 + (view.getUint8(off + 18) / 255) * 1.5;

    const flags = view.getUint8(off + 19);
    part[i] = flags & 1 ? 1 : 0;
    isAmbient[i] = flags & 2 ? 1 : 0;
  }

  return {
    positions,
    normals,
    randoms,
    isAmbient,
    part,
    luma,
    usePhotoTexture: true,
    isPhotoRelief: isRelief,
    count,
    sourceLabel: isRelief ? '2.5D depth portrait' : '3D textured head',
  };
}

async function parseModelBuffer(
  buffer: ArrayBuffer,
  ext: string,
  label: string,
): Promise<HeadPointCloudData | null> {
  if (ext === 'bin') {
    return parseBakedPortraitBin(buffer);
  }
  if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    const gltf = await loader.parseAsync(buffer, '');
    const geos = collectObjectGeometries(gltf.scene);
    if (!geos.length) return null;
    return sampleMeshesToCloud(geos, label);
  }
  if (ext === 'obj') {
    const loader = new OBJLoader();
    const text = new TextDecoder().decode(buffer);
    const group = loader.parse(text);
    const geos = collectObjectGeometries(group);
    if (!geos.length) return null;
    return sampleMeshesToCloud(geos, label);
  }
  if (ext === 'ply') {
    const loader = new PLYLoader();
    const geo = loader.parse(buffer);
    return sampleMeshesToCloud(
      [{ geometry: geo, part: 0, luma: 0.75, densityWeight: 1, sizeMul: 1, decalPriority: 0, lowMist: false }],
      label,
    );
  }
  return null;
}
