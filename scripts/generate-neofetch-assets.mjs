/**
 * Generates starter 3D `.glb` models and 2.5D `.svg` emblems in `public/assets/neofetch/`
 * for every neofetch row (including `Stack` left row field) and `Stack` sub-voice token.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../public/assets/neofetch');
fs.mkdirSync(OUT_DIR, { recursive: true });

function hexToLinearRgb(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b, 1.0];
}

function transformed(geo, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ'));
  m.compose(
    new THREE.Vector3(pos[0], pos[1], pos[2]),
    q,
    new THREE.Vector3(scale[0], scale[1], scale[2]),
  );
  g.applyMatrix4(m);
  g.computeVertexNormals();
  // Keep only position and normal so mergeGeometries never mismatches attributes
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal') {
      g.deleteAttribute(name);
    }
  }
  return g;
}

/** Minimal spec-compliant binary glTF 2.0 (.glb) writer for multi-part colored meshes. */
function writeGlb(parts, filename) {
  const bufferViews = [];
  const accessors = [];
  const materials = [];
  const meshes = [];
  const nodes = [];
  const binChunks = [];
  let byteOffset = 0;

  const pushChunk = (typedArr, target) => {
    const buf = Buffer.from(typedArr.buffer, typedArr.byteOffset, typedArr.byteLength);
    const pad = (4 - (buf.length % 4)) % 4;
    const viewIdx = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: buf.length,
      target,
    });
    binChunks.push(buf);
    if (pad > 0) binChunks.push(Buffer.alloc(pad));
    byteOffset += buf.length + pad;
    return viewIdx;
  };

  parts.forEach((part, idx) => {
    const geo = part.geometry;
    geo.computeBoundingBox();
    const posAttr = geo.getAttribute('position');
    const normAttr = geo.getAttribute('normal');
    const posArr = new Float32Array(posAttr.array);
    const normArr = new Float32Array(normAttr.array);

    const posView = pushChunk(posArr, 34962);
    const normView = pushChunk(normArr, 34962);

    const bb = geo.boundingBox;
    const posAcc = accessors.length;
    accessors.push({
      bufferView: posView,
      componentType: 5126,
      count: posAttr.count,
      type: 'VEC3',
      min: [bb.min.x, bb.min.y, bb.min.z],
      max: [bb.max.x, bb.max.y, bb.max.z],
    });

    const normAcc = accessors.length;
    accessors.push({
      bufferView: normView,
      componentType: 5126,
      count: normAttr.count,
      type: 'VEC3',
    });

    const matIdx = materials.length;
    materials.push({
      name: part.name || `mat_${idx}`,
      pbrMetallicRoughness: {
        baseColorFactor: hexToLinearRgb(part.color || '#d8d4cc'),
        metallicFactor: part.metalness ?? 0.15,
        roughnessFactor: part.roughness ?? 0.45,
      },
      doubleSided: true,
    });

    const meshIdx = meshes.length;
    meshes.push({
      name: part.name || `mesh_${idx}`,
      primitives: [
        {
          attributes: { POSITION: posAcc, NORMAL: normAcc },
          material: matIdx,
        },
      ],
    });

    nodes.push({ name: part.name || `node_${idx}`, mesh: meshIdx });
  });

  const gltf = {
    asset: { version: '2.0', generator: 'neofetch-starter-generator' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: byteOffset }],
  };

  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jsonPad > 0) {
    jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  }

  const binBuf = Buffer.concat(binChunks);
  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const out = Buffer.alloc(totalLen);

  out.writeUInt32LE(0x46546c67, 0); // 'glTF'
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);

  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16); // 'JSON'
  jsonBuf.copy(out, 20);

  const binHeaderOff = 20 + jsonBuf.length;
  out.writeUInt32LE(binBuf.length, binHeaderOff);
  out.writeUInt32LE(0x004e4942, binHeaderOff + 4); // 'BIN\0'
  binBuf.copy(out, binHeaderOff + 8);

  fs.writeFileSync(path.join(OUT_DIR, filename), out);
}

/* ---------------- 1. Role: 3D Security Shield & Terminal Core ---------------- */
function buildRoleShield() {
  const shieldRot = [0.05, -0.18, 0];
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.92);
  shape.lineTo(0.72, 0.68);
  shape.lineTo(0.64, -0.12);
  shape.quadraticCurveTo(0.45, -0.68, 0, -0.96);
  shape.quadraticCurveTo(-0.45, -0.68, -0.64, -0.12);
  shape.lineTo(-0.72, 0.68);
  shape.closePath();

  const body = transformed(
    new THREE.ExtrudeGeometry(shape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 3,
    }),
    { pos: [0, 0, -0.11], rot: shieldRot },
  );

  // Build `>_` in shield-local space so every stroke sits uniformly proud of the front bevel face
  const chev1 = transformed(new THREE.BoxGeometry(0.32, 0.088, 0.14), {
    pos: [-0.14, 0.19, 0.19],
    rot: [0, 0, -0.62],
  });
  const chev2 = transformed(new THREE.BoxGeometry(0.32, 0.088, 0.14), {
    pos: [-0.14, -0.02, 0.19],
    rot: [0, 0, 0.62],
  });
  const underscore = transformed(new THREE.BoxGeometry(0.30, 0.092, 0.14), {
    pos: [0.22, -0.12, 0.19],
    rot: [0, 0, 0],
  });
  const promptGlyph = transformed(mergeGeometries([chev1, chev2, underscore]), {
    rot: shieldRot,
  });

  writeGlb(
    [
      { name: 'shield_body', geometry: body, color: '#a6c1e0' },
      { name: 'prompt_glyph', geometry: promptGlyph, color: '#000000' },
    ],
    'role-shield.glb',
  );
}

/* ---------------- 2. Focus: 3D Magnifying Glass ---------------- */
function buildFocusMagnifier() {
  const rot = [0.06, -0.18, 0.0];

  // Glass rim positioned upper-left
  const rim = transformed(new THREE.TorusGeometry(0.48, 0.068, 20, 56), {
    pos: [-0.14, 0.22, 0.0],
    rot,
  });

  // Slightly translucent-looking pale glass disc inside the rim
  const lens = transformed(new THREE.CylinderGeometry(0.44, 0.44, 0.045, 48), {
    pos: [-0.14, 0.22, 0.0],
    rot: [Math.PI / 2, 0, 0],
  });
  const lensTilted = transformed(lens, { rot });

  // Subtle glare streak across the lens
  const glare = transformed(new THREE.BoxGeometry(0.32, 0.055, 0.065), {
    pos: [-0.26, 0.36, 0.02],
    rot: [0, 0, 0.72],
  });
  const glareTilted = transformed(glare, { rot });

  // Collar + angled ergonomic handle pointing lower-right
  const collar = transformed(new THREE.CylinderGeometry(0.088, 0.095, 0.16, 20), {
    pos: [0.24, -0.16, 0.0],
    rot: [0, 0, Math.PI * 0.25],
  });
  const handle = transformed(new THREE.CylinderGeometry(0.082, 0.102, 0.78, 22), {
    pos: [0.54, -0.46, 0.0],
    rot: [0, 0, Math.PI * 0.25],
  });
  const endCap = transformed(new THREE.SphereGeometry(0.102, 18, 16), {
    pos: [0.81, -0.73, 0.0],
  });

  writeGlb(
    [
      { name: 'magnifier_rim', geometry: rim, color: '#cfd8e3', roughness: 0.24, metalness: 0.8 },
      { name: 'magnifier_lens', geometry: lensTilted, color: '#8ac4e0', roughness: 0.14, metalness: 0.1 },
      { name: 'magnifier_glare', geometry: glareTilted, color: '#f4f8fc', roughness: 0.15, metalness: 0.05 },
      {
        name: 'magnifier_collar',
        geometry: transformed(collar, { rot }),
        color: '#dca561',
        roughness: 0.28,
        metalness: 0.65,
      },
      {
        name: 'magnifier_handle',
        geometry: transformed(mergeGeometries([handle, endCap]), { rot }),
        color: '#2f3542',
        roughness: 0.55,
        metalness: 0.15,
      },
    ],
    'focus-magnifier.glb',
  );
}

/* ---------------- 3. Experience: 3D Leather Suitcase / Briefcase ---------------- */
function buildExperienceSuitcase() {
  const rot = [0.10, -0.26, 0];

  // Beveled rounded briefcase body
  const body = transformed(
    new THREE.ExtrudeGeometry(makeRoundedRectShape(1.48, 1.02, 0.14), {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 3,
      curveSegments: 16,
    }),
    { pos: [0, -0.10, -0.21] },
  );

  // Horizontal center seam / lid rim + two vertical leather straps
  const seam = transformed(new THREE.BoxGeometry(1.58, 0.065, 0.50), {
    pos: [0, 0.08, 0],
  });
  const strapL = transformed(new THREE.BoxGeometry(0.11, 1.12, 0.55), {
    pos: [-0.42, -0.10, 0],
  });
  const strapR = transformed(new THREE.BoxGeometry(0.11, 1.12, 0.55), {
    pos: [0.42, -0.10, 0],
  });

  // Arched top carry handle
  const handleArch = transformed(
    new THREE.TorusGeometry(0.24, 0.055, 14, 32, Math.PI),
    { pos: [0, 0.46, 0] },
  );
  const mountL = transformed(new THREE.BoxGeometry(0.12, 0.12, 0.14), {
    pos: [-0.24, 0.44, 0],
  });
  const mountR = transformed(new THREE.BoxGeometry(0.12, 0.12, 0.14), {
    pos: [0.24, 0.44, 0],
  });

  // Twin brass front clasps
  const claspL = transformed(new THREE.BoxGeometry(0.16, 0.16, 0.09), {
    pos: [-0.42, 0.08, 0.28],
  });
  const claspR = transformed(new THREE.BoxGeometry(0.16, 0.16, 0.09), {
    pos: [0.42, 0.08, 0.28],
  });

  writeGlb(
    [
      { name: 'suitcase_body', geometry: transformed(body, { rot }), color: '#b87344', roughness: 0.58, metalness: 0.06 },
      {
        name: 'suitcase_trim',
        geometry: transformed(mergeGeometries([seam, strapL, strapR, handleArch]), { rot }),
        color: '#1f0e05',
        roughness: 0.52,
        metalness: 0.08,
      },
      {
        name: 'suitcase_hardware',
        geometry: transformed(mergeGeometries([mountL, mountR, claspL, claspR]), { rot }),
        color: '#ffea8a',
        roughness: 0.28,
        metalness: 0.72,
      },
    ],
    'experience-suitcase.glb',
  );
}

/* ---------------- 4. Education: 3D Academic Mortarboard Cap ---------------- */
function buildEducationCap() {
  const capRot = [0.54, 0.56, -0.06];
  const board = transformed(new THREE.BoxGeometry(1.48, 0.075, 1.48), {
    pos: [0, 0.30, 0],
    rot: capRot,
  });
  const skull = transformed(new THREE.CylinderGeometry(0.46, 0.54, 0.44, 28), {
    pos: [0, 0.0, 0],
    rot: capRot,
  });
  const button = transformed(new THREE.SphereGeometry(0.085, 14, 12), {
    pos: [0, 0.36, 0],
    rot: capRot,
  });
  // Drape tassel along the front-right edge (+Z in local space) so the pendant is clearly visible in front
  const cordLocal = transformed(new THREE.CylinderGeometry(0.025, 0.025, 0.74, 10), {
    pos: [0.0, 0.36, 0.37],
    rot: [Math.PI / 2, 0, 0],
  });
  const cordDropLocal = transformed(new THREE.CylinderGeometry(0.028, 0.06, 0.58, 12), {
    pos: [0.0, 0.07, 0.74],
    rot: [0, 0, 0],
  });
  const tasselTilted = transformed(mergeGeometries([cordLocal, cordDropLocal]), {
    rot: capRot,
  });

  writeGlb(
    [
      { name: 'cap_board', geometry: board, color: '#7888a0' },
      { name: 'cap_crown', geometry: skull, color: '#3b4252' },
      { name: 'laurel_tassel', geometry: mergeGeometries([button, tasselTilted]), color: '#e6b450' },
    ],
    'education-cap.glb',
  );
}

/* ---------------- 5. Stack (Left Row Field): 3D Silver Wrench ---------------- */
function buildStackWrench() {
  const rot = [0.08, -0.18, -0.78];

  // Continuous combination wrench profile: open C-jaw (top) + tapered shaft + ring box-end (bottom)
  const s = new THREE.Shape();
  // Start at inner bottom of top jaw notch (left cheek inner corner)
  s.moveTo(-0.12, 0.56);
  s.lineTo(-0.15, 0.80);
  // Left jaw outer arc
  s.absarc(0, 0.68, 0.29, Math.PI * 0.68, Math.PI * 1.24, false);
  // Smooth neck taper into handle shaft (left side)
  s.lineTo(-0.105, 0.34);
  s.lineTo(-0.105, -0.46);
  // Bottom box-end ring outer circle
  s.absarc(0, -0.68, 0.24, Math.PI * 0.64, Math.PI * 2.36, false);
  // Handle shaft (right side)
  s.lineTo(0.105, 0.34);
  // Right jaw outer arc
  s.absarc(0, 0.68, 0.29, -Math.PI * 0.24, Math.PI * 0.32, false);
  // Right jaw inner notch back to start
  s.lineTo(0.12, 0.56);
  s.quadraticCurveTo(0, 0.49, -0.12, 0.56);

  // Circular hole inside the bottom box-end
  const ringHole = new THREE.Path();
  ringHole.absarc(0, -0.68, 0.125, 0, Math.PI * 2, true);
  s.holes.push(ringHole);

  const body = transformed(
    new THREE.ExtrudeGeometry(s, {
      depth: 0.10,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.022,
      bevelSegments: 3,
      curveSegments: 24,
    }),
    { pos: [0, 0, -0.05], rot },
  );

  // Subtle recessed metallic panel along the shaft for crisp silver shading contrast
  const grip = transformed(new THREE.BoxGeometry(0.085, 0.62, 0.145), {
    pos: [0, -0.06, 0.0],
    rot,
  });

  writeGlb(
    [
      { name: 'wrench_silver', geometry: body, color: '#d4dce6', roughness: 0.22, metalness: 0.85 },
      { name: 'wrench_inlay', geometry: grip, color: '#9aa6b5', roughness: 0.34, metalness: 0.72 },
    ],
    'stack-wrench.glb',
  );
}

/* ---------------- 6. Projects: 3D GitHub Invertocat Badge ---------------- */
function buildProjectsGithub() {
  const rot = [0.06, -0.18, 0];

  // Beveled circular badge disc
  const disc = transformed(new THREE.CylinderGeometry(0.86, 0.86, 0.16, 48), {
    rot: [Math.PI / 2, 0, 0],
  });
  const rim = transformed(new THREE.TorusGeometry(0.86, 0.045, 16, 64), {
    pos: [0, 0, 0.06],
  });

  // Raised cat head + ears + shoulders silhouette (classic Invertocat emblem)
  const cat = new THREE.Shape();
  // Start at bottom-center left of body
  cat.moveTo(-0.24, -0.78);
  cat.lineTo(-0.24, -0.50);
  // Subtle curled tail extending to the left
  cat.bezierCurveTo(-0.46, -0.54, -0.54, -0.36, -0.62, -0.28);
  cat.bezierCurveTo(-0.67, -0.23, -0.62, -0.19, -0.55, -0.21);
  cat.bezierCurveTo(-0.45, -0.24, -0.39, -0.34, -0.30, -0.38);
  // Left waist into wide rounded head
  cat.bezierCurveTo(-0.26, -0.32, -0.20, -0.28, -0.14, -0.25);
  cat.bezierCurveTo(-0.38, -0.21, -0.54, -0.06, -0.54, 0.18);
  cat.bezierCurveTo(-0.54, 0.31, -0.49, 0.42, -0.41, 0.50);
  // Left ear
  cat.bezierCurveTo(-0.43, 0.60, -0.40, 0.70, -0.34, 0.72);
  cat.bezierCurveTo(-0.24, 0.70, -0.16, 0.62, -0.11, 0.58);
  // Top of head between ears
  cat.bezierCurveTo(-0.04, 0.60, 0.04, 0.60, 0.11, 0.58);
  // Right ear
  cat.bezierCurveTo(0.16, 0.62, 0.24, 0.70, 0.34, 0.72);
  cat.bezierCurveTo(0.40, 0.70, 0.43, 0.60, 0.41, 0.50);
  // Right side of head down to waist
  cat.bezierCurveTo(0.49, 0.42, 0.54, 0.31, 0.54, 0.18);
  cat.bezierCurveTo(0.54, -0.06, 0.38, -0.21, 0.14, -0.25);
  cat.bezierCurveTo(0.22, -0.30, 0.26, -0.40, 0.26, -0.52);
  cat.lineTo(0.26, -0.78);
  // Bottom curve connecting torso cleanly inside disc
  cat.quadraticCurveTo(0, -0.84, -0.24, -0.78);

  const catGeo = transformed(
    new THREE.ExtrudeGeometry(cat, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.018,
      bevelSegments: 2,
      curveSegments: 18,
    }),
    { pos: [0, -0.02, 0.05] },
  );

  writeGlb(
    [
      { name: 'github_disc', geometry: transformed(disc, { rot }), color: '#2b313a', roughness: 0.48, metalness: 0.22 },
      { name: 'github_rim', geometry: transformed(rim, { rot }), color: '#8b949e', roughness: 0.36, metalness: 0.4 },
      { name: 'github_octocat', geometry: transformed(catGeo, { rot }), color: '#f0f6fc', roughness: 0.32, metalness: 0.06 },
    ],
    'projects-github.glb',
  );
}

/* ---------------- 7. Status: 3D Necktie ---------------- */
function buildStatusTie() {
  const rot = [0.06, -0.18, 0];

  // Classic Windsor knot
  const knotShape = new THREE.Shape();
  knotShape.moveTo(-0.22, 0.88);
  knotShape.lineTo(0.22, 0.88);
  knotShape.lineTo(0.13, 0.56);
  knotShape.lineTo(-0.13, 0.56);
  knotShape.closePath();

  const knot = transformed(
    new THREE.ExtrudeGeometry(knotShape, {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.032,
      bevelSegments: 3,
    }),
    { pos: [0, 0, -0.07] },
  );

  // Tapered necktie blade ending in crisp V-tip
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.115, 0.57);
  bladeShape.lineTo(0.115, 0.57);
  bladeShape.lineTo(0.245, -0.52);
  bladeShape.lineTo(0.0, -0.90);
  bladeShape.lineTo(-0.245, -0.52);
  bladeShape.closePath();

  const blade = transformed(
    new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.028,
      bevelSize: 0.02,
      bevelSegments: 2,
    }),
    { pos: [0, 0, -0.045] },
  );

  // Subtle horizontal metallic tie bar across the upper-mid blade
  const clip = transformed(new THREE.BoxGeometry(0.42, 0.055, 0.06), {
    pos: [0.0, 0.02, 0.075],
  });

  writeGlb(
    [
      { name: 'tie_knot', geometry: transformed(knot, { rot }), color: '#a83c4c', roughness: 0.42, metalness: 0.08 },
      { name: 'tie_blade', geometry: transformed(blade, { rot }), color: '#c94a5a', roughness: 0.45, metalness: 0.06 },
      { name: 'tie_clip', geometry: transformed(clip, { rot }), color: '#dca561', roughness: 0.25, metalness: 0.72 },
    ],
    'status-tie.glb',
  );
}

/* ---------------- Location: 3D Lucania (Basilicata) slab with a pin on Potenza ---------------- */
function simplifyRing(pts, tol) {
  // Iterative Douglas-Peucker
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i0, i1] = stack.pop();
    const [ax, ay] = pts[i0];
    const [bx, by] = pts[i1];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1e-12;
    let maxD = 0;
    let idx = -1;
    for (let i = i0 + 1; i < i1; i++) {
      const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx >= 0 && maxD > tol) {
      keep[idx] = 1;
      stack.push([i0, idx], [idx, i1]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

function buildLucania() {
  const feature = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, 'data/basilicata.geojson'), 'utf8'),
  );
  const polys = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  // Mainland only (the MultiPolygon also carries three tiny exclaves)
  const outer = polys.map((p) => p[0]).sort((a, b) => b.length - a.length)[0];

  const POTENZA = { lon: 15.8056, lat: 40.6404 };
  const lat0 = 40.5;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const project = ([lon, lat]) => [lon * kx, lat];

  const projected = outer.map(project);
  // The ring is closed (first === last), so simplify each half separately
  const mid = Math.floor(projected.length / 2);
  const ring = [
    ...simplifyRing(projected.slice(0, mid + 1), 0.0016).slice(0, -1),
    ...simplifyRing(projected.slice(mid), 0.0016).slice(0, -1),
  ];

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const s = 1.7 / Math.max(maxX - minX, maxY - minY);
  const norm = ([x, y]) => [(x - cx) * s, (y - cy) * s];

  const shape = new THREE.Shape(ring.map(norm).map(([x, y]) => new THREE.Vector2(x, y)));
  const depth = 0.1;
  const slabRaw = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 1,
  });
  slabRaw.translate(0, 0, -depth / 2);
  const topZ = depth / 2 + 0.018;

  // Pin: tip sits exactly on Potenza, head floats out of the surface toward the viewer
  const [px, py] = norm(project([POTENZA.lon, POTENZA.lat]));
  const coneH = 0.2;
  const cone = new THREE.ConeGeometry(0.052, coneH, 20);
  cone.rotateX(-Math.PI / 2); // apex +Y -> -Z (tip toward the map)
  cone.translate(px, py, topZ + coneH / 2);
  const head = new THREE.SphereGeometry(0.07, 24, 18);
  head.translate(px, py, topZ + coneH + 0.045);

  const tilt = { rot: [-0.62, -0.28, 0.0] };
  writeGlb(
    [
      { name: 'lucania_slab', geometry: transformed(slabRaw, tilt), color: '#8fae78', roughness: 0.7, metalness: 0.02 },
      {
        name: 'potenza_pin',
        geometry: transformed(mergeGeometries([cone.toNonIndexed(), head.toNonIndexed()]), tilt),
        color: '#e46876',
        roughness: 0.35,
        metalness: 0.05,
      },
    ],
    'location-lucania.glb',
  );
}

/* ---------------- 8. Contact: Modern 3D "@" Symbol ---------------- */
function buildContactAt() {
  const rot = [0.08, -0.22, 0];

  // Inner `a` bowl
  const innerRing = transformed(new THREE.TorusGeometry(0.32, 0.095, 22, 52), {
    pos: [-0.03, -0.02, 0],
  });

  // Outer sweeping spiral arc wrapping over top, left, and under the bowl
  const outerArc = transformed(new THREE.TorusGeometry(0.70, 0.092, 22, 72, Math.PI * 1.72), {
    pos: [0, 0, 0],
    rot: [0, 0, -Math.PI * 0.06],
  });

  // Right vertical stem tying the outer arc down alongside the inner bowl
  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.29, 0.28, 0),
    new THREE.Vector3(0.29, -0.14, 0),
    new THREE.Vector3(0.34, -0.32, 0),
    new THREE.Vector3(0.51, -0.36, 0),
    new THREE.Vector3(0.66, -0.20, 0),
    new THREE.Vector3(0.69, -0.02, 0),
  ]);
  const stem = transformed(new THREE.TubeGeometry(stemCurve, 32, 0.09, 18, false));

  // Smooth rounded end-cap for the bottom tail of the outer arc
  const tailAngle = -Math.PI * 0.06 + Math.PI * 1.72;
  const tailCap = transformed(new THREE.SphereGeometry(0.092, 18, 16), {
    pos: [Math.cos(tailAngle) * 0.70, Math.sin(tailAngle) * 0.70, 0],
  });

  const atMesh = transformed(mergeGeometries([innerRing, outerArc, stem, tailCap]), { rot });

  writeGlb(
    [
      { name: 'at_symbol', geometry: atMesh, color: '#7fb4ca', roughness: 0.28, metalness: 0.25 },
    ],
    'contact-at.glb',
  );
}

/* ---------------- 9. 3D Stack Logos (Java, Quarkus, Angular, Nx, C++, Docker, Linux Tux Bust) ---------------- */
function makeRoundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function buildStackJava() {
  const rot = [0.1, -0.2, 0];

  // Ceramic coffee cup body + bottom taper
  const cup = transformed(new THREE.CylinderGeometry(0.46, 0.36, 0.72, 36), {
    pos: [-0.04, -0.14, 0],
  });
  const coffee = transformed(new THREE.CylinderGeometry(0.41, 0.41, 0.04, 32), {
    pos: [-0.04, 0.21, 0],
  });
  const handle = transformed(new THREE.TorusGeometry(0.22, 0.06, 16, 32, Math.PI * 1.15), {
    pos: [0.38, -0.12, 0],
    rot: [0, 0, -Math.PI * 0.58],
  });
  const saucer = transformed(new THREE.CylinderGeometry(0.70, 0.54, 0.09, 40), {
    pos: [0, -0.56, 0],
  });

  // Two signature curling orange Java steam wisps rising above the cup
  const steam1 = transformed(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.14, 0.30, 0.04),
        new THREE.Vector3(-0.24, 0.48, 0.04),
        new THREE.Vector3(-0.08, 0.66, 0.02),
        new THREE.Vector3(-0.18, 0.84, 0.0),
      ]),
      24,
      0.048,
      12,
      false,
    ),
  );
  const steam2 = transformed(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.10, 0.30, -0.02),
        new THREE.Vector3(0.02, 0.46, 0.0),
        new THREE.Vector3(0.18, 0.64, 0.0),
        new THREE.Vector3(0.08, 0.80, -0.02),
      ]),
      24,
      0.044,
      12,
      false,
    ),
  );

  writeGlb(
    [
      { name: 'java_cup', geometry: transformed(mergeGeometries([cup, handle]), { rot }), color: '#5382a1', roughness: 0.36, metalness: 0.1 },
      { name: 'java_saucer', geometry: transformed(saucer, { rot }), color: '#e6dfd3', roughness: 0.38, metalness: 0.05 },
      { name: 'java_coffee', geometry: transformed(coffee, { rot }), color: '#3b2416', roughness: 0.3, metalness: 0.05 },
      { name: 'java_steam', geometry: transformed(mergeGeometries([steam1, steam2]), { rot }), color: '#f07c3e', roughness: 0.42, metalness: 0.04 },
    ],
    'stack-java.glb',
  );
}

function loadSvgShapes(svgPath) {
  if (!globalThis.DOMParser) {
    globalThis.DOMParser = class {
      parseFromString(str) {
        const ds = [...str.matchAll(/d="([^"]+)"/g)].map((m) => m[1]);
        const pathNodes = ds.map((d) => ({
          nodeType: 1,
          nodeName: 'path',
          tagName: 'path',
          style: null,
          attributes: [],
          childNodes: [],
          getAttribute: (k) => (k === 'd' ? d : ''),
          hasAttribute: (k) => k === 'd',
          getElementsByTagName: () => [],
        }));
        const root = {
          nodeType: 1,
          nodeName: 'svg',
          tagName: 'svg',
          style: null,
          attributes: [],
          childNodes: pathNodes,
          getAttribute: () => '',
          hasAttribute: () => false,
          getElementsByTagName: () => pathNodes,
        };
        return { documentElement: root, childNodes: [root], getElementsByTagName: () => pathNodes };
      }
    };
  }
  const loader = new SVGLoader();
  const data = loader.parse(fs.readFileSync(svgPath, 'utf8'));
  return data.paths.flatMap((p) => SVGLoader.createShapes(p));
}

function buildStackQuarkus() {
  // True, unsquashed 3D cube in classic isometric orientation
  const rot = [Math.atan(1 / Math.SQRT2), Math.PI / 4, 0];
  const s = 0.98;
  const hs = s / 2;

  const makeFace = (pos, faceRot) =>
    transformed(new THREE.PlaneGeometry(s, s), { pos, rot: faceRot });

  const top = makeFace([0, hs, 0], [-Math.PI / 2, 0, 0]);
  const frontLeft = makeFace([-hs, 0, 0], [0, -Math.PI / 2, 0]);
  const frontRight = makeFace([0, 0, hs], [0, 0, 0]);
  const backFaces = mergeGeometries([
    makeFace([0, -hs, 0], [Math.PI / 2, 0, 0]),
    makeFace([0, 0, -hs], [0, Math.PI, 0]),
    makeFace([hs, 0, 0], [0, Math.PI / 2, 0]),
  ]);

  writeGlb(
    [
      { name: 'quarkus_top', geometry: transformed(top, { rot }), color: '#ff004a', roughness: 0.3, metalness: 0.12 },
      { name: 'quarkus_left', geometry: transformed(frontLeft, { rot }), color: '#4695eb', roughness: 0.3, metalness: 0.12 },
      { name: 'quarkus_right', geometry: transformed(frontRight, { rot }), color: '#e8f1f8', roughness: 0.3, metalness: 0.1 },
      { name: 'quarkus_back', geometry: transformed(backFaces, { rot }), color: '#1b2432', roughness: 0.45, metalness: 0.18 },
    ],
    'stack-quarkus.glb',
  );
}

function buildStackAngular() {
  const rot = [0.06, -0.18, 0];

  const leftHalf = new THREE.Shape();
  leftHalf.moveTo(0, 0.88);
  leftHalf.lineTo(-0.78, 0.58);
  leftHalf.lineTo(-0.66, -0.44);
  leftHalf.lineTo(0, -0.88);
  leftHalf.closePath();

  const rightHalf = new THREE.Shape();
  rightHalf.moveTo(0, 0.88);
  rightHalf.lineTo(0.78, 0.58);
  rightHalf.lineTo(0.66, -0.44);
  rightHalf.lineTo(0, -0.88);
  rightHalf.closePath();

  const shieldOpts = { depth: 0.15, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 2 };
  const shieldL = transformed(new THREE.ExtrudeGeometry(leftHalf, shieldOpts), { pos: [0, 0, -0.075] });
  const shieldR = transformed(new THREE.ExtrudeGeometry(rightHalf, shieldOpts), { pos: [0, 0, -0.075] });

  // Raised bold white `A`
  const aLeft = transformed(new THREE.BoxGeometry(0.16, 1.04, 0.10), { pos: [-0.20, 0.02, 0.12], rot: [0, 0, -0.36] });
  const aRight = transformed(new THREE.BoxGeometry(0.16, 1.04, 0.10), { pos: [0.20, 0.02, 0.12], rot: [0, 0, 0.36] });
  const aBar = transformed(new THREE.BoxGeometry(0.46, 0.13, 0.10), { pos: [0, -0.14, 0.12] });

  writeGlb(
    [
      { name: 'angular_shield_l', geometry: transformed(shieldL, { rot }), color: '#dd0031', roughness: 0.34, metalness: 0.12 },
      { name: 'angular_shield_r', geometry: transformed(shieldR, { rot }), color: '#b50028', roughness: 0.34, metalness: 0.12 },
      { name: 'angular_a', geometry: transformed(mergeGeometries([aLeft, aRight, aBar]), { rot }), color: '#f7f5f0', roughness: 0.28, metalness: 0.05 },
    ],
    'stack-angular.glb',
  );
}

function buildStackNx() {
  const rot = [0.06, -0.18, 0];
  const shapes = loadSvgShapes(path.resolve(__dirname, 'data/nx.svg'));
  const extrudeOpts = {
    depth: 2.2,
    bevelEnabled: true,
    bevelThickness: 0.35,
    bevelSize: 0.18,
    bevelSegments: 2,
    curveSegments: 16,
  };
  // Normalize 24x24 SVG viewBox -> centered [-0.88..0.88] upright (flip SVG Y)
  const norm = { pos: [-0.88, 0.88, -0.08], scale: [1.76 / 24, -1.76 / 24, 0.08] };

  const nxGeos = shapes.map((s) => transformed(new THREE.ExtrudeGeometry(s, extrudeOpts), norm));
  // Flip winding after negative Y scale so normals point outward
  for (const g of nxGeos) {
    const pos = g.getAttribute('position');
    const arr = pos.array;
    for (let i = 0; i < arr.length; i += 9) {
      for (let k = 0; k < 3; k++) {
        const tmp = arr[i + 3 + k];
        arr[i + 3 + k] = arr[i + 6 + k];
        arr[i + 6 + k] = tmp;
      }
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  }

  writeGlb(
    [
      { name: 'nx_n', geometry: transformed(nxGeos[0], { rot }), color: '#38bdf8', roughness: 0.28, metalness: 0.18 },
      { name: 'nx_x', geometry: transformed(nxGeos[1], { rot }), color: '#e2e8f0', roughness: 0.28, metalness: 0.12 },
    ],
    'stack-nx.glb',
  );
}

function buildStackPython() {
  const rot = [0.06, -0.18, 0];
  const shapes = loadSvgShapes(path.resolve(__dirname, 'data/python.svg'));
  const extrudeOpts = {
    depth: 2.8,
    bevelEnabled: true,
    bevelThickness: 0.42,
    bevelSize: 0.16,
    bevelSegments: 3,
    curveSegments: 18,
  };
  const norm = { pos: [-0.84, 0.84, -0.1], scale: [1.68 / 24, -1.68 / 24, 0.085] };

  const pyGeos = shapes.map((s) => transformed(new THREE.ExtrudeGeometry(s, extrudeOpts), norm));
  for (const g of pyGeos) {
    const pos = g.getAttribute('position');
    const arr = pos.array;
    for (let i = 0; i < arr.length; i += 9) {
      for (let k = 0; k < 3; k++) {
        const tmp = arr[i + 3 + k];
        arr[i + 3 + k] = arr[i + 6 + k];
        arr[i + 6 + k] = tmp;
      }
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  }

  writeGlb(
    [
      { name: 'python_blue', geometry: transformed(pyGeos[0], { rot }), color: '#3776ab', roughness: 0.3, metalness: 0.14 },
      { name: 'python_yellow', geometry: transformed(pyGeos[1], { rot }), color: '#ffd43b', roughness: 0.3, metalness: 0.12 },
    ],
    'stack-python.glb',
  );
}

function buildStackDocker() {
  const rot = [0.06, -0.18, 0];

  // Classic whale silhouette extruded
  const whale = new THREE.Shape();
  whale.moveTo(-0.78, -0.02);
  whale.lineTo(0.42, -0.02);
  whale.quadraticCurveTo(0.46, 0.14, 0.56, 0.18);
  whale.quadraticCurveTo(0.66, 0.06, 0.62, -0.08);
  whale.quadraticCurveTo(0.76, -0.04, 0.86, 0.06);
  whale.quadraticCurveTo(0.84, -0.18, 0.56, -0.22);
  whale.bezierCurveTo(0.44, -0.52, 0.12, -0.66, -0.28, -0.64);
  whale.bezierCurveTo(-0.62, -0.62, -0.80, -0.34, -0.78, -0.02);

  const whaleGeo = transformed(
    new THREE.ExtrudeGeometry(whale, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.03,
      bevelSegments: 3,
      curveSegments: 16,
    }),
    { pos: [0, 0, -0.11] },
  );

  // Stacked shipping containers
  const boxCoords = [
    [-0.56, 0.14], [-0.34, 0.14], [-0.12, 0.14], [0.10, 0.14], [0.32, 0.14],
    [-0.34, 0.35], [-0.12, 0.35], [0.10, 0.35],
    [-0.12, 0.56],
  ];
  const cubes = boxCoords.map(([x, y]) =>
    transformed(new THREE.BoxGeometry(0.185, 0.175, 0.20), { pos: [x, y, 0] }),
  );

  // Eye on left cheek
  const eye = transformed(new THREE.SphereGeometry(0.055, 14, 12), { pos: [-0.46, -0.20, 0.16] });

  writeGlb(
    [
      { name: 'docker_whale', geometry: transformed(whaleGeo, { rot }), color: '#0db7ed', roughness: 0.32, metalness: 0.08 },
      { name: 'docker_containers', geometry: transformed(mergeGeometries(cubes), { rot }), color: '#5ed0fb', roughness: 0.28, metalness: 0.06 },
      { name: 'docker_eye', geometry: transformed(eye, { rot }), color: '#0f172a', roughness: 0.2, metalness: 0.05 },
    ],
    'stack-docker.glb',
  );
}

function buildStackLinux() {
  const rot = [0.06, -0.16, 0];

  // Classic Tux bust: rounded black head + broad upper torso/shoulders cut cleanly at mid-chest
  const head = transformed(new THREE.SphereGeometry(0.42, 32, 24), {
    pos: [0, 0.32, 0],
    scale: [1.0, 1.05, 0.94],
  });
  const torso = transformed(new THREE.SphereGeometry(0.56, 36, 28), {
    pos: [0, -0.34, -0.02],
    scale: [1.14, 0.92, 0.88],
  });
  // Slight side flipper shoulders framing the bust silhouette
  const wingL = transformed(new THREE.SphereGeometry(0.24, 22, 18), {
    pos: [-0.58, -0.38, -0.02],
    rot: [0, 0, -0.45],
    scale: [0.65, 1.35, 0.65],
  });
  const wingR = transformed(new THREE.SphereGeometry(0.24, 22, 18), {
    pos: [0.58, -0.38, -0.02],
    rot: [0, 0, 0.45],
    scale: [0.65, 1.35, 0.65],
  });

  // White chest / belly upper patch curving up into the neck
  const belly = transformed(new THREE.SphereGeometry(0.46, 30, 24), {
    pos: [0, -0.36, 0.20],
    scale: [0.96, 0.92, 0.72],
  });

  // Classic Tux large white oval eyes slightly overlapping the head front
  const eyeWL = transformed(new THREE.SphereGeometry(0.135, 22, 18), {
    pos: [-0.145, 0.34, 0.33],
    scale: [0.85, 1.18, 0.55],
  });
  const eyeWR = transformed(new THREE.SphereGeometry(0.135, 22, 18), {
    pos: [0.145, 0.34, 0.33],
    scale: [0.85, 1.18, 0.55],
  });

  // Crisp dark pupils slightly inward-facing for classic friendly Tux expression
  const pupilL = transformed(new THREE.SphereGeometry(0.058, 16, 14), {
    pos: [-0.115, 0.32, 0.405],
    scale: [0.85, 1.15, 0.45],
  });
  const pupilR = transformed(new THREE.SphereGeometry(0.058, 16, 14), {
    pos: [0.115, 0.32, 0.405],
    scale: [0.85, 1.15, 0.45],
  });

  // Sculpted warm orange beak (upper + slightly smaller lower bill)
  const upperBeak = transformed(new THREE.ConeGeometry(0.16, 0.26, 20), {
    pos: [0, 0.16, 0.44],
    rot: [Math.PI * 0.52, 0, 0],
    scale: [1.35, 1.0, 0.68],
  });
  const lowerBeak = transformed(new THREE.SphereGeometry(0.125, 18, 14), {
    pos: [0, 0.10, 0.39],
    scale: [1.18, 0.58, 0.92],
  });

  writeGlb(
    [
      {
        name: 'tux_coat',
        geometry: transformed(mergeGeometries([head, torso, wingL, wingR]), { rot }),
        color: '#222630',
        roughness: 0.48,
        metalness: 0.05,
      },
      {
        name: 'tux_chest',
        geometry: transformed(belly, { rot }),
        color: '#f5f2eb',
        roughness: 0.56,
        metalness: 0.02,
      },
      {
        name: 'tux_eyes_white',
        geometry: transformed(mergeGeometries([eyeWL, eyeWR]), { rot }),
        color: '#ffffff',
        roughness: 0.22,
        metalness: 0.02,
      },
      {
        name: 'tux_pupils',
        geometry: transformed(mergeGeometries([pupilL, pupilR]), { rot }),
        color: '#0e1015',
        roughness: 0.15,
        metalness: 0.04,
      },
      {
        name: 'tux_beak',
        geometry: transformed(mergeGeometries([upperBeak, lowerBeak]), { rot }),
        color: '#f4a62a',
        roughness: 0.34,
        metalness: 0.04,
      },
    ],
    'stack-linux.glb',
  );
}

buildRoleShield();
buildFocusMagnifier();
buildExperienceSuitcase();
buildEducationCap();
buildStackWrench();
buildProjectsGithub();
buildStatusTie();
buildLucania();
buildContactAt();
buildStackJava();
buildStackQuarkus();
buildStackAngular();
// buildStackNx(); // disabled: files kept intact
buildStackPython();
buildStackDocker();
buildStackLinux();

console.log(`Generated 16 GLB models in ${OUT_DIR}`);
