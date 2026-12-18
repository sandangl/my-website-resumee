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
    { pos: [0, 0, -0.11], rot: [0.05, -0.18, 0] },
  );

  // Raised terminal prompt `>_` emblem on front face
  const chev1 = transformed(new THREE.BoxGeometry(0.32, 0.085, 0.12), {
    pos: [-0.14, 0.19, 0.16],
    rot: [0, -0.18, -0.62],
  });
  const chev2 = transformed(new THREE.BoxGeometry(0.32, 0.085, 0.12), {
    pos: [-0.14, -0.02, 0.16],
    rot: [0, -0.18, 0.62],
  });
  const underscore = transformed(new THREE.BoxGeometry(0.28, 0.085, 0.12), {
    pos: [0.22, -0.12, 0.15],
    rot: [0, -0.18, 0],
  });
  const ring = transformed(new THREE.TorusGeometry(0.88, 0.028, 12, 48), {
    rot: [0.35, 0.25, 0],
  });

  writeGlb(
    [
      { name: 'shield_body', geometry: body, color: '#5c7ea8' },
      { name: 'prompt_glyph', geometry: mergeGeometries([chev1, chev2, underscore]), color: '#f4f0e8' },
      { name: 'orbit_ring', geometry: ring, color: '#dca561' },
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
  const board = transformed(new THREE.BoxGeometry(1.48, 0.075, 1.48), {
    pos: [0, 0.32, 0],
    rot: [0.22, 0.68, -0.08],
  });
  const skull = transformed(new THREE.CylinderGeometry(0.46, 0.54, 0.44, 28), {
    pos: [0, 0.02, 0],
    rot: [0.22, 0.68, -0.08],
  });
  const button = transformed(new THREE.SphereGeometry(0.08, 14, 12), {
    pos: [0, 0.38, 0],
    rot: [0.22, 0.68, -0.08],
  });
  const cordTop = transformed(new THREE.CylinderGeometry(0.024, 0.024, 0.68, 10), {
    pos: [0.30, 0.36, 0.16],
    rot: [0.15, 0.1, 1.48],
  });
  const cordDrop = transformed(new THREE.CylinderGeometry(0.026, 0.055, 0.64, 12), {
    pos: [0.62, 0.02, 0.28],
    rot: [0.1, 0, -0.08],
  });

  writeGlb(
    [
      { name: 'cap_board', geometry: board, color: '#7888a0' },
      { name: 'cap_crown', geometry: skull, color: '#3b4252' },
      { name: 'laurel_tassel', geometry: mergeGeometries([button, cordTop, cordDrop]), color: '#e6b450' },
    ],
    'education-cap.glb',
  );
}

/* ---------------- 5. Stack (Left Row Field): 3D Floating Architecture Layers ---------------- */
function buildStackLayers() {
  const layers = [0.54, 0.0, -0.54].map((y, idx) =>
    transformed(new THREE.BoxGeometry(1.24 - idx * 0.06, 0.13, 1.24 - idx * 0.06), {
      pos: [0, y, 0],
      rot: [0.26, 0.78, 0],
    }),
  );

  const bus = [];
  for (const [px, pz] of [
    [-0.42, -0.42],
    [0.42, -0.42],
    [-0.42, 0.42],
    [0.42, 0.42],
  ]) {
    bus.push(
      transformed(new THREE.CylinderGeometry(0.036, 0.036, 1.12, 12), {
        pos: [px * 0.85, 0, pz * 0.85],
        rot: [0.26, 0.78, 0],
      }),
    );
  }
  const core = transformed(new THREE.OctahedronGeometry(0.22, 0), {
    pos: [0, 0.0, 0],
    rot: [0.26, 0.78, 0],
  });

  writeGlb(
    [
      { name: 'top_layer', geometry: layers[0], color: '#f0ece1' },
      { name: 'mid_layer', geometry: layers[1], color: '#7fb4ca' },
      { name: 'base_layer', geometry: layers[2], color: '#526075' },
      { name: 'bus_pillars', geometry: mergeGeometries([...bus, core]), color: '#dca561' },
    ],
    'stack-layers.glb',
  );
}

/* ---------------- 6. Projects: 3D Ray-Tracer Sphere, Pedestal & Light Orbit ---------------- */
function buildProjectsRaytracer() {
  const mainSphere = transformed(new THREE.SphereGeometry(0.50, 36, 28), { pos: [-0.1, 0.14, 0.05] });
  const lightMoon = transformed(new THREE.SphereGeometry(0.18, 22, 18), { pos: [0.62, 0.56, 0.34] });
  const floorGrid = transformed(new THREE.BoxGeometry(1.56, 0.08, 1.24), {
    pos: [0, -0.58, 0],
    rot: [0.16, -0.32, 0],
  });
  const ray1 = transformed(new THREE.CylinderGeometry(0.02, 0.02, 1.25, 10), {
    pos: [0.28, 0.36, 0.2],
    rot: [0.2, 0.2, -0.98],
  });
  const ray2 = transformed(new THREE.CylinderGeometry(0.02, 0.02, 1.05, 10), {
    pos: [-0.46, -0.18, 0.18],
    rot: [-0.15, 0.1, 0.85],
  });

  writeGlb(
    [
      { name: 'traced_sphere', geometry: mainSphere, color: '#8cc4dc' },
      { name: 'area_light', geometry: mergeGeometries([lightMoon, ray1, ray2]), color: '#f6e8b1' },
      { name: 'bvh_plane', geometry: floorGrid, color: '#3b4454' },
    ],
    'projects-raytracer.glb',
  );
}

/* ---------------- 7. Status: 3D Armored Security Padlock ---------------- */
function buildStatusPadlock() {
  const body = transformed(new THREE.BoxGeometry(0.98, 0.84, 0.44), {
    pos: [0, -0.26, 0],
    rot: [0.08, -0.28, 0],
  });
  const shackleArch = transformed(new THREE.TorusGeometry(0.32, 0.085, 16, 36, Math.PI), {
    pos: [0, 0.34, 0],
    rot: [0.08, -0.28, 0],
  });
  const legL = transformed(new THREE.CylinderGeometry(0.085, 0.085, 0.32, 14), {
    pos: [-0.30, 0.20, 0.09],
    rot: [0.08, -0.28, 0],
  });
  const legR = transformed(new THREE.CylinderGeometry(0.085, 0.085, 0.32, 14), {
    pos: [0.30, 0.20, -0.09],
    rot: [0.08, -0.28, 0],
  });
  const keyholeTop = transformed(new THREE.SphereGeometry(0.11, 16, 14), {
    pos: [0.06, -0.20, 0.23],
    rot: [0.08, -0.28, 0],
  });
  const keyholeSlot = transformed(new THREE.BoxGeometry(0.09, 0.24, 0.08), {
    pos: [0.06, -0.34, 0.23],
    rot: [0.08, -0.28, 0],
  });

  writeGlb(
    [
      { name: 'lock_body', geometry: body, color: '#6c9c78' },
      { name: 'lock_shackle', geometry: mergeGeometries([shackleArch, legL, legR]), color: '#e6dfd3' },
      { name: 'lock_keyhole', geometry: mergeGeometries([keyholeTop, keyholeSlot]), color: '#1b1d24' },
    ],
    'status-padlock.glb',
  );
}

/* ---------------- 8. Contact: 3D Sculpted Mail Envelope & Signal ---------------- */
function buildContactEnvelope() {
  const base = transformed(new THREE.BoxGeometry(1.42, 0.92, 0.22), {
    pos: [0, -0.06, 0],
    rot: [0.12, -0.24, 0.04],
  });
  const flapL = transformed(new THREE.BoxGeometry(0.86, 0.07, 0.25), {
    pos: [-0.32, 0.14, 0.05],
    rot: [0.12, -0.24, -0.56],
  });
  const flapR = transformed(new THREE.BoxGeometry(0.86, 0.07, 0.25), {
    pos: [0.32, 0.14, -0.05],
    rot: [0.12, -0.24, 0.62],
  });
  const seal = transformed(new THREE.OctahedronGeometry(0.16, 1), {
    pos: [0.02, -0.06, 0.16],
  });

  writeGlb(
    [
      { name: 'env_card', geometry: base, color: '#7ea2be' },
      { name: 'env_folds', geometry: mergeGeometries([flapL, flapR]), color: '#f0ebe1' },
      { name: 'env_seal', geometry: seal, color: '#dca561' },
    ],
    'contact-envelope.glb',
  );
}

/* ---------------- 9. Authored Multi-Tone SVGs (Location Photo Relief + 7 Stack Sub-Voices) ---------------- */
const SVGS = {
  'location-potenza.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2c3e58"/>
      <stop offset="62%" stop-color="#5d7a99"/>
      <stop offset="100%" stop-color="#d8a668"/>
    </linearGradient>
    <linearGradient id="ridge1" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#879ab0"/>
      <stop offset="100%" stop-color="#48586e"/>
    </linearGradient>
    <linearGradient id="ridge2" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#56697f"/>
      <stop offset="100%" stop-color="#27313f"/>
    </linearGradient>
  </defs>
  <rect x="24" y="24" width="464" height="464" rx="56" fill="url(#sky)"/>
  <circle cx="366" cy="146" r="52" fill="#f7e3af"/>
  <path d="M24 338 L128 232 L226 286 L342 198 L488 312 L488 488 L24 488 Z" fill="url(#ridge1)"/>
  <path d="M24 392 L166 276 L266 322 L384 264 L488 358 L488 488 L24 488 Z" fill="url(#ridge2)"/>
  <!-- Hilltop Potenza skyline blocks -->
  <g fill="#ebd9b8">
    <rect x="144" y="248" width="22" height="34" rx="2"/>
    <rect x="170" y="236" width="28" height="46" rx="2"/>
    <rect x="202" y="252" width="20" height="32" rx="2"/>
    <polygon points="184,214 168,236 200,236"/>
  </g>
  <!-- Location Pin Beacon -->
  <path d="M256 96 C214 96 182 128 182 170 C182 224 256 304 256 304 C256 304 330 224 330 170 C330 128 298 96 256 96 Z" fill="#e46876"/>
  <circle cx="256" cy="168" r="30" fill="#fbf6ec"/>
</svg>`,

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
buildStackLayers();
buildProjectsRaytracer();
buildStatusPadlock();
buildContactEnvelope();

for (const [name, content] of Object.entries(SVGS)) {
  fs.writeFileSync(path.join(OUT_DIR, name), content, 'utf8');
}

console.log(`Generated 8 GLB models and ${Object.keys(SVGS).length} SVG emblems in ${OUT_DIR}`);
