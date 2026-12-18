import * as THREE from 'three';
import type { TerminalTheme } from '../config/themes';
import type { HeadPointCloudData } from './headGeometry';

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aNormal;
  attribute vec3 aRandom;
  attribute float aIsAmbient;
  attribute float aPart;
  attribute float aLuma;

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

  varying float vShade;
  varying float vRim;
  varying float vMist;
  varying float vDepth;
  varying float vAlpha;
  varying float vPart;
  varying float vLuma;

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

    vec3 pos = position;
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

    float totalMist = clamp(entryMist + localMist * 0.8 + hoverEffect * 0.9 + pulseMist, 0.0, 1.0);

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

    // Base alpha: crisp sculpted dots on front planes, soft vapor fade on mist/back/bust bottom
    float bustBaseFade = smoothstep(-1.05, -0.74, position.y);
    float isHair = step(0.5, aPart) * step(aPart, 1.5);
    float isGlasses = step(1.5, aPart) * step(aPart, 2.5);
    float isCollar = step(2.5, aPart) * step(aPart, 3.5);
    float isWireEdge = step(3.5, aPart);

    // Sculpted low-poly / external mesh mode (back-face culled except glasses & silhouette rim)
    float meshCull = mix(mix(0.06, 1.0, frontCull), 1.0, isGlasses);
    float meshAlpha = mix(0.22, 0.96, vShade * 0.88 + rim * 0.30) * bustBaseFade * meshCull;
    meshAlpha *= mix(1.0, 0.74 + rim * 0.32, isHair);
    meshAlpha = mix(meshAlpha, 0.96, isGlasses);
    meshAlpha *= mix(1.0, 0.58, isCollar);
    // Subtle luminous wireframe-edge dots trace the low-poly face triangles
    meshAlpha = mix(meshAlpha, clamp(0.45 + vShade * 0.55, 0.0, 0.98) * bustBaseFade * meshCull, isWireEdge);

    // Photographic luminance mode (2.5D depth relief or 360° photo-textured skeletal head)
    float photoTone = mix(aLuma, 1.0 - aLuma, uIsLight);
    // Back-face cull on 360° textured head so back-of-skull never bleeds through front face!
    float photoCull = mix(mix(0.04, 1.0, frontCull), 1.0, uIsRelief);
    float photoAlpha = mix(0.08, 0.98, smoothstep(0.06, 0.88, photoTone)) * photoCull;
    photoAlpha = max(photoAlpha, isHair * (0.20 + rim * 0.36) * (1.0 - uIsLight) * photoCull);
    photoAlpha *= mix(0.84, 1.08, vShade);

    float surfaceAlpha = mix(meshAlpha, photoAlpha, uPhotoMode);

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
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColorCore;
  uniform vec3 uColorHighlight;
  uniform vec3 uColorMist;
  uniform vec3 uColorRim;
  uniform float uIsLight;
  uniform float uPhotoMode;

  varying float vShade;
  varying float vRim;
  varying float vMist;
  varying float vDepth;
  varying float vAlpha;
  varying float vPart;
  varying float vLuma;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float dist = length(uv);
    if (dist > 0.5) discard;

    // Crisp dot edge when assembled; softer hazy vapor disc when in mist state
    float edgeSoftness = mix(0.16, 0.44, vMist);
    float circle = 1.0 - smoothstep(0.5 - edgeSoftness, 0.5, dist);

    float isHair = step(0.5, vPart) * step(vPart, 1.5);
    float isGlasses = step(1.5, vPart) * step(vPart, 2.5);
    float isCollar = step(2.5, vPart) * step(vPart, 3.5);
    float isWireEdge = step(3.5, vPart);

    // 1. Sculpted 3D low-poly mesh shading
    vec3 meshColor = mix(uColorCore * 0.82, uColorHighlight, smoothstep(0.25, 0.92, vShade));
    meshColor = mix(meshColor, uColorRim, vRim * 0.34);

    vec3 hairDark = mix(uColorCore * 0.48, uColorCore * 0.70, uIsLight);
    vec3 hairTone = mix(hairDark, mix(uColorMist, uColorCore, 0.48), vShade * 0.55 + vRim * 0.45);
    meshColor = mix(meshColor, hairTone, isHair);

    vec3 glassTone = mix(uColorRim, uColorHighlight, 0.24 + vRim * 0.3);
    meshColor = mix(meshColor, glassTone, isGlasses);
    meshColor = mix(meshColor, mix(uColorCore * 0.58, uColorMist, 0.25), isCollar);
    // Low-poly wireframe ridge catchlight
    vec3 wireTone = mix(uColorHighlight, uColorRim, 0.28);
    meshColor = mix(meshColor, wireTone, isWireEdge * 0.65);

    // 2. Photographic neural-depth portrait shading mapped onto active terminal palette
    float pTone = mix(vLuma, 1.0 - vLuma, uIsLight);
    vec3 photoColor = mix(uColorCore * 0.78, uColorCore, smoothstep(0.15, 0.55, pTone));
    photoColor = mix(photoColor, uColorHighlight, smoothstep(0.55, 0.92, pTone));
    // Subtle warm accent rim & cool-mist curl highlights
    photoColor = mix(photoColor, uColorRim, vRim * 0.26 * (1.0 - isHair));
    photoColor = mix(photoColor, mix(uColorMist, uColorCore, 0.42), isHair * 0.58 * (1.0 - uIsLight));

    vec3 litColor = mix(meshColor, photoColor, uPhotoMode);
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
  private material: THREE.ShaderMaterial;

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
  private isPhotoRelief = false;

  // Window & pointer presence state
  private pointerinWindow = false;
  private nextIdlePulseAt = 8;
  private nextWanderAt = 15;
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

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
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
        uColorCore: { value: new THREE.Color(theme.dots.core) },
        uColorHighlight: { value: new THREE.Color(theme.dots.highlight) },
        uColorMist: { value: new THREE.Color(theme.dots.mist) },
        uColorRim: { value: new THREE.Color(theme.dots.rim) },
        uIsLight: { value: theme.dots.isLight ? 1.0 : 0.0 },
      },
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
    this.sourceLabel = cloud.sourceLabel;
    this.isPhotoRelief = cloud.isPhotoRelief;
    this.material.uniforms.uPhotoMode.value = cloud.usePhotoTexture ? 1.0 : 0.0;
    this.material.uniforms.uIsRelief.value = cloud.isPhotoRelief ? 1.0 : 0.0;

    if (this.points) {
      this.group.remove(this.points);
      this.points.geometry.dispose();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(cloud.positions, 3));
    geometry.setAttribute('aNormal', new THREE.BufferAttribute(cloud.normals, 3));
    geometry.setAttribute('aRandom', new THREE.BufferAttribute(cloud.randoms, 3));
    geometry.setAttribute('aIsAmbient', new THREE.BufferAttribute(cloud.isAmbient, 1));
    geometry.setAttribute('aPart', new THREE.BufferAttribute(cloud.part, 1));
    geometry.setAttribute('aLuma', new THREE.BufferAttribute(cloud.luma, 1));

    this.points = new THREE.Points(geometry, this.material);
    this.group.add(this.points);

    if (withRecombine && !this.reducedMotion) {
      this.coalesce = 0;
      this.coalesceStart = performance.now();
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

    // Frame-rate independent spring-damped head gaze tracking
    const speed = this.calculateSpeedGaze();
    const gazeEase = 1 - Math.exp(-speed * dt);
    const swayMul = this.isPhotoRelief ? 0.45 : 1.0;
    const idleSwayX = this.reducedMotion ? 0 : Math.sin(elapsed * 0.55) * 0.035 * swayMul;
    const idleSwayY = this.reducedMotion ? 0 : Math.cos(elapsed * 0.42) * 0.022 * swayMul;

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
    this.material.uniforms.uHoverPos.value.copy(this.hoverLocal);
    this.material.uniforms.uHoverStrength.value = this.hoverStrength;

    this.renderer.render(this.scene, this.camera);
  };

  private randomSign(): number {
    const n = Math.random();
    if(n > 0.5) return 1.0;
    return -1.0;
  }

  private calculateSpeedGaze(): number {
    if (this.reducedMotion) return 2.8;
    if (!this.pointerinWindow) return 1.6;
    return 5.2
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
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
