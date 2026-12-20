import * as THREE from 'three';
import type { TerminalTheme } from '../config/themes';
import type { HeadPointCloudData } from './headGeometry';
import type { MediaPointCloudData } from './mediaCloud';

/** Seconds for a hover dust-burst morph (explode -> recombine). */
const MORPH_SECONDS = 1.05;

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aNormal;
  attribute vec3 aRandom;
  attribute float aIsAmbient;
  attribute float aPart;
  attribute float aLuma;
  attribute float aEye;
  // Hover-morph: previous resting position (resampled to this cloud's count) and per-dot RGB
  attribute vec3 aFrom;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uStageScale;
  uniform float uCoalesce;
  uniform float uPulse;
  uniform float uReducedMotion;
  uniform float uPhotoMode;
  uniform float uIsRelief;
  uniform float uIsLight;
  uniform vec3 uHoverPos;
  uniform float uHoverStrength;
  uniform float uDepthPass;
  uniform float uDepthBias;
  uniform float uOccluderScale;
  uniform float uMorph;
  uniform float uRgb;
  uniform float uNoBust;
  uniform float uBlink;

  varying float vShade;
  varying float vRim;
  varying float vMist;
  varying float vDepth;
  varying float vAlpha;
  varying float vPart;
  varying float vLuma;
  varying float vEye;
  varying vec3 vColor;

  // Compact 3D simplex-inspired periodic curl field (zero texture lookups)
  vec3 curlField(vec3 p, float t) {
    float x = sin(p.y * 2.7 + t * 0.75) * cos(p.z * 2.3 - t * 0.55)
            + 0.45 * sin(p.z * 4.8 + t * 1.15);
    float y = sin(p.z * 2.5 - t * 0.65) * cos(p.x * 2.9 + t * 0.5)
            + 0.45 * cos(p.x * 4.4 - t * 0.95) + 0.35;
    float z = sin(p.x * 2.4 + t * 0.6) * cos(p.y * 2.6 + t * 0.7)
            + 0.45 * sin(p.y * 4.2 + t * 1.05);
    return vec3(x, y, z);
  }

  void main() {
    float phase = aRandom.x;
    float mistAffinity = aRandom.y;
    float sizeScale = aRandom.z;

    // Hover morph: dots burst out of the previous shape into curl-noise dust and settle into this one
    float morphE = 1.0 - pow(1.0 - clamp(uMorph, 0.0, 1.0), 3.0);
    float morphMist = sin(clamp(uMorph, 0.0, 1.0) * 3.14159) * (1.0 - uReducedMotion);
    vec3 pos = mix(aFrom, position, morphE);
    pos += curlField(position * 1.3 + aFrom * 0.7 + phase * 6.2831, uTime * 0.9) * morphMist * (0.62 + mistAffinity * 0.5);
    vec3 norm = normalize(aNormal);

    // Flatten Z only for 2.5D depth relief (keep full 360° 3D volume on textured skeletal head & low-poly!)
    pos.z *= mix(1.0, 0.36, uIsRelief);

    float motionMul = 1.0 - uReducedMotion;

    // 1. Load coalescence from atmospheric mist
    float stagger = clamp((uCoalesce - phase * 0.34) / 0.66, 0.0, 1.0);
    // Exponential ease-out
    float assembled = 1.0 - pow(1.0 - stagger, 3.0);
    float entryMist = (1.0 - assembled) * motionMul;
    vec3 entryDrift = curlField(position * 1.4 + phase * 6.2831, uTime * 0.5) * (0.48 + mistAffinity * 0.36);
    pos += entryDrift * entryMist;

    // 2. Continuous alive mist cycle on edges, crown, base, and ambient wisps
    float cycle = sin(uTime * (0.48 + phase * 0.42) + phase * 6.28318);
    float mistWave = smoothstep(0.42, 1.0, cycle) * mistAffinity;
    float ambientCycle = 0.5 + 0.5 * sin(uTime * (0.55 + phase * 0.5) + phase * 12.56);
    float localMist = mix(mistWave * 0.48, 0.42 + ambientCycle * 0.58, aIsAmbient) * motionMul;

    vec3 curl = curlField(pos * 1.65 + vec3(0.0, -uTime * 0.12, phase * 3.1), uTime * 0.65);
    pos += (curl * 0.12 + norm * 0.04) * localMist;

    // Subtle organic breathing on bust base & crown
    float raw = 0.5 + 0.5 * sin(uTime * 1.4);
    float breath = smoothstep(0.0, 1.0, raw);
    float chestMask = smoothstep(0.05, -0.75, position.y);
    pos += (norm * 0.018 + vec3(0.0, 0.014, 0.0)) * breath * chestMask * motionMul;

    // Blinking
    float isHairV = step(0.5, aPart) * step(aPart, 1.5);
    float eyeMask = aEye * (1.0 - uReducedMotion);
    float isLash = isHairV * step(0.055, aLuma) * (1.0 - step(0.14, aLuma)) * eyeMask;
    float isEyeInterior = eyeMask * (1.0 - isLash);
    pos.y = mix(pos.y, 0.145, uBlink * isLash);


    // 3. Cursor hover ripple / parting into swirling mist
    float hoverEffect = 0.0;
    if (uHoverStrength > 0.001 && motionMul > 0.5) {
      vec3 toDot = pos - uHoverPos;
      // Emphasize XY distance from cursor ray while keeping Z gentle
      float dist = length(vec3(toDot.xy, toDot.z * 0.55));
      float radius = 0.44;
      float influence = smoothstep(radius, 0.0, dist) * uHoverStrength;
      hoverEffect = influence;
      vec3 pushDir = normalize(toDot + vec3(0.0001, 0.0001, 0.18));
      vec3 swirl = cross(vec3(0.0, 0.0, 1.0), pushDir) * 0.42;
      pos += (pushDir * 0.22 + swirl * 0.14 + curl * 0.12) * influence;
    }

    // 4. Click / command dissolve-and-recombine wave traveling bottom-to-top
    float pulseMist = 0.0;
    if (uPulse > 0.001 && motionMul > 0.5) {
      float wavePos = mix(-1.3, 1.3, 1.0 - uPulse);
      float band = exp(-pow((position.y - wavePos) * 2.2, 2.0));
      float env = sin(uPulse * 3.14159);
      pulseMist = clamp((band * 0.72 + 0.3) * env, 0.0, 1.0);
      pos += (curl * 0.36 + norm * 0.22) * pulseMist * (0.58 + mistAffinity * 0.6);
    }

    float totalMist = clamp(entryMist + localMist * 0.8 + hoverEffect * 0.9 + pulseMist + morphMist, 0.0, 1.0);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // Softly dissolve any stray mist particles approaching the viewport border (no hard box clip)
    vec2 ndc = gl_Position.xy / max(gl_Position.w, 0.0001);
    float borderFade = smoothstep(0.98, 0.76, max(abs(ndc.x), abs(ndc.y)));

    // View-space sculptural lighting so facial facets read crisply in dots
    vec3 viewNorm = normalize(normalMatrix * norm);
    vec3 viewDir = normalize(-mvPosition.xyz);
    vec3 keyLight = normalize(vec3(0.52, 0.56, 0.78));
    vec3 fillLight = normalize(vec3(-0.72, -0.14, 0.42));

    float ndv = dot(viewNorm, viewDir);
    float ndlKey = max(dot(viewNorm, keyLight), 0.0);
    float ndlFill = max(dot(viewNorm, fillLight), 0.0) * 0.24;
    float rim = pow(1.0 - max(ndv, 0.0), 2.4);

    // Attenuate back-facing dots in 3D mesh mode so back-of-head never bleeds through front facets!
    float frontCull = smoothstep(-0.22, 0.22, ndv);

    vShade = clamp(0.08 + pow(ndlKey, 1.25) * 0.92 + ndlFill, 0.0, 1.0);
    vRim = rim;
    vMist = totalMist;
    vDepth = clamp((-mvPosition.z - 2.4) / 2.2, 0.0, 1.0);
    vPart = aPart;
    vLuma = aLuma;
    vEye = eyeMask;
    vColor = aColor;

    // Base alpha: crisp sculpted dots on front planes, soft vapor fade on mist/back/bust bottom
    float bustBaseFade = mix(smoothstep(-1.05, -0.74, position.y), 1.0, uNoBust);
    float isHair = step(0.5, aPart) * step(aPart, 1.5);
    float isGlasses = step(1.5, aPart) * step(aPart, 2.5);
    float isCollar = step(2.5, aPart) * step(aPart, 3.5);
    float isWireEdge = step(3.5, aPart);

    // Sculpted low-poly / external mesh mode (back-face culled except glasses & silhouette rim)
    float isPupil = isHair * (1.0 - step(0.055, aLuma));
    float isBrowOrSmile = isHair * step(0.055, aLuma) * (1.0 - step(0.14, aLuma));
    float isIris = isHair * step(0.30, aLuma) * (1.0 - step(0.55, aLuma));
    float isScleraOrCatch = isWireEdge * step(0.90, aLuma);
    float collarTone = clamp((aLuma - 0.16) / 0.48, 0.0, 1.0);

    float meshCull = mix(mix(0.06, 1.0, frontCull), 1.0, isGlasses);
    float darkSkinAlpha = mix(0.28, 0.96, vShade * 0.88 + rim * 0.30);
    float lightSkinAlpha = mix(0.18, 0.58, (1.0 - vShade * 0.62) + rim * 0.34);
    float meshAlpha = mix(darkSkinAlpha, lightSkinAlpha, uIsLight) * bustBaseFade * meshCull;
    float skinAlpha = meshAlpha;


    // Hair curls + crisp Mii brows / lashes / pupils / irises / smile
    float hairBaseAlpha = mix(0.76 + rim * 0.24, 0.82, uIsLight);
    meshAlpha *= mix(1.0, hairBaseAlpha, isHair);
    // On dark themes, keep pupil an almost-empty dark void so catchlight gleams inside; on light themes, deep ink
    meshAlpha = mix(meshAlpha, mix(0.12, 0.98, uIsLight) * bustBaseFade * meshCull, isPupil);
    meshAlpha = mix(meshAlpha, mix(0.94, 0.96, uIsLight) * bustBaseFade * meshCull, isBrowOrSmile);
    meshAlpha = mix(meshAlpha, mix(0.90, 0.78, uIsLight) * bustBaseFade * meshCull, isIris);

    meshAlpha = mix(meshAlpha, 0.96, isGlasses);

    // Separate matte-black shirt, charcoal blazer & raised notched lapels cleanly
    float darkCollarMul = mix(0.46, 0.82, collarTone);
    float lightCollarMul = mix(1.38, 0.85, collarTone);
    meshAlpha *= mix(1.0, mix(darkCollarMul, lightCollarMul, uIsLight), isCollar);

    // Wireframe-edge dots (low-poly) + bright Mii eye sclera & catchlights
    float wireAlpha = clamp(0.45 + vShade * 0.55, 0.0, 0.98) * bustBaseFade * meshCull;
    float scleraAlpha = mix(0.97, 0.06, uIsLight) * bustBaseFade * meshCull;
    meshAlpha = mix(meshAlpha, mix(wireAlpha, scleraAlpha, isScleraOrCatch), isWireEdge);
    meshAlpha = mix(meshAlpha, skinAlpha, uBlink * isEyeInterior);

    // Photographic luminance mode (2.5D depth relief or 360° photo-textured skeletal head)
    float photoTone = mix(aLuma, 1.0 - aLuma, uIsLight);
    // Back-face cull on 360° textured head so back-of-skull never bleeds through front face!
    float photoCull = mix(mix(0.04, 1.0, frontCull), 1.0, uIsRelief);
    float photoAlpha = mix(0.08, 0.98, smoothstep(0.06, 0.88, photoTone)) * photoCull;
    photoAlpha = max(photoAlpha, isHair * (0.20 + rim * 0.36) * (1.0 - uIsLight) * photoCull);
    photoAlpha *= mix(0.84, 1.08, vShade);

    float surfaceAlpha = mix(meshAlpha, photoAlpha, uPhotoMode);
    // True-RGB media (hover models & photos): opacity from lighting only, so dark ink stays visible
    surfaceAlpha = mix(surfaceAlpha, mix(0.62, 0.98, vShade * 0.7 + rim * 0.3) * mix(mix(0.1, 1.0, frontCull), 1.0, uIsRelief), uRgb);

    float ambientAlpha = (0.12 + 0.22 * (1.0 - ambientCycle)) * mix(bustBaseFade, 1.0, uPhotoMode);
    vAlpha = mix(surfaceAlpha, ambientAlpha, aIsAmbient) * (1.0 - entryMist * 0.65) * borderFade;
    vAlpha *= mix(1.0, 0.48, clamp(hoverEffect * 0.7 + pulseMist * 0.65, 0.0, 1.0));

    // Tiny crisp dots that subtly soften/expand when dispersing into mist
    float meshSize = mix(1.55, 2.65, vShade * 0.70 + rim * 0.30) * sizeScale * uStageScale;
    meshSize = mix(meshSize, 1.72 * uStageScale, isGlasses);
    meshSize = mix(meshSize, 1.95 * uStageScale, isWireEdge);

    // Tight, photographic micro-stipple dots in portrait mode
    float photoSize = mix(1.22, 2.25, smoothstep(0.08, 0.92, photoTone)) * sizeScale * uStageScale;
    float baseSize = mix(meshSize, photoSize, uPhotoMode);

    float mistExpand = mix(1.0, 1.65, totalMist);
    float ambientSize = mix(1.0, 1.22, aIsAmbient);
    float perspectiveScale = 3.85 / max(-mvPosition.z, 1.0);

    gl_PointSize = clamp(baseSize * mistExpand * ambientSize * perspectiveScale * uPixelRatio, 1.0, 11.0);

    // Depth-only occluder pass: fat opaque discs pushed slightly away from the camera fill the gaps
    // between dots so anything behind the visible surface (back of head, skin under hair, neck behind
    // the jaw...) fails the depth test in the main pass instead of showing through.
    if (uDepthPass > 0.5) {
      float solid = step(0.04, ndv)
        * (1.0 - aIsAmbient)
        * (1.0 - isGlasses)
        * (1.0 - step(0.35, totalMist))
        * step(0.18, vAlpha);
      vec4 occ = mvPosition;
      occ.z -= uDepthBias;
      gl_Position = projectionMatrix * occ;
      gl_PointSize = clamp(baseSize * perspectiveScale * uPixelRatio * uOccluderScale, 2.0, 30.0);
      if (solid < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColorCore;
  uniform vec3 uColorHighlight;
  uniform vec3 uColorMist;
  uniform vec3 uColorRim;
  uniform float uIsLight;
  uniform float uPhotoMode;
  uniform float uRgb;
  uniform float uDepthPass;
  uniform float uBlink;

  varying float vShade;
  varying float vRim;
  varying float vMist;
  varying float vDepth;
  varying float vAlpha;
  varying float vPart;
  varying float vLuma;
  varying float vEye;
  varying vec3 vColor;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float dist = length(uv);
    if (dist > 0.5) discard;
    if (uDepthPass > 0.5) {
      gl_FragColor = vec4(0.0);
      return;
    }

    // Crisp dot edge when assembled; softer hazy vapor disc when in mist state
    float edgeSoftness = mix(0.16, 0.44, vMist);
    float circle = 1.0 - smoothstep(0.5 - edgeSoftness, 0.5, dist);

    float isHair = step(0.5, vPart) * step(vPart, 1.5);
    float isGlasses = step(1.5, vPart) * step(vPart, 2.5);
    float isCollar = step(2.5, vPart) * step(vPart, 3.5);
    float isWireEdge = step(3.5, vPart);

    // 1. Sculpted 3D low-poly & multi-material GLB Mii shading
    float isPupil = isHair * (1.0 - step(0.055, vLuma));
    float isBrowOrSmile = isHair * step(0.055, vLuma) * (1.0 - step(0.14, vLuma));
    float isIris = isHair * step(0.30, vLuma) * (1.0 - step(0.55, vLuma));
    float isScleraOrCatch = isWireEdge * step(0.90, vLuma);
    float collarTone = clamp((vLuma - 0.16) / 0.48, 0.0, 1.0);

    vec3 meshColor = mix(uColorCore * 0.82, uColorHighlight, smoothstep(0.25, 0.92, vShade));
    meshColor = mix(meshColor, uColorRim, vRim * 0.34);

    vec3 skinColor = meshColor;

    vec3 hairDark = mix(uColorCore * 0.32, uColorHighlight, uIsLight);
    vec3 hairLit = mix(mix(uColorMist, uColorCore, 0.52), mix(uColorCore, uColorMist, 0.28), uIsLight);
    vec3 hairTone = mix(hairDark, hairLit, vShade * 0.58 + vRim * 0.44);
    meshColor = mix(meshColor, hairTone, isHair);

    // Rich mid-tone accented iris ring & distinct palette-accented brows / lashes / smile
    vec3 irisTone = mix(
      mix(uColorCore * 0.52, uColorRim, 0.58),
      mix(uColorCore, uColorRim, 0.52),
      uIsLight
    );
    meshColor = mix(meshColor, irisTone, isIris);

    vec3 browSmileDarkTheme = mix(uColorCore * 0.16, uColorRim * 0.22, 0.28);
    meshColor = mix(meshColor, mix(browSmileDarkTheme, uColorHighlight, uIsLight), isBrowOrSmile);
    meshColor = mix(meshColor, mix(uColorCore * 0.10, uColorHighlight, uIsLight), isPupil);

    vec3 glassTone = mix(
      mix(uColorRim, uColorHighlight, 0.28 + vRim * 0.32),
      mix(uColorHighlight, uColorRim, 0.36),
      uIsLight
    );
    meshColor = mix(meshColor, glassTone, isGlasses);

    // Distinct shirt (dark), charcoal blazer (mid), and notched lapels / buttons (accented)
    vec3 shirtTone = mix(uColorCore * 0.25, uColorHighlight, uIsLight);
    vec3 blazerTone = mix(mix(uColorCore * 0.54, uColorMist, 0.24), uColorCore, uIsLight);
    vec3 lapelTone = mix(mix(uColorCore * 0.72, uColorRim, 0.26), mix(uColorCore, uColorMist, 0.35), uIsLight);
    vec3 clothingTone = mix(shirtTone, blazerTone, smoothstep(0.0, 0.62, collarTone));
    clothingTone = mix(clothingTone, lapelTone, smoothstep(0.62, 1.0, collarTone));
    meshColor = mix(meshColor, clothingTone, isCollar);

    // Low-poly wireframe ridge catchlight + bright Mii white sclera & pupil catchlights
    vec3 wireTone = mix(uColorHighlight, uColorRim, 0.28);
    meshColor = mix(meshColor, wireTone, isWireEdge * (1.0 - isScleraOrCatch) * 0.65);
    meshColor = mix(meshColor, mix(uColorHighlight, uColorCore, uIsLight), isScleraOrCatch);

    float isLashF = isBrowOrSmile * vEye;
    float isEyeInteriorF = vEye * (1.0 - isLashF);
    meshColor = mix(meshColor, skinColor, uBlink * isEyeInteriorF);

    // 2. Photographic neural-depth portrait shading mapped onto active terminal palette
    float pTone = mix(vLuma, 1.0 - vLuma, uIsLight);
    vec3 photoColor = mix(uColorCore * 0.78, uColorCore, smoothstep(0.15, 0.55, pTone));
    photoColor = mix(photoColor, uColorHighlight, smoothstep(0.55, 0.92, pTone));
    // Subtle warm accent rim & cool-mist curl highlights
    photoColor = mix(photoColor, uColorRim, vRim * 0.26 * (1.0 - isHair));
    photoColor = mix(photoColor, mix(uColorMist, uColorCore, 0.42), isHair * 0.58 * (1.0 - uIsLight));

    vec3 litColor = mix(meshColor, photoColor, uPhotoMode);
    litColor = mix(litColor, vColor * mix(0.74, 1.14, vShade), uRgb);
    vec3 finalColor = mix(litColor, uColorMist, clamp(vMist * 0.85, 0.0, 1.0));

    // Gentle atmospheric depth attenuation
    float depthFade = mix(1.0, 0.68, vDepth);
    float alpha = circle * vAlpha * depthFade;
    if (alpha < 0.015) discard;

    gl_FragColor = vec4(finalColor, alpha);
  }
`;

export class DotHeadCanvas {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private group: THREE.Group;
  private points: THREE.Points | null = null;
  private occluder: THREE.Points | null = null;
  private material: THREE.ShaderMaterial;
  private depthMaterial: THREE.ShaderMaterial;

  private rafId = 0;
  private disposed = false;
  private isVisible = true;
  private reducedMotion = false;
  private startTime = performance.now();
  private lastFrameTime = performance.now();
  private coalesceStart = performance.now();

  // Gaze spring state
  private targetYaw = 0;
  private targetPitch = 0;
  private currentYaw = 0;
  private currentPitch = 0;
  private targetShiftX = 0;
  private targetShiftY = 0;
  private currentShiftX = 0;
  private currentShiftY = 0;

  // Local hover raycast state
  private hoverLocal = new THREE.Vector3(0, 0, 10);
  private hoverStrength = 0;
  private targetHoverStrength = 0;
  private raycaster = new THREE.Raycaster();
  private hoverPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.35);
  private pointerNdc = new THREE.Vector2();
  private hitPoint = new THREE.Vector3();

  // Coalescence & dissolve pulse state
  private coalesce = 0;
  private pulse = 0;
  private blink = 0;
  private isPhotoRelief = false;

  // Hover-morph state (head <-> neofetch media)
  private baseCloud: MediaPointCloudData | null = null;
  private shownCloud: MediaPointCloudData | null = null;
  private shownFrom: Float32Array | null = null;
  private morph = 1;
  private pendingMaterial: (() => void) | null = null;
  private mediaActive = false;

  // Window & pointer presence state
  private pointerinWindow = false;

  // Gaze and Blinking timers
  private nextIdlePulseAt = 8;
  private nextWanderAt = 15;
  private nextBlinkAt = 4;
  private nextOpenAt = 0;
  private blinkTarget = 0;
  private pendingDoubleBlink = false;
  private streakWanderCount = 0;

  private resizeObserver: ResizeObserver;
  private intersectionObserver: IntersectionObserver;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerLeaveBound: () => void;
  private onPointerLeaveWindow: () => void;
  private onClickBound: () => void;
  private onBlur: () => void;

  public sourceLabel = '';

  constructor(container: HTMLElement, cloud: HeadPointCloudData, theme: TerminalTheme) {
    this.container = container;
    this.sourceLabel = cloud.sourceLabel;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.coalesce = this.reducedMotion ? 1 : 0;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
    this.camera.position.set(0, -0.06, 4.18);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.domElement.className = 'dothead-webgl';
    this.renderer.domElement.setAttribute(
      'aria-label',
      'Interactive 3D point-cloud head that follows your cursor and disperses into mist on click',
    );
    this.container.appendChild(this.renderer.domElement);

    this.group = new THREE.Group();
    this.scene.add(this.group);

    const uniforms = {
      uDepthPass: { value: 0 },
      uDepthBias: { value: 0.05 },
      uOccluderScale: { value: 2.6 },
      uTime: { value: 0 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uStageScale: { value: 1.0 },
      uCoalesce: { value: this.coalesce },
      uPulse: { value: 0 },
      uReducedMotion: { value: this.reducedMotion ? 1 : 0 },
      uPhotoMode: { value: cloud.usePhotoTexture ? 1.0 : 0.0 },
      uIsRelief: { value: cloud.isPhotoRelief ? 1.0 : 0.0 },
      uHoverPos: { value: new THREE.Vector3(0, 0, 10) },
      uHoverStrength: { value: 0 },
      uMorph: { value: 1 },
      uRgb: { value: 0 },
      uNoBust: { value: 0 },
      uBlink: { value: 0 },
      uColorCore: { value: new THREE.Color(theme.dots.core) },
      uColorHighlight: { value: new THREE.Color(theme.dots.highlight) },
      uColorMist: { value: new THREE.Color(theme.dots.mist) },
      uColorRim: { value: new THREE.Color(theme.dots.rim) },
      uIsLight: { value: theme.dots.isLight ? 1.0 : 0.0 },
    };

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms,
    });

    // Depth-only occluder: same dots, fatter and nudged away from the camera, so the main pass
    // can't show anything that sits behind the visible surface of the head/bust.
    this.depthMaterial = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: false,
      colorWrite: false,
      depthTest: true,
      depthWrite: true,
      uniforms: { ...uniforms, uDepthPass: { value: 1 } },
    });

    this.setPointCloud(cloud, false);
    this.resize();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);

    this.intersectionObserver = new IntersectionObserver(
      (entries) => {
        this.isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.02 },
    );
    this.intersectionObserver.observe(this.container);

    this.onPointerMoveBound = (e) => this.handlePointerMove(e);
    this.onPointerLeaveBound = () => {
      this.targetHoverStrength = 0;
    };
    this.onPointerLeaveWindow = () => {
      this.pointerinWindow = false;
    };
    this.onClickBound = () => this.triggerPulse();
    this.onBlur = () => {
      this.pointerinWindow = false;
      this.setGazeFromNormalized(0, 0);
    };

    window.addEventListener('pointermove', this.onPointerMoveBound, { passive: true });
    document.documentElement.addEventListener('pointerleave', this.onPointerLeaveWindow, { passive: true });
    window.addEventListener('blur', this.onBlur, { passive: true });

    this.container.addEventListener('pointerleave', this.onPointerLeaveBound);
    this.container.addEventListener('click', this.onClickBound);

    this.tick();
  }

  public setPointCloud(cloud: HeadPointCloudData, withRecombine = true): void {
    // A real head swap (boot, `head <mode>`, drag-and-drop) becomes the new resting head
    this.baseCloud = cloud as MediaPointCloudData;
    this.mediaActive = false;
    this.pendingMaterial = null;
    this.sourceLabel = cloud.sourceLabel;
    this.applyCloud(cloud as MediaPointCloudData, false);

    if (withRecombine && !this.reducedMotion) {
      this.coalesce = 0;
      this.coalesceStart = performance.now();
    }
  }

  /** Hover-in: dust-burst from whatever is shown now and recombine into a neofetch model/photo. */
  public showMedia(cloud: MediaPointCloudData): void {
    this.mediaActive = true;
    this.sourceLabel = cloud.sourceLabel;
    this.applyCloud(cloud, true);
  }

  /** Hover-out: dust-burst back into the current head model. */
  public restoreBase(): void {
    if (!this.mediaActive || !this.baseCloud) return;
    this.mediaActive = false;
    this.sourceLabel = this.baseCloud.sourceLabel;
    this.applyCloud(this.baseCloud, true);
  }

  public isShowingMedia(): boolean {
    return this.mediaActive;
  }

  private applyCloud(cloud: MediaPointCloudData, animate: boolean): void {
    const n = cloud.count;
    const doMorph = animate && !this.reducedMotion && this.shownCloud !== null && this.points !== null;

    let from: Float32Array = cloud.positions;
    if (doMorph && this.shownCloud) {
      // Sample where each dot of the outgoing cloud is right now (supports retargeting mid-burst)
      const prev = this.shownCloud;
      const prevFrom = this.shownFrom;
      const e = 1 - Math.pow(1 - Math.min(1, this.morph), 3);
      const prevCount = prev.count;
      from = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const j = Math.min(prevCount - 1, Math.floor((i * prevCount) / n)) * 3;
        const ax = prevFrom ? prevFrom[j] : prev.positions[j];
        const ay = prevFrom ? prevFrom[j + 1] : prev.positions[j + 1];
        const az = prevFrom ? prevFrom[j + 2] : prev.positions[j + 2];
        const k = i * 3;
        from[k] = ax + (prev.positions[j] - ax) * e;
        from[k + 1] = ay + (prev.positions[j + 1] - ay) * e;
        from[k + 2] = az + (prev.positions[j + 2] - az) * e;
      }
    }

    if (this.points) {
      this.group.remove(this.points);
      this.points.geometry.dispose();
    }
    if (this.occluder) this.group.remove(this.occluder);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(cloud.positions, 3));
    geometry.setAttribute('aFrom', new THREE.BufferAttribute(from, 3));
    geometry.setAttribute('aNormal', new THREE.BufferAttribute(cloud.normals, 3));
    geometry.setAttribute('aRandom', new THREE.BufferAttribute(cloud.randoms, 3));
    geometry.setAttribute('aIsAmbient', new THREE.BufferAttribute(cloud.isAmbient, 1));
    geometry.setAttribute('aPart', new THREE.BufferAttribute(cloud.part, 1));
    geometry.setAttribute('aLuma', new THREE.BufferAttribute(cloud.luma, 1));
    geometry.setAttribute('aEye', new THREE.BufferAttribute(cloud.eye ?? new Float32Array(n), 1));
    geometry.setAttribute(
      'aColor',
      new THREE.BufferAttribute(cloud.colors ?? new Float32Array(n * 3), 3),
    );

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 1;
    this.occluder = new THREE.Points(geometry, this.depthMaterial);
    this.occluder.frustumCulled = false;
    this.occluder.renderOrder = 0;
    this.group.add(this.occluder, this.points);
    this.shownCloud = cloud;
    this.shownFrom = from;

    const applyMaterial = (): void => {
      this.isPhotoRelief = cloud.isPhotoRelief;
      this.material.uniforms.uPhotoMode.value = cloud.usePhotoTexture ? 1.0 : 0.0;
      this.material.uniforms.uIsRelief.value = cloud.isPhotoRelief ? 1.0 : 0.0;
      this.material.uniforms.uRgb.value = cloud.useRgbColor ? 1.0 : 0.0;
      this.material.uniforms.uNoBust.value = cloud.disableBustFade ? 1.0 : 0.0;
    };

    if (doMorph) {
      this.morph = 0;
      this.coalesce = 1;
      this.pendingMaterial = applyMaterial;
    } else {
      this.morph = 1;
      this.pendingMaterial = null;
      applyMaterial();
    }
  }

  public setTheme(theme: TerminalTheme): void {
    this.material.uniforms.uColorCore.value.set(theme.dots.core);
    this.material.uniforms.uColorHighlight.value.set(theme.dots.highlight);
    this.material.uniforms.uColorMist.value.set(theme.dots.mist);
    this.material.uniforms.uColorRim.value.set(theme.dots.rim);
    this.material.uniforms.uIsLight.value = theme.dots.isLight ? 1.0 : 0.0;
  }

  public triggerPulse(): void {
    if (this.reducedMotion) return;
    this.pulse = 1.0;
  }

  private resize(): void {
    if (this.disposed) return;
    const width = Math.max(160, this.container.clientWidth);
    const height = Math.max(180, this.container.clientHeight);
    const aspect = width / height;
    this.camera.aspect = aspect;
    // Keep crown & ears comfortably framed with mist headroom at any aspect ratio
    const zBase = aspect < 0.92 ? 4.18 * (0.92 / aspect) : 4.18;
    this.camera.position.z = Math.min(4.95, zBase);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.material.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    this.material.uniforms.uStageScale.value = THREE.MathUtils.clamp(height / 420, 0.68, 1.04);
  }

  private setGazeFromNormalized(nx:number, ny:number): void {
    // Subtle, lifelike neck/head turn angles:
    // For a 3/4-posed neural depth relief, keep right-turn tight so the far cheek never foreshortens/folds,
    // and pair with a gentle 3D parallax drift so cursor tracking still feels unmistakably alive.
    if (this.isPhotoRelief) {
      this.targetYaw = nx >= 0 ? nx * 0.085 : nx * 0.16;
      this.targetPitch = ny * 0.11;
      this.targetShiftX = nx * 0.05;
      this.targetShiftY = -ny * 0.035;
    } else {
      this.targetYaw = nx * 0.46;
      this.targetPitch = ny * 0.28;
      this.targetShiftX = 0;
      this.targetShiftY = 0;
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    // 1. Viewport-wide gaze tracking relative to the head canvas center
    this.pointerinWindow = true;
    const rect = this.container.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.48;

    const nx = THREE.MathUtils.clamp((e.clientX - cx) / Math.max(window.innerWidth * 0.45, 240), -1, 1);
    const ny = THREE.MathUtils.clamp((e.clientY - cy) / Math.max(window.innerHeight * 0.45, 220), -1, 1);

    this.setGazeFromNormalized(nx, ny);

    // 2. Local cursor ripple when pointer is directly over the head canvas
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;

    if (inside && !this.reducedMotion) {
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      if (this.raycaster.ray.intersectPlane(this.hoverPlane, this.hitPoint)) {
        this.group.worldToLocal(this.hitPoint);
        this.hoverLocal.copy(this.hitPoint);
        this.targetHoverStrength = 1.0;
      }
    } else {
      this.targetHoverStrength = 0;
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
    if (!this.isVisible) return;

    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - this.lastFrameTime) * 0.001));
    this.lastFrameTime = now;
    const elapsed = (now - this.startTime) * 0.001;
    

    // Time-based load coalescence over ~1.3s (frame-rate independent)
    if (this.coalesce < 1) {
      this.coalesce = Math.min(1, (now - this.coalesceStart) / 1300);
    }

    // Time-based dissolve-and-recombine pulse decay (~1.4s)
    if (this.pulse > 0) {
      this.pulse = Math.max(0, this.pulse - dt * 0.72);
    } 
    
    // Time-based random gazing while idle
    if (!this.pointerinWindow && !this.reducedMotion) {
      if (elapsed >= this.nextIdlePulseAt && this.pulse === 0) {
        this.triggerPulse()
        this.nextIdlePulseAt = elapsed + 12 + Math.random() * 14;
      } 
      if (elapsed >= this.nextWanderAt) {
        this.setGazeFromNormalized(this.randomSign() * Math.random() * 0.65, this.randomSign() * Math.random() * 0.45);
        if(this.streakWanderCount < 4) {
          this.nextWanderAt = elapsed + 2 + Math.random() * 1.5;
          this.streakWanderCount += 1;
        } else {
          this.setGazeFromNormalized(0,0);
          this.nextWanderAt = elapsed + 13 + Math.random() * 20;
          this.streakWanderCount = 0;
        }
      }
    } else {
      this.nextIdlePulseAt = Math.max(this.nextIdlePulseAt, elapsed + 4); 
      this.nextWanderAt = Math.max(this.nextWanderAt, elapsed + 4); 
    }

    // Time-based blinking
    if (elapsed >= this.nextBlinkAt) {
      this.blinkTarget = 1;
      this.nextOpenAt = elapsed + 0.09;
      const doubleBlink = !this.pendingDoubleBlink && Math.random() < 0.18;
      this.pendingDoubleBlink = doubleBlink;
      this.nextBlinkAt = doubleBlink
        ? elapsed + 0.24 + Math.random() * 0.08
        : elapsed + 3.0 + Math.random() * 2.5;
    }
    if (this.blinkTarget === 1 && elapsed >= this.nextOpenAt) {
      this.blinkTarget = 0;
    }

    // Frame-rate independent spring-damped head gaze tracking
    const gazeSpeed = this.calculateGazeSpeed();
    const gazeEase = 1 - Math.exp(-gazeSpeed * dt);
    const swayMul = this.isPhotoRelief ? 0.45 : 1.0;
    const idleSwayX = this.reducedMotion ? 0 : Math.sin(elapsed * 0.55) * 0.035 * swayMul;
    const idleSwayY = this.reducedMotion ? 0 : Math.cos(elapsed * 0.42) * 0.022 * swayMul;

    const blinkSpeed = this.calculateBlinkSpeed();
    const blinkEase = 1 - Math.exp(-blinkSpeed * dt);

    this.blink += (this.blinkTarget - this.blink) * blinkEase;

    const breath = this.reducedMotion? 0 : Math.pow(0.5 + 0.5 * Math.sin(elapsed * 1.4), 1.6);

    this.currentYaw += (this.targetYaw + idleSwayX - this.currentYaw) * gazeEase;
    this.currentPitch += (this.targetPitch + idleSwayY - this.currentPitch) * gazeEase;
    this.currentShiftX += (this.targetShiftX - this.currentShiftX) * gazeEase;
    this.currentShiftY += (this.targetShiftY - this.currentShiftY) * gazeEase;

    this.group.rotation.y = this.currentYaw;
    this.group.rotation.x = this.currentPitch - breath * 0.018;
    this.group.position.x = this.currentShiftX;
    this.group.position.y = this.currentShiftY + breath * 0.012;
    this.group.rotation.z = this.reducedMotion ? 0 : (Math.sin(elapsed * 0.37) * 0.012 + Math.cos(elapsed * 0.61) * 0.006);  

    // Smooth hover ripple blend
    const hoverEase = 1 - Math.exp(-7.0 * dt);
    this.hoverStrength += (this.targetHoverStrength - this.hoverStrength) * hoverEase;

    this.material.uniforms.uTime.value = elapsed;
    this.material.uniforms.uCoalesce.value = this.coalesce;
    this.material.uniforms.uPulse.value = this.pulse;
    this.material.uniforms.uBlink.value = this.blink;
    if (this.morph < 1) {
      this.morph = Math.min(1, this.morph + dt / MORPH_SECONDS);
      if (this.pendingMaterial && this.morph >= 0.34) {
        this.pendingMaterial();
        this.pendingMaterial = null;
      }
    }
    this.material.uniforms.uMorph.value = this.morph;
    this.material.uniforms.uHoverPos.value.copy(this.hoverLocal);
    this.material.uniforms.uHoverStrength.value = this.hoverStrength;

    this.renderer.render(this.scene, this.camera);
  };

  private randomSign(): number {
    const n = Math.random();
    if(n > 0.5) return 1.0;
    return -1.0;
  }

  private calculateGazeSpeed(): number {
    if (this.reducedMotion) return 2.8;
    if (!this.pointerinWindow) return 1.6;
    return 5.2
  }  
  
  private calculateBlinkSpeed(): number {
    return this.blinkTarget === 1 ? 28 : 16; // fast shut, gentler open
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.intersectionObserver.disconnect();
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('blur', this.onBlur);
    document.documentElement.removeEventListener('pointerleave', this.onPointerLeaveWindow);
    this.container.removeEventListener('pointerleave', this.onPointerLeaveBound);
    this.container.removeEventListener('click', this.onClickBound);

    if (this.points) {
      this.points.geometry.dispose();
    }
    this.material.dispose();
    this.depthMaterial.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
