/**
 * Generates starter 3D `.glb` models and 2.5D `.svg` emblems in `public/assets/neofetch/`
 * for every neofetch row (including `Stack` left row field) and `Stack` sub-voice token.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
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

/* ---------------- 2. Focus: 3D Graphics / AI Gyroscopic Prism ---------------- */
function buildFocusPrism() {
  const core = transformed(new THREE.OctahedronGeometry(0.54, 0), { rot: [0.2, 0.45, 0.1] });
  const inner = transformed(new THREE.IcosahedronGeometry(0.26, 1));
  const ring1 = transformed(new THREE.TorusGeometry(0.82, 0.036, 14, 56), { rot: [0.48, 0.22, 0] });
  const ring2 = transformed(new THREE.TorusGeometry(0.92, 0.028, 14, 56), { rot: [-0.52, -0.35, 0.6] });

  writeGlb(
    [
      { name: 'prism_core', geometry: core, color: '#8ab8d0' },
      { name: 'ai_nucleus', geometry: inner, color: '#f5efe6' },
      { name: 'gyro_rings', geometry: mergeGeometries([ring1, ring2]), color: '#dca561' },
    ],
    'focus-prism.glb',
  );
}

/* ---------------- 3. Experience: 3D DevOps Server Blade Cluster ---------------- */
function buildExperienceRack() {
  const blades = [];
  const leds = [];
  for (const y of [0.52, 0.0, -0.52]) {
    blades.push(
      transformed(new THREE.BoxGeometry(1.26, 0.34, 0.78), {
        pos: [0, y, 0],
        rot: [0.14, -0.38, 0],
      }),
    );
    for (let i = 0; i < 3; i++) {
      leds.push(
        transformed(new THREE.SphereGeometry(0.055, 12, 10), {
          pos: [-0.36 + i * 0.16, y, 0.42],
          rot: [0.14, -0.38, 0],
        }),
      );
    }
  }
  const pillarL = transformed(new THREE.CylinderGeometry(0.05, 0.05, 1.56, 14), {
    pos: [-0.56, 0, -0.28],
    rot: [0.14, -0.38, 0],
  });
  const pillarR = transformed(new THREE.CylinderGeometry(0.05, 0.05, 1.56, 14), {
    pos: [0.56, 0, 0.28],
    rot: [0.14, -0.38, 0],
  });

  writeGlb(
    [
      { name: 'server_blades', geometry: mergeGeometries(blades), color: '#64768c' },
      { name: 'rack_rails', geometry: mergeGeometries([pillarL, pillarR]), color: '#2b303a' },
      { name: 'status_leds', geometry: mergeGeometries(leds), color: '#98bb6c' },
    ],
    'experience-rack.glb',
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

/* ---------------- 9. Authored Multi-Tone SVGs (7 Stack Sub-Voices) ---------------- */
const SVGS = {
  'stack-java.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <path d="M226 70 C190 116 268 146 220 198 C258 164 294 128 258 84 Z" fill="#f0944d"/>
  <path d="M294 92 C264 132 326 158 286 204 C320 176 346 140 318 102 Z" fill="#e06c4f"/>
  <path d="M132 232 L352 232 L332 368 C326 404 294 426 242 426 C190 426 158 404 152 368 Z" fill="#5382a1"/>
  <path d="M150 248 L228 248 L216 408 C184 402 164 384 160 356 Z" fill="#7eb0d2"/>
  <path d="M350 254 C404 254 416 296 392 328 C374 352 346 354 334 352 L338 322 C356 324 374 316 376 296 C378 278 364 276 346 276 Z" fill="#5382a1"/>
  <ellipse cx="244" cy="448" rx="156" ry="24" fill="#e6dfd3"/>
</svg>`,

  'stack-quarkus.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect x="76" y="76" width="360" height="360" rx="68" fill="#4695eb"/>
  <polygon points="256,118 378,188 378,324 256,394 134,324 134,188" fill="#1e2838"/>
  <polygon points="256,144 352,200 256,256 160,200" fill="#ff004a"/>
  <polygon points="160,200 256,256 256,366 160,310" fill="#4695eb"/>
  <polygon points="352,200 352,310 256,366 256,256" fill="#e8f1f8"/>
</svg>`,

  'stack-angular.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <polygon points="256,52 444,118 414,368 256,460 98,368 68,118" fill="#dd0031"/>
  <polygon points="256,52 444,118 414,368 256,460" fill="#c3002f"/>
  <path d="M256 112 L138 374 L184 374 L208 314 L304 314 L328 374 L374 374 Z M256 186 L288 274 L224 274 Z" fill="#f7f5f0"/>
</svg>`,

  'stack-nx.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect x="64" y="88" width="384" height="336" rx="56" fill="#1e293b"/>
  <path d="M116 356 L116 156 L168 156 L248 286 L248 156 L294 156 L294 356 L244 356 L162 224 L162 356 Z" fill="#38bdf8"/>
  <path d="M316 206 L354 206 L380 250 L406 206 L440 206 L398 278 L442 356 L404 356 L378 308 L350 356 L314 356 L358 278 Z" fill="#e2e8f0"/>
</svg>`,

  'stack-cpp.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <polygon points="256,48 438,152 438,360 256,464 74,360 74,152" fill="#00599c"/>
  <polygon points="256,48 438,152 438,360 256,256" fill="#659ad2"/>
  <polygon points="438,360 256,464 74,360 256,256" fill="#004482"/>
  <path d="M226 164 C172 164 132 204 132 256 C132 308 172 348 226 348 C258 348 284 334 302 310 L268 286 C256 300 242 308 226 308 C194 308 174 286 174 256 C174 226 194 204 226 204 C242 204 256 212 268 226 L302 202 C284 178 258 164 226 164 Z" fill="#ffffff"/>
  <g fill="#ffffff">
    <rect x="316" y="244" width="52" height="20" rx="3"/>
    <rect x="332" y="228" width="20" height="52" rx="3"/>
    <rect x="378" y="244" width="52" height="20" rx="3"/>
    <rect x="394" y="228" width="20" height="52" rx="3"/>
  </g>
</svg>`,

  'stack-docker.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <g fill="#38bdf8">
    <rect x="132" y="206" width="46" height="42" rx="5"/>
    <rect x="184" y="206" width="46" height="42" rx="5"/>
    <rect x="236" y="206" width="46" height="42" rx="5"/>
    <rect x="288" y="206" width="46" height="42" rx="5"/>
    <rect x="184" y="158" width="46" height="42" rx="5"/>
    <rect x="236" y="158" width="46" height="42" rx="5"/>
    <rect x="288" y="158" width="46" height="42" rx="5"/>
    <rect x="236" y="110" width="46" height="42" rx="5"/>
  </g>
  <path d="M72 262 L374 262 C384 236 404 220 426 218 C436 238 434 262 420 278 C444 282 462 276 476 266 C468 302 442 318 408 318 C382 384 312 420 214 420 C124 420 74 366 72 262 Z" fill="#0db7ed"/>
  <path d="M104 334 C156 356 268 358 362 324 C336 376 278 404 210 404 C148 404 114 374 104 334 Z" fill="#7dd3fc"/>
  <circle cx="152" cy="304" r="11" fill="#0f172a"/>
  <circle cx="155" cy="301" r="4" fill="#ffffff"/>
</svg>`,

  'stack-linux.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <!-- Tux coat -->
  <ellipse cx="256" cy="302" rx="122" ry="144" fill="#232731"/>
  <circle cx="256" cy="148" r="78" fill="#232731"/>
  <!-- Flippers -->
  <ellipse cx="128" cy="296" rx="32" ry="86" transform="rotate(18 128 296)" fill="#2d323f"/>
  <ellipse cx="384" cy="296" rx="32" ry="86" transform="rotate(-18 384 296)" fill="#2d323f"/>
  <!-- White belly -->
  <ellipse cx="256" cy="316" rx="82" ry="108" fill="#f5f2eb"/>
  <!-- Eyes -->
  <ellipse cx="232" cy="136" rx="18" ry="24" fill="#ffffff"/>
  <ellipse cx="280" cy="136" rx="18" ry="24" fill="#ffffff"/>
  <circle cx="236" cy="140" r="9" fill="#111318"/>
  <circle cx="276" cy="140" r="9" fill="#111318"/>
  <!-- Amber beak & webbed feet -->
  <polygon points="256,154 218,176 256,198 294,176" fill="#f2a93b"/>
  <ellipse cx="192" cy="442" rx="52" ry="24" transform="rotate(-10 192 442)" fill="#f2a93b"/>
  <ellipse cx="320" cy="442" rx="52" ry="24" transform="rotate(10 320 442)" fill="#f2a93b"/>
</svg>`,
};

buildRoleShield();
buildFocusPrism();
buildExperienceRack();
buildEducationCap();
buildStackWrench();
buildProjectsGithub();
buildStatusTie();
buildLucania();
buildContactAt();

for (const [name, content] of Object.entries(SVGS)) {
  fs.writeFileSync(path.join(OUT_DIR, name), content, 'utf8');
}

console.log(`Generated 9 GLB models and ${Object.keys(SVGS).length} SVG emblems in ${OUT_DIR}`);
