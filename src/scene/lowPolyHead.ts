import * as THREE from 'three';
import type { HeadPointCloudData } from './headGeometry';
import { DOT_COUNT_MESH } from './dotBudget';

interface TriSpec {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  cx: number; cy: number; cz: number;
  nx: number; ny: number; nz: number;
  area: number;
  part: number; // 0 = skin, 1 = hair/brows/eyes, 2 = glasses, 3 = collar/jacket
  edgeAccent?: boolean;
}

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

function makeTri(
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  part: number,
  edgeAccent = true,
): TriSpec | null {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const acx = c[0] - a[0];
  const acy = c[1] - a[1];
  const acz = c[2] - a[2];

  const cx = aby * acz - abz * acy;
  const cy = abz * acx - abx * acz;
  const cz = abx * acy - aby * acx;
  const len = Math.hypot(cx, cy, cz);
  if (len < 1e-7) return null;

  return {
    ax: a[0], ay: a[1], az: a[2],
    bx: b[0], by: b[1], bz: b[2],
    cx: c[0], cy: c[1], cz: c[2],
    nx: cx / len, ny: cy / len, nz: cz / len,
    area: len * 0.5,
    part,
    edgeAccent,
  };
}

function pushMirroredTri(
  tris: TriSpec[],
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  part: number,
  edgeAccent = true,
): void {
  const tRight = makeTri(a, b, c, part, edgeAccent);
  if (tRight) tris.push(tRight);

  const ma: [number, number, number] = [-a[0], a[1], a[2]];
  const mb: [number, number, number] = [-b[0], b[1], b[2]];
  const mc: [number, number, number] = [-c[0], c[1], c[2]];
  // Reverse winding when mirroring across X=0 so outward normal stays outward
  const tLeft = makeTri(ma, mc, mb, part, edgeAccent);
  if (tLeft) tris.push(tLeft);
}

function pushMirroredQuad(
  tris: TriSpec[],
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  d: [number, number, number],
  part: number,
  flipDiag = false,
): void {
  if (!flipDiag) {
    pushMirroredTri(tris, a, b, c, part);
    pushMirroredTri(tris, a, c, d, part);
  } else {
    pushMirroredTri(tris, a, b, d, part);
    pushMirroredTri(tris, b, c, d, part);
  }
}

/**
 * Generates an icosahedron (20 crisp flat triangular facets) scaled & rotated
 * for faceted low-poly curly hair clusters.
 */
const ICO_PHI = (1 + Math.sqrt(5)) / 2;
const ICO_VERTS: [number, number, number][] = (
  [
    [-1, ICO_PHI, 0], [1, ICO_PHI, 0], [-1, -ICO_PHI, 0], [1, -ICO_PHI, 0],
    [0, -1, ICO_PHI], [0, 1, ICO_PHI], [0, -1, -ICO_PHI], [0, 1, -ICO_PHI],
    [ICO_PHI, 0, -1], [ICO_PHI, 0, 1], [-ICO_PHI, 0, -1], [-ICO_PHI, 0, 1],
  ] as [number, number, number][]
).map(([x, y, z]) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
});

const ICO_FACES: [number, number, number][] = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

function pushIcoCluster(
  tris: TriSpec[],
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  rotY: number,
  rotX: number,
  part: number,
): void {
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const cosX = Math.cos(rotX);
  const sinX = Math.sin(rotX);

  const verts: [number, number, number][] = ICO_VERTS.map(([vx, vy, vz]) => {
    const sx = vx * rx;
    const sy = vy * ry;
    const sz = vz * rz;
    // Rotate X then Y
    const y1 = sy * cosX - sz * sinX;
    const z1 = sy * sinX + sz * cosX;
    const x2 = sx * cosY + z1 * sinY;
    const z2 = -sx * sinY + z1 * cosY;
    return [cx + x2, cy + y1, cz + z2];
  });

  for (const [ia, ib, ic] of ICO_FACES) {
    const t = makeTri(verts[ia], verts[ib], verts[ic], part, true);
    if (t) tris.push(t);
  }
}

/**
 * Builds a clean, intentional low-poly faceted 3D portrait bust of Emanuele:
 * - Hand-authored symmetric low-poly face topology (tall open forehead, crisp
 *   angular jawline, sculpted straight nose, expressive brow ridge, subtle smile)
 * - Low-poly faceted ears & V-collar shoulders dissolving into mist
 * - Geometric icosahedral curly hair clusters matching Emanuele's neat curls
 * - Thin 16-gon faceted round wire glasses (rims, bridge, straight temple arms)
 * - Dual-sampled: flat-faceted stipple + sharp polygonal wireframe edge dots
 */
export function buildLowPolyHeadCloud(): HeadPointCloudData {
  const rand = mulberry32(0x9f3c21a7);
  const tris: TriSpec[] = [];

  // =========================================================================
  // 1. Symmetric low-poly head & bust topology (right half x >= 0, mirrored)
  //    10 columns from front centerline (j=0) around side to back centerline (j=9)
  // =========================================================================
  type Ring = [number, number, number][];

  const rings: Ring[] = [
    // 0: Bust base cut (wide tailored shoulders dissolving softly into mist)
    [
      [0.0, -1.04, 0.24], [0.18, -1.04, 0.22], [0.36, -1.04, 0.16], [0.54, -1.04, 0.06],
      [0.68, -1.04, -0.06], [0.66, -1.04, -0.20], [0.54, -1.04, -0.34], [0.38, -1.04, -0.44],
      [0.19, -1.04, -0.50], [0.0, -1.04, -0.52],
    ],
    // 1: Collar / upper shoulder slope (crisp V-collar break at j=0..2)
    [
      [0.0, -0.84, 0.18], [0.14, -0.86, 0.20], [0.30, -0.88, 0.15], [0.46, -0.92, 0.04],
      [0.54, -0.94, -0.08], [0.48, -0.92, -0.22], [0.38, -0.90, -0.34], [0.26, -0.88, -0.42],
      [0.13, -0.87, -0.46], [0.0, -0.86, -0.47],
    ],
    // 2: Mid athletic neck
    [
      [0.0, -0.64, 0.15], [0.09, -0.64, 0.13], [0.17, -0.64, 0.07], [0.22, -0.64, -0.02],
      [0.24, -0.64, -0.12], [0.23, -0.64, -0.22], [0.20, -0.64, -0.30], [0.15, -0.64, -0.36],
      [0.08, -0.64, -0.39], [0.0, -0.64, -0.40],
    ],
    // 3: Under-chin / submental tuck (creates crisp shadow break under jaw!)
    [
      [0.0, -0.50, 0.23], [0.10, -0.50, 0.20], [0.19, -0.49, 0.12], [0.25, -0.48, 0.02],
      [0.26, -0.47, -0.10], [0.25, -0.47, -0.22], [0.22, -0.48, -0.32], [0.16, -0.49, -0.38],
      [0.08, -0.49, -0.41], [0.0, -0.49, -0.42],
    ],
    // 4: Crisp sculpted chin & angular jawline (gonion corner at j=4)
    [
      [0.0, -0.45, 0.48], [0.12, -0.44, 0.45], [0.23, -0.40, 0.34], [0.33, -0.36, 0.19],
      [0.37, -0.32, 0.01], [0.35, -0.30, -0.17], [0.30, -0.32, -0.33], [0.22, -0.34, -0.44],
      [0.11, -0.35, -0.49], [0.0, -0.36, -0.51],
    ],
    // 5: Lower lip & lower cheek plane
    [
      [0.0, -0.29, 0.56], [0.12, -0.28, 0.52], [0.24, -0.26, 0.43], [0.36, -0.23, 0.28],
      [0.43, -0.19, 0.08], [0.43, -0.17, -0.14], [0.38, -0.18, -0.34], [0.29, -0.20, -0.49],
      [0.15, -0.21, -0.58], [0.0, -0.22, -0.60],
    ],
    // 6: Subtle warm closed-mouth smile crease (upturned gently at j=2)
    [
      [0.0, -0.225, 0.535], [0.10, -0.22, 0.505], [0.205, -0.198, 0.43], [0.38, -0.16, 0.31],
      [0.46, -0.11, 0.09], [0.47, -0.09, -0.14], [0.43, -0.10, -0.36], [0.33, -0.11, -0.53],
      [0.18, -0.12, -0.63], [0.0, -0.12, -0.66],
    ],
    // 7: Upper lip & nose underside / cheek apple
    [
      [0.0, -0.125, 0.605], [0.095, -0.115, 0.575], [0.23, -0.10, 0.485], [0.40, -0.07, 0.34],
      [0.48, -0.03, 0.11], [0.49, -0.01, -0.14], [0.46, -0.01, -0.38], [0.36, -0.02, -0.56],
      [0.20, -0.02, -0.67], [0.0, -0.02, -0.70],
    ],
    // 8: Sculpted nose tip (j=0 projecting to z=0.72!) & cheekbone apex
    [
      [0.0, -0.045, 0.725], [0.095, -0.055, 0.59], [0.24, -0.02, 0.515], [0.42, 0.01, 0.37],
      [0.50, 0.04, 0.12], [0.51, 0.06, -0.14], [0.48, 0.07, -0.39], [0.38, 0.08, -0.58],
      [0.21, 0.09, -0.69], [0.0, 0.09, -0.73],
    ],
    // 9: Recessed eye line (nose bridge at j=0, eye hollows at j=1..2, outer orbit j=3)
    [
      [0.0, 0.115, 0.605], [0.11, 0.11, 0.495], [0.23, 0.108, 0.475], [0.38, 0.115, 0.415],
      [0.49, 0.13, 0.16], [0.52, 0.15, -0.13], [0.50, 0.17, -0.39], [0.40, 0.18, -0.59],
      [0.22, 0.19, -0.71], [0.0, 0.19, -0.74],
    ],
    // 10: Expressive brow ridge (projects cleanly above the round lenses!)
    [
      [0.0, 0.255, 0.575], [0.12, 0.265, 0.555], [0.25, 0.262, 0.525], [0.39, 0.245, 0.41],
      [0.49, 0.25, 0.17], [0.53, 0.27, -0.12], [0.51, 0.29, -0.38], [0.41, 0.30, -0.58],
      [0.23, 0.31, -0.70], [0.0, 0.31, -0.73],
    ],
    // 11: Tall wide open forehead & hairline transition
    [
      [0.0, 0.49, 0.51], [0.14, 0.49, 0.495], [0.28, 0.485, 0.445], [0.40, 0.46, 0.32],
      [0.48, 0.45, 0.12], [0.51, 0.46, -0.14], [0.48, 0.47, -0.38], [0.39, 0.48, -0.56],
      [0.21, 0.49, -0.66], [0.0, 0.49, -0.69],
    ],
    // 12: Upper cranium dome (underneath curly hair crown)
    [
      [0.0, 0.72, 0.34], [0.12, 0.72, 0.32], [0.24, 0.71, 0.26], [0.34, 0.70, 0.15],
      [0.39, 0.69, -0.02], [0.40, 0.69, -0.20], [0.36, 0.70, -0.37], [0.28, 0.71, -0.49],
      [0.15, 0.71, -0.56], [0.0, 0.72, -0.58],
    ],
  ];

  // Stitch adjacent vertical rings into crisp flat-faceted triangles
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    for (let j = 0; j < r0.length - 1; j++) {
      // Assign semantic part: collar base = 3, brow band = 1, rest skin = 0
      let part = 0;
      if (i === 0) {
        part = 3;
      } else if (i === 1 && j >= 2) {
        part = 3;
      } else if (i === 11 || i === 12) {
        part = 1; // Top dome sits under curls
      } else if (i >= 5 && j >= 6) {
        part = 1; // Back of head hair zone
      }

      // Alternate diagonal direction around cheekbones/nose for symmetrical crisp low-poly look
      const flip = (i + j) % 2 === 1;
      // Winding (r0[j], r0[j+1], r1[j+1], r1[j]) faces outward on the +X right half
      pushMirroredQuad(tris, r0[j], r0[j + 1], r1[j + 1], r1[j], part, flip);
    }
  }

  // Cap top crown apex cleanly
  const topRing = rings[rings.length - 1];
  const crownApex: [number, number, number] = [0.0, 0.84, -0.10];
  for (let j = 0; j < topRing.length - 1; j++) {
    pushMirroredTri(tris, topRing[j], topRing[j + 1], crownApex, 1);
  }

  // =========================================================================
  // 2. Expressive low-poly eyebrow plates & eye accents (part = 1)
  // =========================================================================
  const browBot0: [number, number, number] = [0.06, 0.242, 0.568];
  const browBot1: [number, number, number] = [0.20, 0.256, 0.545];
  const browBot2: [number, number, number] = [0.33, 0.232, 0.455];
  const browTop0: [number, number, number] = [0.06, 0.282, 0.562];
  const browTop1: [number, number, number] = [0.20, 0.296, 0.538];
  const browTop2: [number, number, number] = [0.33, 0.262, 0.448];
  pushMirroredQuad(tris, browBot0, browBot1, browTop1, browTop0, 1);
  pushMirroredQuad(tris, browBot1, browBot2, browTop2, browTop1, 1);

  // Crisp low-poly hexagonal iris/eye diamond sitting cleanly in each recessed orbit
  const eyeC: [number, number, number] = [0.205, 0.112, 0.506];
  const eyePts: [number, number, number][] = [];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    eyePts.push([eyeC[0] + Math.cos(a) * 0.038, eyeC[1] + Math.sin(a) * 0.032, eyeC[2] - 0.008]);
  }
  for (let k = 0; k < 6; k++) {
    pushMirroredTri(tris, eyeC, eyePts[k], eyePts[(k + 1) % 6], 1, false);
  }

  // =========================================================================
  // 3. Crisp faceted low-poly ears (hexagonal sculpted ear shell)
  // =========================================================================
  const earBase: [number, number, number][] = [
    [0.49, 0.13, -0.06],
    [0.50, 0.14, -0.15],
    [0.49, 0.02, -0.19],
    [0.46, -0.12, -0.14],
    [0.45, -0.14, -0.05],
    [0.48, -0.01, -0.02],
  ];
  const earRim: [number, number, number][] = [
    [0.54, 0.14, -0.08],
    [0.57, 0.12, -0.18],
    [0.58, 0.00, -0.22],
    [0.54, -0.13, -0.16],
    [0.50, -0.15, -0.07],
    [0.51, -0.01, -0.04],
  ];
  const earCenter: [number, number, number] = [0.535, 0.00, -0.12];
  for (let k = 0; k < 6; k++) {
    const kn = (k + 1) % 6;
    pushMirroredQuad(tris, earBase[k], earBase[kn], earRim[kn], earRim[k], 0);
    pushMirroredTri(tris, earRim[k], earRim[kn], earCenter, 0);
  }

  // =========================================================================
  // 4. Faceted low-poly curly hair crown (icosahedral curl clusters, part = 1)
  //    Clean wide open forehead hairline + neat close-cropped curls!
  // =========================================================================
  const curlSpec: [number, number, number, number, number, number][] = [
    // Front hairline curls (clean horizontal arch above wide forehead)
    [0.0, 0.59, 0.44, 0.13, 0.105, 0.12],
    [0.16, 0.59, 0.42, 0.13, 0.105, 0.12],
    [0.31, 0.56, 0.34, 0.13, 0.11, 0.12],
    [0.43, 0.49, 0.21, 0.12, 0.115, 0.12],
    // Mid-crown neat curly cap
    [0.0, 0.74, 0.24, 0.16, 0.12, 0.15],
    [0.20, 0.72, 0.22, 0.15, 0.12, 0.14],
    [0.37, 0.65, 0.13, 0.14, 0.12, 0.14],
    [0.47, 0.52, 0.02, 0.12, 0.125, 0.13],
    // Apex & upper crown
    [0.0, 0.81, 0.02, 0.17, 0.12, 0.16],
    [0.21, 0.78, -0.02, 0.16, 0.12, 0.15],
    [0.38, 0.69, -0.10, 0.15, 0.13, 0.15],
    [0.48, 0.54, -0.18, 0.13, 0.135, 0.14],
    // Close-cropped side temple & sideburn curls
    [0.48, 0.37, 0.10, 0.095, 0.11, 0.11],
    [0.495, 0.25, 0.03, 0.08, 0.10, 0.095],
    [0.485, 0.15, 0.01, 0.07, 0.085, 0.075],
    // Upper back & occipital curls
    [0.0, 0.78, -0.24, 0.17, 0.13, 0.16],
    [0.22, 0.74, -0.28, 0.16, 0.13, 0.15],
    [0.40, 0.63, -0.35, 0.15, 0.14, 0.15],
    [0.0, 0.62, -0.48, 0.17, 0.16, 0.15],
    [0.23, 0.56, -0.49, 0.16, 0.16, 0.15],
    [0.41, 0.44, -0.44, 0.14, 0.15, 0.14],
    [0.48, 0.32, -0.28, 0.12, 0.14, 0.13],
    // Lower nape curls
    [0.0, 0.38, -0.59, 0.17, 0.17, 0.14],
    [0.22, 0.34, -0.57, 0.15, 0.16, 0.14],
    [0.39, 0.25, -0.49, 0.13, 0.14, 0.13],
    [0.0, 0.12, -0.61, 0.15, 0.15, 0.12],
    [0.20, 0.10, -0.57, 0.14, 0.14, 0.12],
  ];

  for (const [cx, cy, cz, rx, ry, rz] of curlSpec) {
    const rY = rand() * Math.PI * 2;
    const rX = rand() * Math.PI * 2;
    pushIcoCluster(tris, cx, cy, cz, rx, ry, rz, rY, rX, 1);
    if (cx > 0.01) {
      pushIcoCluster(tris, -cx, cy, cz, rx, ry, rz, -rY, rX + 0.5, 1);
    }
  }

  // =========================================================================
  // 5. Low-poly faceted thin round wire glasses (14-gon rims + bridge + arms, part = 2)
  // =========================================================================
  const posList: number[] = [];
  const normList: number[] = [];
  const randList: number[] = [];
  const ambList: number[] = [];
  const partList: number[] = [];

  const pushDot = (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    part: number,
    isAmbient: number,
    sizeMul = 1.0,
    mistBoost = 0.0,
  ): void => {
    const baseFade = THREE.MathUtils.smoothstep(-y, 0.65, 1.06);
    const crownLift = THREE.MathUtils.smoothstep(y, 0.56, 1.02) * 0.45;
    const silhouette = 1.0 - Math.max(0, nz);
    const backness = THREE.MathUtils.smoothstep(-z, -0.05, 0.65);
    const faceGuard =
      part === 0 && Math.abs(x) < 0.36 && y > -0.35 && y < 0.34 && z > 0.32 ? 0.22 : 1.0;

    const mistAffinity =
      part === 2
        ? 0.08
        : THREE.MathUtils.clamp(
            (baseFade * 0.95 + backness * 0.42 + silhouette * 0.26 + crownLift + mistBoost) *
              faceGuard,
            0.05,
            1.0,
          );

    posList.push(x, y, z);
    normList.push(nx, ny, nz);
    randList.push(rand(), mistAffinity, (0.72 + rand() * 0.52) * sizeMul);
    ambList.push(isAmbient);
    partList.push(part);
  };

  // Sample ~17,500 flat-faceted surface dots (area-weighted across triangles)
  let totalArea = 0;
  const cumArea = new Float32Array(tris.length);
  for (let i = 0; i < tris.length; i++) {
    totalArea += tris[i].area;
    cumArea[i] = totalArea;
  }

  const surfaceDots = 62200;
  for (let i = 0; i < surfaceDots; i++) {
    const r = rand() * totalArea;
    let lo = 0;
    let hi = tris.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (cumArea[mid] < r) lo = mid + 1;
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
    pushDot(x, y, z, t.nx, t.ny, t.nz, t.part, 0, 1.0, t.part === 1 ? 0.16 : 0.0);
  }

  // Sample crisp wireframe-edge stipple dots along low-poly polygon edges!
  // This gives the unmistakable faceted geometric low-poly wireframe-in-dots signature!
  const seenEdges = new Set<string>();
  const qKey = (x: number, y: number, z: number): string =>
    `${Math.round(x * 200)},${Math.round(y * 200)},${Math.round(z * 200)}`;

  for (const t of tris) {
    if (!t.edgeAccent) continue;
    const edges: [[number, number, number], [number, number, number]][] = [
      [[t.ax, t.ay, t.az], [t.bx, t.by, t.bz]],
      [[t.bx, t.by, t.bz], [t.cx, t.cy, t.cz]],
      [[t.cx, t.cy, t.cz], [t.ax, t.ay, t.az]],
    ];
    for (const [p0, p1] of edges) {
      const k0 = qKey(p0[0], p0[1], p0[2]);
      const k1 = qKey(p1[0], p1[1], p1[2]);
      const ek = k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
      if (seenEdges.has(ek)) continue;
      seenEdges.add(ek);

      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
      // Crisp wireframe-edge dots outlining every polygonal facet on face & crown
      const isFrontFace = t.part === 0 && p0[2] + p1[2] > 0.1;
      const spacing = isFrontFace ? 0.017 : 0.032;
      const steps = Math.max(2, Math.min(14, Math.floor(len / spacing)));
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const x = p0[0] + (p1[0] - p0[0]) * f;
        const y = p0[1] + (p1[1] - p0[1]) * f;
        const z = p0[2] + (p1[2] - p0[2]) * f;
        // Tag front face polygon edges as part=4 so wireframe edges gleam crisply
        const edgePart = isFrontFace ? 4 : t.part;
        pushDot(
          x + t.nx * 0.003,
          y + t.ny * 0.003,
          z + t.nz * 0.003,
          t.nx,
          t.ny,
          t.nz,
          edgePart,
          0,
          isFrontFace ? 1.08 : 1.0,
          0.0,
        );
      }
    }
  }

  // Faceted 14-gon thin round wire glasses (iconic low-poly geometry!)
  const addWireSegment = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    radius: number,
    steps: number,
  ): void => {
    const dir = new THREE.Vector3(bx - ax, by - ay, bz - az);
    const len = dir.length();
    if (len < 1e-5) return;
    dir.divideScalar(len);
    const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(dir, up).normalize();
    const v = new THREE.Vector3().crossVectors(dir, u).normalize();

    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const cx = ax + (bx - ax) * f;
      const cy = ay + (by - ay) * f;
      const cz = az + (bz - az) * f;
      for (let j = 0; j < 3; j++) {
        const ang = (j / 3) * Math.PI * 2 + rand() * 0.6;
        const nx = u.x * Math.cos(ang) + v.x * Math.sin(ang);
        const ny = u.y * Math.cos(ang) + v.y * Math.sin(ang);
        const nz = u.z * Math.cos(ang) + v.z * Math.sin(ang);
        pushDot(cx + nx * radius, cy + ny * radius, cz + nz * radius, nx, ny, nz, 2, 0, 0.95);
      }
    }
  };

  const rimSides = 14;
  const rimRx = 0.144;
  const rimRy = 0.132;
  const rimCenterY = 0.106;

  for (const side of [-1, 1]) {
    const cx = side * 0.208;
    const pts: [number, number, number][] = [];
    for (let k = 0; k < rimSides; k++) {
      const ang = (k / rimSides) * Math.PI * 2;
      const px = cx + Math.cos(ang) * rimRx;
      const py = rimCenterY + Math.sin(ang) * rimRy;
      const wrap = Math.pow(Math.abs(px) / 0.36, 1.8) * 0.075;
      const pz = 0.642 - wrap;
      pts.push([px, py, pz]);
    }
    for (let k = 0; k < rimSides; k++) {
      const p0 = pts[k];
      const p1 = pts[(k + 1) % rimSides];
      addWireSegment(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.0056, 10);
    }

    // Endpiece + crisp straight low-poly temple arm + ear hook
    const lug0: [number, number, number] = [side * 0.35, 0.13, 0.568];
    const lug1: [number, number, number] = [side * 0.398, 0.13, 0.556];
    const earTop: [number, number, number] = [side * 0.52, 0.128, -0.05];
    const earHook: [number, number, number] = [side * 0.495, 0.03, -0.17];
    addWireSegment(lug0[0], lug0[1], lug0[2], lug1[0], lug1[1], lug1[2], 0.0052, 7);
    addWireSegment(lug1[0], lug1[1], lug1[2], earTop[0], earTop[1], earTop[2], 0.0048, 38);
    addWireSegment(earTop[0], earTop[1], earTop[2], earHook[0], earHook[1], earHook[2], 0.0048, 12);
  }

  // Faceted 3-segment angular bridge across nose
  const br0: [number, number, number] = [-0.064, 0.132, 0.638];
  const br1: [number, number, number] = [-0.022, 0.152, 0.654];
  const br2: [number, number, number] = [0.022, 0.152, 0.654];
  const br3: [number, number, number] = [0.064, 0.132, 0.638];
  addWireSegment(br0[0], br0[1], br0[2], br1[0], br1[1], br1[2], 0.0052, 8);
  addWireSegment(br1[0], br1[1], br1[2], br2[0], br2[1], br2[2], 0.0052, 8);
  addWireSegment(br2[0], br2[1], br2[2], br3[0], br3[1], br3[2], 0.0052, 8);

  // =========================================================================
  // 6. Ambient curling mist wisps peeling off outer low-poly silhouette & base
  // =========================================================================
  const surfCount = posList.length / 3;
  const ambientCount = Math.max(0, DOT_COUNT_MESH - surfCount);
  for (let i = 0; i < ambientCount; i++) {
    const idx = Math.floor(rand() * surfCount);
    const p3 = idx * 3;
    const sx = posList[p3];
    const sy = posList[p3 + 1];
    const sz = posList[p3 + 2];
    const nx = normList[p3];
    const ny = normList[p3 + 1];
    const nz = normList[p3 + 2];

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
    sourceLabel: 'low-poly mesh',
  };
}
