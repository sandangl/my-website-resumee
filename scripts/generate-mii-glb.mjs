/**
 * Procedural 3D Mii Bust Generator -> Binary glTF 2.0 (.glb)
 *
 * Generates `public/models/mii-head.glb` matching Emanuele's approved Mii v2 concept:
 * - Silky-smooth analytical Switch-Mii head, tall open rectangular forehead, defined jaw & chin,
 *   seamless friendly 3D Mii nose, C-shaped ears & tapered neck
 * - Smooth spherical Switch-Mii dark curl clusters (full 360° crown, temples & tapered nape)
 * - Surface-projected curved 3D Mii facial decals (bold arched brows, expressive almond eyes
 *   with white sclera, rich espresso-brown iris, deep pupil, crisp catchlight, upper lash arch,
 *   and warm upturned closed-mouth smile)
 * - Thin round gunmetal-bronze wire glasses + arched bridge + nosepads + temple arms + subtle lenses
 * - Watertight sculptural mid-chest breathing bust: charcoal tailored blazer with continuous
 *   3D notched lapels + breast pocket welt over a matte-black open-collar shirt with buttons
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.resolve(__dirname, '../public/models/mii-head.glb');

/* -------------------- Math & Smooth SDF Helpers -------------------- */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function smax(a, b, k) {
  return -smin(-a, -b, k);
}

function sdSphere(px, py, pz, cx, cy, cz, r) {
  return Math.hypot(px - cx, py - cy, pz - cz) - r;
}

function sdEllipsoid(px, py, pz, cx, cy, cz, rx, ry, rz) {
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  const k0 = Math.hypot(dx / rx, dy / ry, dz / rz);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1 = Math.hypot(dx / (rx * rx), dy / (ry * ry), dz / (rz * rz));
  return (k0 * (k0 - 1)) / k1;
}

function sdCapsule(px, py, pz, ax, ay, az, bx, by, bz, ra, rb) {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const lenSq = bax * bax + bay * bay + baz * baz;
  const h = clamp((pax * bax + pay * bay + paz * baz) / lenSq, 0, 1);
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  const dz = paz - baz * h;
  return Math.hypot(dx, dy, dz) - (ra + (rb - ra) * h);
}

function sdfNormal(fn, x, y, z) {
  const e = 0.0015;
  const nx = fn(x + e, y, z) - fn(x - e, y, z);
  const ny = fn(x, y + e, z) - fn(x, y - e, z);
  const nz = fn(x, y, z + e) - fn(x, y, z - e);
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

/* -------------------- 1. Silky-Smooth Switch-Mii Head & Nose SDF -------------------- */

function miiFaceBaseSDF(px, py, pz) {
  // Primary smooth Switch-Mii cranium volume
  let d = sdEllipsoid(px, py, pz, 0, 0.26, -0.04, 0.452, 0.54, 0.515);

  // Tall clean open forehead breadth
  const forehead = sdEllipsoid(px, py, pz, 0, 0.38, 0.06, 0.412, 0.30, 0.412);
  d = smin(d, forehead, 0.16);

  // Smooth lower face & defined angular Mii jaw tapering cleanly to chin
  const lowerFace = sdEllipsoid(px, py, pz, 0, -0.03, 0.09, 0.402, 0.31, 0.385);
  d = smin(d, lowerFace, 0.16);

  const chin = sdEllipsoid(px, py, pz, 0, -0.265, 0.22, 0.212, 0.115, 0.235);
  d = smin(d, chin, 0.15);

  const chinTip = sdEllipsoid(px, py, pz, 0, -0.305, 0.305, 0.132, 0.075, 0.125);
  d = smin(d, chinTip, 0.11);

  const chinGroove = sdEllipsoid(px, py, pz, 0, -0.218, 0.475, 0.095, 0.019, 0.026);
  d = smax(d, -chinGroove, 0.035);

  return d;
}

function miiHeadSDF(px, py, pz) {
  const ax = Math.abs(px);
  let d = miiFaceBaseSDF(px, py, pz);

  // Seamless sculpted 3D Switch-Mii nose (continuous bridge ramp into soft rounded tip)
  const noseBridge = sdCapsule(px, py, pz, 0, 0.205, 0.435, 0, 0.028, 0.558, 0.028, 0.050);
  d = smin(d, noseBridge, 0.054);

  const noseTip = sdEllipsoid(px, py, pz, 0, 0.024, 0.562, 0.052, 0.045, 0.052);
  d = smin(d, noseTip, 0.036);

  const nostrilWing = sdSphere(ax, py, pz, 0.048, 0.012, 0.514, 0.031);
  d = smin(d, nostrilWing, 0.028);

  return d;
}

function faceSurfaceZ(x, y) {
  let lo = 0.0;
  let hi = 0.72;
  for (let i = 0; i < 28; i++) {
    const mid = 0.5 * (lo + hi);
    if (miiHeadSDF(x, y, mid) < 0) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

function buildStarSdfGeometry(sdfFn, origin, detail = 5, frontBias = 0.28) {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  const posAttr = ico.getAttribute('position');
  const qMap = new Map();
  const uniqueDirs = [];
  const indices = [];

  for (let i = 0; i < posAttr.count; i++) {
    let vx = posAttr.getX(i);
    let vy = posAttr.getY(i);
    let vz = posAttr.getZ(i);
    const key = `${Math.round(vx * 1e5)},${Math.round(vy * 1e5)},${Math.round(vz * 1e5)}`;
    let idx = qMap.get(key);
    if (idx === undefined) {
      if (frontBias > 0) {
        vz += frontBias * (1 - vz * vz);
        const l = Math.hypot(vx, vy, vz) || 1;
        vx /= l;
        vy /= l;
        vz /= l;
      }
      idx = uniqueDirs.length;
      uniqueDirs.push([vx, vy, vz]);
      qMap.set(key, idx);
    }
    indices.push(idx);
  }

  const positions = new Float32Array(uniqueDirs.length * 3);
  const normals = new Float32Array(uniqueDirs.length * 3);
  const [ox, oy, oz] = origin;

  for (let i = 0; i < uniqueDirs.length; i++) {
    const [dx, dy, dz] = uniqueDirs[i];
    let lo = 0.02;
    let hi = 1.6;
    for (let step = 0; step < 28; step++) {
      const mid = 0.5 * (lo + hi);
      if (sdfFn(ox + dx * mid, oy + dy * mid, oz + dz * mid) < 0) lo = mid;
      else hi = mid;
    }
    const t = 0.5 * (lo + hi);
    let px = ox + dx * t;
    let py = oy + dy * t;
    let pz = oz + dz * t;
    for (let k = 0; k < 2; k++) {
      const d = sdfFn(px, py, pz);
      const [nx, ny, nz] = sdfNormal(sdfFn, px, py, pz);
      px -= d * nx;
      py -= d * ny;
      pz -= d * nz;
    }
    const [nx, ny, nz] = sdfNormal(sdfFn, px, py, pz);
    positions[i * 3] = px;
    positions[i * 3 + 1] = py;
    positions[i * 3 + 2] = pz;
    normals[i * 3] = nx;
    normals[i * 3 + 1] = ny;
    normals[i * 3 + 2] = nz;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

/* -------------------- Indexed Geometry Merge & Mirror Helpers -------------------- */

function mergeBufferGeometries(geos) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    const p = g.getAttribute('position');
    totalVerts += p.count;
    totalIdx += g.index ? g.index.count : p.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIdx);

  let vOffset = 0;
  let iOffset = 0;
  for (const g of geos) {
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');

    for (let i = 0; i < pos.count; i++) {
      positions[(vOffset + i) * 3] = pos.getX(i);
      positions[(vOffset + i) * 3 + 1] = pos.getY(i);
      positions[(vOffset + i) * 3 + 2] = pos.getZ(i);
      normals[(vOffset + i) * 3] = norm.getX(i);
      normals[(vOffset + i) * 3 + 1] = norm.getY(i);
      normals[(vOffset + i) * 3 + 2] = norm.getZ(i);
    }

    if (g.index) {
      for (let i = 0; i < g.index.count; i++) {
        indices[iOffset + i] = vOffset + g.index.getX(i);
      }
      iOffset += g.index.count;
    } else {
      for (let i = 0; i < pos.count; i++) {
        indices[iOffset + i] = vOffset + i;
      }
      iOffset += pos.count;
    }
    vOffset += pos.count;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setIndex(new THREE.BufferAttribute(indices, 1));
  return out;
}

function mirrorGeometryX(geo) {
  const cloned = geo.clone();
  const pos = cloned.getAttribute('position');
  const norm = cloned.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, -pos.getX(i));
    if (norm) norm.setX(i, -norm.getX(i));
  }
  if (cloned.index) {
    const arr = cloned.index.array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
  }
  return cloned;
}

/* -------------------- 2. Smooth Mii Ears & Neck -------------------- */

function buildEarsGeometry() {
  const rightEarSDF = (px, py, pz) => {
    let d = sdEllipsoid(px, py, pz, 0.456, 0.105, -0.055, 0.070, 0.120, 0.086);
    const topHelix = sdEllipsoid(px, py, pz, 0.476, 0.148, -0.062, 0.064, 0.072, 0.076);
    d = smin(d, topHelix, 0.042);
    const lobe = sdSphere(px, py, pz, 0.450, 0.010, -0.038, 0.050);
    d = smin(d, lobe, 0.036);
    const concha = sdEllipsoid(px, py, pz, 0.504, 0.105, -0.032, 0.044, 0.068, 0.045);
    d = smax(d, -concha, 0.024);
    return d;
  };
  const rightEar = buildStarSdfGeometry(rightEarSDF, [0.446, 0.105, -0.055], 3, 0);
  return mergeBufferGeometries([rightEar, mirrorGeometryX(rightEar)]);
}

function buildNeckGeometry() {
  const neckSDF = (px, py, pz) => {
    const d = sdCapsule(px, py, pz, 0, -0.20, -0.03, 0, -0.66, -0.04, 0.164, 0.160);
    const throat = sdCapsule(px, py, pz, 0, -0.32, 0.065, 0, -0.67, 0.082, 0.088, 0.088);
    return smin(d, throat, 0.075);
  };
  return buildStarSdfGeometry(neckSDF, [0, -0.44, -0.02], 3, 0.15);
}

/* -------------------- 3. Full Switch-Mii Hair Cap & Smooth Plump Curl Spheres -------------------- */

function buildHairCapGeometry() {
  const geos = [];

  // Smooth dark skull cap underneath curls (keeps tall open forehead clear up to y = 0.60!)
  const dome = new THREE.SphereGeometry(1, 34, 24);
  const pos = dome.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    let x = ux * 0.468;
    let y = 0.35 + uy * 0.485;
    let z = -0.06 + uz * 0.525;

    const ax = Math.abs(x);
    const inForehead =
      smoothstep(-0.02, 0.22, z) *
      (1 - smoothstep(0.55, 0.64, y)) *
      (1 - smoothstep(0.34, 0.42, ax));
    z -= inForehead * 0.30;
    y += inForehead * 0.12;

    const lowBack = smoothstep(0.02, -0.24, y);
    x *= 1 - lowBack * 0.32;
    z -= lowBack * 0.04;
    if (y < -0.06) y = -0.06 + (y + 0.06) * 0.16;

    const earDist = Math.hypot((ax - 0.455) / 0.105, (y - 0.105) / 0.155, (z + 0.055) / 0.115);
    if (earDist < 1) {
      x -= Math.sign(x) * (1 - earDist) * 0.065;
    }

    pos.setXYZ(i, x, y, z);
  }
  dome.computeVertexNormals();
  geos.push(dome);

  // Neat close-cropped Mii temple & sideburn hair tabs hugging right in front of each ear
  for (const side of [1, -1]) {
    const sb = solidifyParametricSheet(
      (u, v) => {
        const y = 0.068 + u * 0.395;
        const frontZ = mix(0.055, 0.215, Math.pow(u, 1.35));
        const backZ = mix(-0.015, -0.048, u);
        const z = mix(backZ, frontZ, v);

        let lo = 0.20;
        let hi = 0.52;
        for (let k = 0; k < 20; k++) {
          const mid = 0.5 * (lo + hi);
          if (miiFaceBaseSDF(mid, y, z) < 0) lo = mid;
          else hi = mid;
        }
        const surfX = 0.5 * (lo + hi);
        return [side * (surfX + 0.006), y, z];
      },
      16,
      7,
      0.018,
      side > 0,
    );
    geos.push(sb);
  }

  return mergeBufferGeometries(geos);
}

function buildHairCurlsGeometry() {
  const baseSphere = new THREE.SphereGeometry(1, 14, 10);
  const geos = [];

  // Tall clean open forehead hairline (Tier 1 at y ~ 0.625) + lush full 360° crown & tapered nape behind ears!
  const rightAndCenterCurls = [
    // Tier 1: Clean high front hairline arch (matches tall forehead in `mii_concept_v2`!)
    [0.0, 0.625, 0.372, 0.092, 0.086, 0.090],
    [0.122, 0.622, 0.358, 0.092, 0.086, 0.090],
    [0.240, 0.604, 0.318, 0.092, 0.088, 0.090],
    [0.345, 0.562, 0.250, 0.090, 0.088, 0.088],
    [0.418, 0.490, 0.172, 0.084, 0.086, 0.085],
    [0.452, 0.398, 0.105, 0.076, 0.082, 0.080],
    [0.460, 0.302, 0.055, 0.068, 0.074, 0.072],

    // Tier 2: Second front-crown curl band
    [0.062, 0.715, 0.305, 0.105, 0.096, 0.102],
    [0.188, 0.704, 0.280, 0.104, 0.096, 0.102],
    [0.306, 0.668, 0.220, 0.102, 0.096, 0.100],
    [0.402, 0.595, 0.138, 0.096, 0.095, 0.096],
    [0.462, 0.492, 0.055, 0.088, 0.090, 0.088],
    [0.482, 0.382, -0.012, 0.080, 0.084, 0.082],
    [0.480, 0.280, -0.048, 0.072, 0.076, 0.075],

    // Tier 3: Upper-mid crown band
    [0.0, 0.802, 0.198, 0.115, 0.104, 0.112],
    [0.142, 0.790, 0.178, 0.114, 0.104, 0.110],
    [0.275, 0.752, 0.125, 0.110, 0.102, 0.108],
    [0.388, 0.678, 0.048, 0.104, 0.100, 0.104],
    [0.465, 0.570, -0.040, 0.096, 0.096, 0.096],
    [0.498, 0.448, -0.115, 0.088, 0.092, 0.090],
    [0.494, 0.322, -0.160, 0.082, 0.086, 0.084],

    // Tier 4: Top crown apex dome (reaches y ~ +0.975)
    [0.072, 0.858, 0.062, 0.120, 0.108, 0.116],
    [0.215, 0.834, 0.035, 0.116, 0.106, 0.114],
    [0.345, 0.770, -0.028, 0.110, 0.104, 0.110],
    [0.442, 0.665, -0.108, 0.102, 0.102, 0.104],
    [0.498, 0.535, -0.192, 0.095, 0.096, 0.095],

    // Tier 5: Crown peak & upper-back dome
    [0.0, 0.870, -0.088, 0.124, 0.110, 0.120],
    [0.155, 0.852, -0.106, 0.120, 0.108, 0.116],
    [0.295, 0.798, -0.158, 0.115, 0.106, 0.112],
    [0.412, 0.702, -0.222, 0.106, 0.104, 0.106],
    [0.485, 0.572, -0.282, 0.098, 0.100, 0.098],
    [0.500, 0.422, -0.268, 0.090, 0.095, 0.092],
    [0.480, 0.282, -0.248, 0.084, 0.088, 0.085],

    // Behind-ear tapered fade curls (fills bare patch behind ear cleanly!)
    [0.452, 0.188, -0.205, 0.076, 0.082, 0.080],
    [0.428, 0.102, -0.258, 0.074, 0.078, 0.078],
    [0.378, 0.052, -0.335, 0.074, 0.076, 0.076],

    // Tier 6: Mid-back occipital curls
    [0.078, 0.828, -0.262, 0.124, 0.112, 0.118],
    [0.228, 0.786, -0.288, 0.118, 0.110, 0.115],
    [0.362, 0.698, -0.332, 0.110, 0.108, 0.108],
    [0.452, 0.565, -0.378, 0.102, 0.104, 0.102],
    [0.476, 0.415, -0.382, 0.094, 0.098, 0.095],

    // Tier 7: Lower-back occipital & nape curls
    [0.0, 0.728, -0.418, 0.124, 0.116, 0.115],
    [0.162, 0.695, -0.428, 0.118, 0.114, 0.112],
    [0.308, 0.615, -0.448, 0.110, 0.110, 0.108],
    [0.418, 0.485, -0.455, 0.100, 0.104, 0.100],
    [0.446, 0.320, -0.385, 0.088, 0.092, 0.088],

    [0.082, 0.578, -0.515, 0.120, 0.116, 0.110],
    [0.238, 0.528, -0.512, 0.114, 0.112, 0.106],
    [0.365, 0.415, -0.485, 0.100, 0.104, 0.098],

    [0.0, 0.408, -0.555, 0.116, 0.114, 0.105],
    [0.158, 0.378, -0.545, 0.110, 0.110, 0.102],
    [0.295, 0.298, -0.505, 0.096, 0.100, 0.095],
    [0.398, 0.205, -0.405, 0.084, 0.088, 0.085],

    [0.078, 0.238, -0.545, 0.104, 0.102, 0.095],
    [0.218, 0.205, -0.512, 0.095, 0.095, 0.090],
    [0.318, 0.125, -0.435, 0.084, 0.084, 0.082],
    [0.0, 0.095, -0.508, 0.095, 0.090, 0.086],
    [0.138, 0.085, -0.488, 0.086, 0.085, 0.084],
    [0.252, 0.055, -0.425, 0.080, 0.078, 0.078],
  ];

  const addCurl = (cx, cy, cz, rx, ry, rz) => {
    const g = baseSphere.clone();
    g.scale(rx, ry, rz);
    g.translate(cx, cy, cz);
    const n = g.getAttribute('normal');
    for (let i = 0; i < n.count; i++) {
      const nx = n.getX(i) / rx;
      const ny = n.getY(i) / ry;
      const nz = n.getZ(i) / rz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      n.setXYZ(i, nx / nl, ny / nl, nz / nl);
    }
    geos.push(g);
  };

  for (let i = 0; i < rightAndCenterCurls.length; i++) {
    const [cx, cy, cz, rx, ry, rz] = rightAndCenterCurls[i];
    addCurl(cx, cy, cz, rx, ry, rz);
    if (cx > 0.02) {
      const jy = ((i % 3) - 1) * 0.005;
      const jz = ((i % 4) - 1.5) * 0.004;
      addCurl(-cx, cy + jy, cz + jz, rx, ry, rz);
    }
  }

  return mergeBufferGeometries(geos);
}

/* -------------------- 4. Curved Surface-Projected Switch-Mii Facial Decals -------------------- */

function buildCurvedFacePatch(evalXY, uSteps, vSteps, zOffset) {
  const positions = [];
  const normals = [];
  const indices = [];

  for (let iv = 0; iv <= vSteps; iv++) {
    const v = iv / vSteps;
    for (let iu = 0; iu <= uSteps; iu++) {
      const u = iu / uSteps;
      const [x, y] = evalXY(u, v);
      const sz = faceSurfaceZ(x, y);
      const [nx, ny, nz] = sdfNormal(miiHeadSDF, x, y, sz);
      positions.push(x + nx * zOffset, y + ny * zOffset, sz + nz * zOffset);
      normals.push(nx, ny, nz);
    }
  }

  const row = uSteps + 1;
  for (let iv = 0; iv < vSteps; iv++) {
    for (let iu = 0; iu < uSteps; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = a + row + 1;
      const d = a + row;

      const ax = positions[a * 3], ay = positions[a * 3 + 1];
      const bx = positions[b * 3], by = positions[b * 3 + 1];
      const cx = positions[c * 3], cy = positions[c * 3 + 1];
      const crossZ = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (crossZ >= 0) {
        indices.push(a, b, c, a, c, d);
      } else {
        indices.push(a, c, b, a, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function eyeApertureBounds(ax) {
  const xMin = 0.105;
  const xMax = 0.312;
  const t = clamp((ax - xMin) / (xMax - xMin), 0, 1);
  const s = Math.sin(t * Math.PI);
  const archSkew = Math.sin(Math.pow(t, 0.86) * Math.PI);
  const yBase = 0.156 + (t - 0.45) * 0.006;
  const upperY = yBase + 0.080 * Math.pow(archSkew, 0.78);
  const lowerY = yBase - 0.052 * Math.pow(s, 0.82);
  return [lowerY, upperY];
}

function buildEyebrowsGeometry() {
  // Bold, confident Switch-Mii eyebrows sitting cleanly above the top glasses rims!
  const rightBrow = buildCurvedFacePatch(
    (u, v) => {
      const x = 0.075 + u * 0.298;
      // Gentle upward slant to outer-mid peak (u ~ 0.62), then crisp soft outer tail drop
      const arch = Math.sin(Math.pow(u, 0.92) * Math.PI) * 0.024 - Math.pow(Math.max(0, u - 0.55), 2) * 0.045;
      const centerY = 0.348 + arch;
      const innerShape = 0.68 + 0.32 * smoothstep(0.0, 0.09, u);
      const outerTaper = 1.0 - 0.68 * smoothstep(0.65, 1.0, u);
      const halfH = 0.027 * innerShape * outerTaper;
      return [x, centerY + (v * 2 - 1) * halfH];
    },
    28,
    6,
    0.013,
  );
  return mergeBufferGeometries([rightBrow, mirrorGeometryX(rightBrow)]);
}

function buildEyesScleraGeometry() {
  const rightSclera = buildCurvedFacePatch(
    (u, v) => {
      const x = 0.105 + u * (0.312 - 0.105);
      const [lo, hi] = eyeApertureBounds(x);
      return [x, lo + v * (hi - lo)];
    },
    28,
    12,
    0.0095,
  );
  return mergeBufferGeometries([rightSclera, mirrorGeometryX(rightSclera)]);
}

function buildClippedEyeDisc(cx, cy, rx, ry, zOffset, isLeft = false) {
  const sign = isLeft ? -1 : 1;
  return buildCurvedFacePatch(
    (u, v) => {
      const ang = u * Math.PI * 2;
      const r = 0.001 + v * 0.999;
      let ax = cx + Math.cos(ang) * rx * r;
      let y = cy + Math.sin(ang) * ry * r;
      ax = clamp(ax, 0.107, 0.310);
      const [lo, hi] = eyeApertureBounds(ax);
      y = clamp(y, lo + 0.0015, hi - 0.0015);
      return [sign * ax, y];
    },
    36,
    8,
    zOffset,
  );
}

function buildEyesIrisGeometry() {
  const r = buildClippedEyeDisc(0.204, 0.168, 0.065, 0.069, 0.0125, false);
  const l = buildClippedEyeDisc(0.204, 0.168, 0.065, 0.069, 0.0125, true);
  return mergeBufferGeometries([r, l]);
}

function buildEyesPupilGeometry() {
  const r = buildClippedEyeDisc(0.204, 0.168, 0.038, 0.041, 0.0155, false);
  const l = buildClippedEyeDisc(0.204, 0.168, 0.038, 0.041, 0.0155, true);
  return mergeBufferGeometries([r, l]);
}

function buildEyesCatchlightGeometry() {
  const makeCatch = (centerX, centerY) =>
    buildCurvedFacePatch(
      (u, v) => {
        const ang = u * Math.PI * 2;
        const r = 0.0005 + v * 0.015;
        return [centerX + Math.cos(ang) * r, centerY + Math.sin(ang) * r];
      },
      20,
      3,
      0.0185,
    );
  return mergeBufferGeometries([makeCatch(0.182, 0.191), makeCatch(-0.226, 0.191)]);
}

function buildEyesLashGeometry() {
  const rightUpper = buildCurvedFacePatch(
    (u, v) => {
      const x = 0.100 + u * (0.318 - 0.100);
      const ax = clamp(x, 0.105, 0.312);
      const [, hi] = eyeApertureBounds(ax);
      const thick = 0.0118 * (0.45 + 0.70 * Math.sin(u * Math.PI));
      return [x, hi - 0.003 + v * thick];
    },
    28,
    3,
    0.0170,
  );
  const rightLower = buildCurvedFacePatch(
    (u, v) => {
      const x = 0.112 + u * (0.305 - 0.112);
      const [lo] = eyeApertureBounds(x);
      return [x, lo - 0.003 + v * 0.0042];
    },
    22,
    2,
    0.0140,
  );
  const rightAll = mergeBufferGeometries([rightUpper, rightLower]);
  return mergeBufferGeometries([rightAll, mirrorGeometryX(rightAll)]);
}

function buildMouthSmileGeometry() {
  return buildCurvedFacePatch(
    (u, v) => {
      const s = u * 2 - 1;
      const x = s * 0.148;
      const lift = s * s * 0.022;
      const cy = -0.138 + lift;
      const taper = 1.0 - Math.pow(Math.abs(s), 2.4) * 0.58;
      const halfH = 0.0078 * taper;
      return [x, cy + (v * 2 - 1) * halfH];
    },
    32,
    4,
    0.011,
  );
}

/* -------------------- 5. Thin Round Gunmetal Wire-Rimmed Glasses -------------------- */

function buildGlassesFramesGeometry() {
  const geos = [];
  const rimCx = 0.210;
  const rimCy = 0.170;
  const rimRx = 0.158;
  const rimRy = 0.152;
  const rimTube = 0.0078;

  const rimZAt = (px, py) => {
    const wrap = Math.pow(Math.abs(px) / 0.37, 1.85) * 0.068;
    return 0.548 - wrap + (py - rimCy) * 0.022;
  };

  for (const side of [1, -1]) {
    const rimPts = [];
    const segs = 64;
    for (let i = 0; i < segs; i++) {
      const ang = (i / segs) * Math.PI * 2;
      const px = side * (rimCx + Math.cos(ang) * rimRx);
      const py = rimCy + Math.sin(ang) * rimRy;
      rimPts.push(new THREE.Vector3(px, py, rimZAt(px, py)));
    }
    geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 68, rimTube, 10, true));

    // Endpiece + slender temple arm resting cleanly over upper ear root (zero intersection with ear helix!)
    const outerX = side * (rimCx + rimRx);
    const lugY = rimCy + 0.012;
    const lugZ = rimZAt(outerX, lugY);
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(outerX, lugY, lugZ),
      new THREE.Vector3(side * 0.405, lugY, lugZ - 0.010),
      new THREE.Vector3(side * 0.452, 0.172, -0.028),
      new THREE.Vector3(side * 0.448, 0.158, -0.105),
      new THREE.Vector3(side * 0.435, 0.105, -0.145),
    ]);
    geos.push(new THREE.TubeGeometry(armCurve, 26, 0.0068, 8, false));

    const hinge = new THREE.BoxGeometry(0.024, 0.016, 0.016);
    hinge.translate(side * 0.378, lugY, lugZ - 0.003);
    geos.push(hinge);

    const innerX = side * (rimCx - rimRx + 0.004);
    const padStem = new THREE.CatmullRomCurve3([
      new THREE.Vector3(innerX, rimCy - 0.012, rimZAt(innerX, rimCy)),
      new THREE.Vector3(side * 0.038, rimCy - 0.022, 0.502),
    ]);
    geos.push(new THREE.TubeGeometry(padStem, 8, 0.0032, 6, false));

    const pad = new THREE.SphereGeometry(1, 10, 8);
    pad.scale(0.0055, 0.015, 0.009);
    pad.rotateZ(side * 0.22);
    pad.translate(side * 0.036, rimCy - 0.025, 0.496);
    geos.push(pad);
  }

  const bridgePts = [];
  const innerSpan = rimCx - rimRx;
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const x = -innerSpan + t * (2 * innerSpan);
    const arch = Math.sin(t * Math.PI);
    const y = rimCy + 0.016 + arch * 0.015;
    const z = rimZAt(x, y) + arch * 0.010;
    bridgePts.push(new THREE.Vector3(x, y, z));
  }
  geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bridgePts), 18, 0.0068, 8, false));

  return mergeBufferGeometries(geos);
}

function buildGlassesLensesGeometry() {
  const geos = [];
  const rimCx = 0.210;
  const rimCy = 0.170;
  const rimRx = 0.154;
  const rimRy = 0.148;

  for (const side of [1, -1]) {
    const positions = [side * rimCx, rimCy, 0.550];
    const normals = [0, 0, 1];
    const indices = [];
    const segs = 48;
    for (let i = 0; i <= segs; i++) {
      const ang = (i / segs) * Math.PI * 2;
      const px = side * (rimCx + Math.cos(ang) * rimRx);
      const py = rimCy + Math.sin(ang) * rimRy;
      const wrap = Math.pow(Math.abs(px) / 0.37, 1.85) * 0.068;
      positions.push(px, py, 0.548 - wrap + (py - rimCy) * 0.022);
      normals.push(side * 0.06, 0.03, 0.99);
    }
    for (let i = 1; i <= segs; i++) {
      if (side > 0) indices.push(0, i, i + 1);
      else indices.push(0, i + 1, i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    g.setIndex(indices);
    geos.push(g);
  }
  return mergeBufferGeometries(geos);
}

/* -------------------- 6. Seamless Mid-Chest Bust (Black Shirt + Charcoal Blazer) -------------------- */

function bustBottomY(x, z = 0) {
  const nx = clamp(Math.abs(x) / 0.76, 0, 1);
  return -0.98 + 0.19 * Math.pow(nx, 1.85) + Math.max(0, -z) * 0.05;
}

function solidifyParametricSheet(evalFn, uSteps, vSteps, thickness, flipWinding = false) {
  const row = uSteps + 1;
  const countPerSide = (uSteps + 1) * (vSteps + 1);
  const basePts = [];
  const baseNorms = [];

  for (let iv = 0; iv <= vSteps; iv++) {
    const v = iv / vSteps;
    for (let iu = 0; iu <= uSteps; iu++) {
      const u = iu / uSteps;
      const p = evalFn(u, v);
      const du = iu < uSteps ? 0.008 : -0.008;
      const dv = iv < vSteps ? 0.008 : -0.008;
      const pu = evalFn(clamp(u + du, 0, 1), v);
      const pv = evalFn(u, clamp(v + dv, 0, 1));
      const sU = Math.sign(du);
      const sV = Math.sign(dv);
      const tx = (pu[0] - p[0]) * sU, ty = (pu[1] - p[1]) * sU, tz = (pu[2] - p[2]) * sU;
      const bx = (pv[0] - p[0]) * sV, by = (pv[1] - p[1]) * sV, bz = (pv[2] - p[2]) * sV;
      let nx = ty * bz - tz * by;
      let ny = tz * bx - tx * bz;
      let nz = tx * by - ty * bx;
      if (flipWinding) {
        nx = -nx; ny = -ny; nz = -nz;
      }
      const nl = Math.hypot(nx, ny, nz) || 1;
      basePts.push(p);
      baseNorms.push([nx / nl, ny / nl, nz / nl]);
    }
  }

  const positions = [];
  const normals = [];
  const indices = [];

  for (const s of [0.5, -0.5]) {
    for (let i = 0; i < countPerSide; i++) {
      const [px, py, pz] = basePts[i];
      const [nx, ny, nz] = baseNorms[i];
      positions.push(px + nx * thickness * s, py + ny * thickness * s, pz + nz * thickness * s);
      const sign = s > 0 ? 1 : -1;
      normals.push(nx * sign, ny * sign, nz * sign);
    }
  }

  for (let iv = 0; iv < vSteps; iv++) {
    for (let iu = 0; iu < uSteps; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = a + row + 1;
      const d = a + row;
      indices.push(a, b, c, a, c, d);
      const ao = countPerSide + a;
      const bo = countPerSide + b;
      const co = countPerSide + c;
      const do_ = countPerSide + d;
      indices.push(ao, co, bo, ao, do_, co);
    }
  }

  const stitchEdge = (idxList) => {
    for (let k = 0; k < idxList.length - 1; k++) {
      const i0 = idxList[k];
      const i1 = idxList[k + 1];
      const j0 = countPerSide + i0;
      const j1 = countPerSide + i1;
      indices.push(i0, j0, j1, i0, j1, i1);
    }
  };
  stitchEdge(Array.from({ length: row }, (_, iu) => iu));
  stitchEdge(Array.from({ length: vSteps + 1 }, (_, iv) => iv * row + uSteps));
  stitchEdge(Array.from({ length: row }, (_, iu) => vSteps * row + (uSteps - iu)));
  stitchEdge(Array.from({ length: vSteps + 1 }, (_, iv) => (vSteps - iv) * row));

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildShirtBlackGeometry() {
  const geos = [];

  // 1. Matte-black inner shirt front panels tucked cleanly inside the curved bust contour!
  for (const side of [1, -1]) {
    const panel = solidifyParametricSheet(
      (u, v) => {
        const throatHint = v;
        const innerX = smoothstep(0.38, 1.0, throatHint) * 0.172;
        const outerX = 0.22 + v * 0.04;
        const x = side * mix(innerX, outerX, u);

        // Follow curved bust bottom + margin so shirt NEVER pokes out below curved blazer bottom!
        const yBot = bustBottomY(x, 0.20) + 0.032;
        const yTop = -0.525;
        const y = mix(yBot, yTop, v);

        const throatT = smoothstep(-0.685, -0.525, y);
        const trueInnerX = throatT * 0.156;
        const clampedOuter = 0.235;
        const trueX = side * mix(trueInnerX, clampedOuter, u);

        const ax = Math.abs(trueX);
        const chestZ = 0.236 * Math.sqrt(Math.max(0.1, 1 - Math.pow(ax / 0.58, 2))) - 0.012 - v * 0.048 - u * 0.025;
        const neckPull = throatT * (1 - u) * 0.032;
        return [trueX, y, chestZ - neckPull];
      },
      16,
      20,
      0.028,
      side > 0,
    );
    geos.push(panel);
  }

  // 2. Snug, crisp 3D folded black shirt collar wings hugging neck (zero clash with outer blazer collar!)
  for (const side of [1, -1]) {
    const collar = solidifyParametricSheet(
      (u, v) => {
        const ang = (0.18 + u * 0.82) * Math.PI;
        const neckR = 0.188;

        const topX = side * Math.sin(ang) * neckR;
        const topZ = Math.cos(ang) * neckR - 0.032;
        const topY = -0.452 - u * 0.024;

        // Crisp pointed shirt collar tip at u ~ 0.06 framing open V-neck
        const tipDrop = Math.exp(-Math.pow((u - 0.05) / 0.18, 2)) * 0.108;
        const outerR = neckR + 0.024 + (1 - u) * 0.012;
        const botX = side * Math.sin(ang) * outerR * (0.86 + 0.14 * u);
        const botZ = Math.cos(ang) * outerR - 0.025 + (1 - u) * 0.026;
        const botY = -0.520 - tipDrop + u * 0.012;

        return [mix(botX, topX, v), mix(botY, topY, v), mix(botZ, topZ, v)];
      },
      26,
      8,
      0.014,
      side < 0,
    );
    geos.push(collar);
  }

  // 3. Center vertical shirt placket strip below V-throat
  const placket = solidifyParametricSheet(
    (u, v) => {
      const x = -0.019 + u * 0.040;
      const y = mix(-0.945, -0.685, v);
      const z = 0.228 - v * 0.028;
      return [x, y, z];
    },
    4,
    12,
    0.012,
    false,
  );
  geos.push(placket);

  return mergeBufferGeometries(geos);
}

function buildShirtButtonsGeometry() {
  const geos = [];
  for (const [by, bz] of [
    [-0.768, 0.226],
    [-0.888, 0.236],
  ]) {
    const btn = new THREE.CylinderGeometry(0.013, 0.013, 0.008, 18);
    btn.rotateX(Math.PI * 0.5 + 0.08);
    btn.translate(0.001, by, bz);
    geos.push(btn);
  }
  return mergeBufferGeometries(geos);
}

function buildBlazerCharcoalGeometry() {
  const geos = [];

  // ONE unified, 100% seamless watertight charcoal blazer torso & shoulder bust (zero back spine gap!)
  const unifiedBlazerSDF = (px, py, pz) => {
    const ax = Math.abs(px);

    // Broad sculpted Mii chest & back bust
    let d = sdEllipsoid(px, py, pz, 0, -0.77, -0.03, 0.68, 0.35, 0.285);

    // Left & right tailored shoulder slopes from collar out to rounded shoulder caps
    const shoulder = sdCapsule(ax, py, pz, 0.22, -0.515, -0.03, 0.59, -0.71, -0.02, 0.132, 0.142);
    d = smin(d, shoulder, 0.11);

    // Upper back jacket collar support behind neck
    const backCollar = sdEllipsoid(px, py, pz, 0, -0.555, -0.115, 0.255, 0.135, 0.155);
    d = smin(d, backCollar, 0.09);

    // Recess front V chest channel cleanly on +Z so matte-black shirt & throat skin sit in front!
    const tUp = clamp((py - -0.99) / 0.52, 0, 1);
    const vEdgeX = 0.056 + tUp * 0.165;
    const frontVRecess = sdEllipsoid(px, py, pz, 0, -0.72, 0.25, vEdgeX, 0.30, 0.075);
    d = smax(d, -frontVRecess, 0.022);

    // Recess upper neck socket slightly so skin neck emerges cleanly
    const neckSocket = sdCapsule(px, py, pz, 0, -0.35, -0.02, 0, -0.62, 0.02, 0.202, 0.195);
    d = smax(d, -neckSocket, 0.022);

    // Smooth sculptural curved floating bust bottom cut
    const botCut = bustBottomY(px, pz) - py;
    d = smax(d, botCut, 0.036);

    return d;
  };

  geos.push(buildStarSdfGeometry(unifiedBlazerSDF, [0, -0.75, -0.06], 5, 0.15));

  // Classic left-chest tailored breast pocket welt (matches mii_concept_v2!)
  const welt = new THREE.BoxGeometry(0.136, 0.024, 0.022);
  welt.rotateZ(0.13);
  welt.rotateY(-0.25);
  welt.translate(0.375, -0.822, 0.206);
  geos.push(welt);

  return mergeBufferGeometries(geos);
}

function buildBlazerLapelsGeometry() {
  const geos = [];

  // Clean tailored notched lapels + seamless single back-collar band!
  // 1. Unified smooth upper blazer collar band wrapping behind the shirt collar from left notch to right notch
  const upperBand = solidifyParametricSheet(
    (u, v) => {
      // u: 0 (right gorge at ang = +0.21*PI) -> 0.5 (back spine ang = PI) -> 1 (left gorge at ang = 1.79*PI)
      const ang = (0.21 + u * 1.58) * Math.PI;
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang);
      const frontness = Math.max(0, cosA);

      const innerR = 0.208;
      const outerR = 0.258 + frontness * 0.032;
      const r = mix(outerR, innerR, v);

      const x = sinA * r * (1.0 + frontness * 0.06);
      const z = cosA * r - 0.032 + frontness * 0.044;
      const yInner = -0.468 - frontness * 0.088;
      const yOuter = -0.542 - frontness * 0.082;
      return [x, mix(yOuter, yInner, v), z];
    },
    38,
    6,
    0.018,
    false,
  );
  geos.push(upperBand);

  // 2. Left & right crisp lower notched lapel blades framing the open black shirt V!
  for (const side of [1, -1]) {
    const lowerLapel = solidifyParametricSheet(
      (u, v) => {
        const y = mix(-0.955, -0.602, u);
        const innerX = side * (0.058 + u * 0.160);
        // Classic tailored lapel width tapering from bottom V point up to sharp outward notch peak!
        const width = 0.028 + Math.pow(u, 0.72) * 0.104;
        const outerX = innerX + side * width;
        const x = mix(innerX, outerX, v);

        const ax = Math.abs(x);
        const chestZ = 0.246 * Math.sqrt(Math.max(0.08, 1 - Math.pow(ax / 0.64, 2))) - 0.012 - u * 0.020;
        const z = chestZ + 0.016 - v * 0.005;
        return [x, y, z];
      },
      22,
      6,
      0.018,
      side > 0,
    );
    geos.push(lowerLapel);
  }

  return mergeBufferGeometries(geos);
}

/* -------------------- Binary glTF 2.0 (.glb) Writer -------------------- */

function hexToLinearRgb(hex) {
  const c = new THREE.Color(hex);
  return [Number(c.r.toFixed(5)), Number(c.g.toFixed(5)), Number(c.b.toFixed(5))];
}

function exportPartsToGlb(parts, outFile) {
  const bufferViews = [];
  const accessors = [];
  const materials = [];
  const meshes = [];
  const nodes = [];
  const binChunks = [];
  let byteOffset = 0;

  const pushChunk = (typedArray, target) => {
    const raw = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const padLen = (4 - (raw.length % 4)) % 4;
    const padded = padLen > 0 ? Buffer.concat([raw, Buffer.alloc(padLen)]) : raw;
    const viewIdx = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: raw.length,
      target,
    });
    binChunks.push(padded);
    byteOffset += padded.length;
    return viewIdx;
  };

  for (const part of parts) {
    const matIdx = materials.length;
    const [r, g, b] = hexToLinearRgb(part.color);
    const matDef = {
      name: part.name,
      pbrMetallicRoughness: {
        baseColorFactor: [r, g, b, part.opacity ?? 1.0],
        metallicFactor: part.metalness ?? 0.03,
        roughnessFactor: part.roughness ?? 0.58,
      },
      doubleSided: Boolean(part.doubleSided),
    };
    if ((part.opacity ?? 1.0) < 0.999) {
      matDef.alphaMode = 'BLEND';
    }
    materials.push(matDef);

    const geo = part.geometry;
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const posAttr = geo.getAttribute('position');
    const normAttr = geo.getAttribute('normal');

    const posArr = new Float32Array(posAttr.count * 3);
    const normArr = new Float32Array(normAttr.count * 3);
    const minPos = [Infinity, Infinity, Infinity];
    const maxPos = [-Infinity, -Infinity, -Infinity];

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      posArr[i * 3] = x;
      posArr[i * 3 + 1] = y;
      posArr[i * 3 + 2] = z;
      if (x < minPos[0]) minPos[0] = x;
      if (y < minPos[1]) minPos[1] = y;
      if (z < minPos[2]) minPos[2] = z;
      if (x > maxPos[0]) maxPos[0] = x;
      if (y > maxPos[1]) maxPos[1] = y;
      if (z > maxPos[2]) maxPos[2] = z;

      const nx = normAttr.getX(i);
      const ny = normAttr.getY(i);
      const nz = normAttr.getZ(i);
      const nl = Math.hypot(nx, ny, nz) || 1;
      normArr[i * 3] = nx / nl;
      normArr[i * 3 + 1] = ny / nl;
      normArr[i * 3 + 2] = nz / nl;
    }

    const posView = pushChunk(posArr, 34962);
    const posAcc = accessors.length;
    accessors.push({
      bufferView: posView,
      componentType: 5126,
      count: posAttr.count,
      type: 'VEC3',
      min: minPos,
      max: maxPos,
    });

    const normView = pushChunk(normArr, 34962);
    const normAcc = accessors.length;
    accessors.push({
      bufferView: normView,
      componentType: 5126,
      count: normAttr.count,
      type: 'VEC3',
    });

    let idxAcc;
    if (geo.index) {
      const count = geo.index.count;
      const useU32 = posAttr.count > 65535;
      const idxArr = useU32 ? new Uint32Array(count) : new Uint16Array(count);
      for (let i = 0; i < count; i++) idxArr[i] = geo.index.getX(i);
      const idxView = pushChunk(idxArr, 34963);
      idxAcc = accessors.length;
      accessors.push({
        bufferView: idxView,
        componentType: useU32 ? 5125 : 5123,
        count,
        type: 'SCALAR',
      });
    }

    const meshIdx = meshes.length;
    const prim = {
      attributes: { POSITION: posAcc, NORMAL: normAcc },
      material: matIdx,
      mode: 4,
    };
    if (idxAcc !== undefined) prim.indices = idxAcc;

    meshes.push({ name: part.name, primitives: [prim] });
    nodes.push({ name: part.name, mesh: meshIdx });
  }

  const rootNodeIdx = nodes.length;
  nodes.push({
    name: 'Emanuele_Mii_Bust',
    children: Array.from({ length: parts.length }, (_, i) => i),
  });

  const gltfJson = {
    asset: {
      version: '2.0',
      generator: 'sito-resumee procedural Mii generator',
    },
    scene: 0,
    scenes: [{ name: 'MiiBustScene', nodes: [rootNodeIdx] }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: byteOffset }],
  };

  const jsonBufRaw = Buffer.from(JSON.stringify(gltfJson), 'utf8');
  const jsonPad = (4 - (jsonBufRaw.length % 4)) % 4;
  const jsonBuf =
    jsonPad > 0 ? Buffer.concat([jsonBufRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonBufRaw;
  const binBuf = Buffer.concat(binChunks);

  const totalLength = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuf.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binBuf]));
  return { totalLength, partCount: parts.length };
}

/* -------------------- Assemble & Export Mii Bust -------------------- */

function main() {
  const parts = [
    {
      name: 'head_skin',
      geometry: buildStarSdfGeometry(miiHeadSDF, [0, 0.22, -0.04], 5, 0.28),
      color: '#f0c09d',
      roughness: 0.56,
      metalness: 0.01,
    },
    {
      name: 'ears_skin',
      geometry: buildEarsGeometry(),
      color: '#eab591',
      roughness: 0.58,
      metalness: 0.01,
    },
    {
      name: 'neck_skin',
      geometry: buildNeckGeometry(),
      color: '#e7b28e',
      roughness: 0.58,
      metalness: 0.01,
    },
    {
      name: 'hair_cap',
      geometry: buildHairCapGeometry(),
      color: '#202022',
      roughness: 0.50,
      metalness: 0.03,
    },
    {
      name: 'hair_curls',
      geometry: buildHairCurlsGeometry(),
      color: '#252528',
      roughness: 0.44,
      metalness: 0.04,
    },
    {
      name: 'brows_dark',
      geometry: buildEyebrowsGeometry(),
      color: '#1b181b',
      roughness: 0.50,
      metalness: 0.02,
      doubleSided: true,
    },
    {
      name: 'eyes_sclera',
      geometry: buildEyesScleraGeometry(),
      color: '#f8f7f5',
      roughness: 0.28,
      metalness: 0.0,
      doubleSided: true,
    },
    {
      name: 'eyes_iris',
      geometry: buildEyesIrisGeometry(),
      color: '#4a2514',
      roughness: 0.48,
      metalness: 0.01,
      doubleSided: true,
    },
    {
      name: 'eyes_pupil',
      geometry: buildEyesPupilGeometry(),
      color: '#0e0d11',
      roughness: 0.20,
      metalness: 0.02,
      doubleSided: true,
    },
    {
      name: 'eyes_catchlight',
      geometry: buildEyesCatchlightGeometry(),
      color: '#ffffff',
      roughness: 0.08,
      metalness: 0.0,
      doubleSided: true,
    },
    {
      name: 'eyes_lash',
      geometry: buildEyesLashGeometry(),
      color: '#171417',
      roughness: 0.42,
      metalness: 0.02,
      doubleSided: true,
    },
    {
      name: 'mouth_smile',
      geometry: buildMouthSmileGeometry(),
      color: '#5a2d24',
      roughness: 0.44,
      metalness: 0.02,
      doubleSided: true,
    },
    {
      name: 'glasses_frames',
      geometry: buildGlassesFramesGeometry(),
      color: '#6e6660',
      roughness: 0.28,
      metalness: 0.78,
    },
    {
      name: 'glasses_lenses',
      geometry: buildGlassesLensesGeometry(),
      color: '#eef6f8',
      roughness: 0.08,
      metalness: 0.10,
      opacity: 0.11,
      doubleSided: true,
    },
    {
      name: 'shirt_black',
      geometry: buildShirtBlackGeometry(),
      color: '#222327',
      roughness: 0.68,
      metalness: 0.02,
      doubleSided: true,
    },
    {
      name: 'shirt_buttons',
      geometry: buildShirtButtonsGeometry(),
      color: '#2f3238',
      roughness: 0.36,
      metalness: 0.14,
    },
    {
      name: 'blazer_charcoal',
      geometry: buildBlazerCharcoalGeometry(),
      color: '#42454c',
      roughness: 0.62,
      metalness: 0.04,
    },
    {
      name: 'blazer_lapels',
      geometry: buildBlazerLapelsGeometry(),
      color: '#4b4f57',
      roughness: 0.58,
      metalness: 0.05,
      doubleSided: true,
    },
  ];

  let totalVerts = 0;
  let totalTris = 0;
  for (const p of parts) {
    const v = p.geometry.getAttribute('position').count;
    const t = p.geometry.index ? p.geometry.index.count / 3 : v / 3;
    totalVerts += v;
    totalTris += t;
  }

  const info = exportPartsToGlb(parts, OUT_PATH);
  console.log(
    `Generated ${OUT_PATH} (${(info.totalLength / 1024).toFixed(1)} KB, ${info.partCount} parts, ${totalVerts} verts, ${Math.round(totalTris)} tris)`,
  );
}

main();
