import * as THREE from 'three';
import type { TerminalTheme } from '../config/themes';

const CRT_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const CRT_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform vec2 uResolution;
  uniform vec3 uAccent;
  uniform vec3 uBg;
  uniform float uIsLight;
  uniform float uReducedMotion;

  varying vec2 vUv;

  // Gentle CRT barrel curvature (maps [0..1] -> subtly bowed screen UVs)
  vec2 barrelWarp(vec2 uv, float k) {
    vec2 centered = uv * 2.0 - 1.0;
    float r2 = dot(centered, centered);
    centered *= 1.0 + k * r2;
    return centered * 0.5 + 0.5;
  }

  void main() {
    // 1. Subtle barrel curvature coordinates (gentler on narrow mobile screens so text stays 100% clear)
    float isMobile = step(uResolution.x, 700.0);
    float warpK = mix(0.028, 0.014, isMobile);
    vec2 warped = barrelWarp(vUv, warpK);
    vec2 edge = abs(warped * 2.0 - 1.0);

    // Subtle curved CRT corner mask (hugs only the outermost viewport perimeter, never overlaps copy)
    float outMask = smoothstep(0.992, 1.022, max(edge.x, edge.y));
    vec2 corner = pow(edge, vec2(mix(12.0, 22.0, isMobile)));
    float tubeMask = clamp(max(outMask, smoothstep(0.98, 1.06, corner.x + corner.y)), 0.0, 1.0);

    // 2. Curved horizontal CRT scanlines (~3px pitch, bowing subtly with barrel UV)
    float linePitch = max(2.8, 3.0 * (uResolution.y / 900.0));
    float scanPhase = warped.y * (uResolution.y / linePitch) * 6.2831853;
    float scanWave = 0.5 - 0.5 * cos(scanPhase); // 0 on bright line, 1 in trough
    float scanAlpha = scanWave * mix(0.10, 0.03, uIsLight);

    // 3. Periodic top-to-bottom refresh scanning beam (every 8.5s, 3.3s sweep + calm pause)
    float beamStrength = 0.0;
    if (uReducedMotion < 0.5) {
      float period = 8.5;
      float sweepDuration = 3.3;
      float t = mod(uTime + 1.4, period);
      if (t < sweepDuration) {
        // y=1 is top in GLSL UV, y=0 is bottom
        float beamY = 1.08 - (t / sweepDuration) * 1.16;
        float dy = warped.y - beamY;
        // Soft asymmetric phosphor wake trailing behind (above) the leading scanline
        float trail = smoothstep(0.11, 0.0, dy) * step(0.0, dy);
        // Razor-thin luminous leading electron beam line
        float head = exp(-abs(dy) * 260.0);
        // Fade gracefully entering top and leaving bottom
        float env = smoothstep(0.0, 0.35, t) * smoothstep(sweepDuration, sweepDuration - 0.35, t);
        beamStrength = (trail * 0.42 + head * 0.95) * env;
      }
    }

    // 4. Subtle convex CRT glass vignette + faint upper glass reflection
    vec2 vigVec = (vUv - 0.5) * vec2(1.0, 1.04);
    float vigDist = length(vigVec);
    float vignette = smoothstep(0.52, 0.94, vigDist) * mix(0.26, 0.09, uIsLight);
    float topSheen = smoothstep(0.32, 0.0, length((vUv - vec2(0.5, 0.97)) * vec2(0.85, 2.8)))
                   * mix(0.03, 0.0, uIsLight);

    // Compose dark darkening layers (scanlines + corner vignette follow theme; CRT bezel border is always black)
    vec3 subtleDarkInk = mix(vec3(0.02, 0.025, 0.035), uBg * 0.35, uIsLight);
    float subtleDarkAlpha = clamp(scanAlpha + vignette, 0.0, 0.60);
    float bezelAlpha = tubeMask * 0.96;
    float darkAlpha = max(subtleDarkAlpha, bezelAlpha);
    vec3 darkInk = mix(subtleDarkInk, vec3(0.0), smoothstep(0.0, 0.35, tubeMask));

    // Compose luminous additive-like phosphor beam & subtle glass sheen
    vec3 beamColor = mix(uAccent, vec3(0.94, 0.96, 1.0), 0.38);
    float lightAlpha = (beamStrength * mix(0.095, 0.055, uIsLight) + topSheen) * (1.0 - tubeMask);

    // Blend cleanly into one straight-alpha RGBA output over the DOM terminal
    float totalAlpha = clamp(darkAlpha + lightAlpha, 0.0, 0.96);
    vec3 finalColor = totalAlpha > 0.0001
      ? (darkInk * darkAlpha + beamColor * lightAlpha) / totalAlpha
      : vec3(0.0);

    gl_FragColor = vec4(finalColor, totalAlpha);
  }
`;

export class CrtOverlay {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private material: THREE.ShaderMaterial;
  private mesh: THREE.Mesh;

  private rafId = 0;
  private disposed = false;
  private enabled = true;
  private reducedMotion = false;
  private startTime = performance.now();
  private onResizeBound: () => void;

  constructor(theme: TerminalTheme, initiallyEnabled = true) {
    this.enabled = initiallyEnabled;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: true,
      powerPreference: 'low-power',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.domElement.className = 'crt-overlay';
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    document.body.appendChild(this.renderer.domElement);

    this.material = new THREE.ShaderMaterial({
      vertexShader: CRT_VERTEX_SHADER,
      fragmentShader: CRT_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
        uAccent: { value: new THREE.Color(theme.accent) },
        uBg: { value: new THREE.Color(theme.bg) },
        uIsLight: { value: theme.dots.isLight ? 1.0 : 0.0 },
        uReducedMotion: { value: this.reducedMotion ? 1.0 : 0.0 },
      },
    });

    const geometry = new THREE.PlaneGeometry(2, 2);
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.scene.add(this.mesh);

    this.resize();
    this.onResizeBound = () => this.resize();
    window.addEventListener('resize', this.onResizeBound, { passive: true });

    this.setEnabled(this.enabled);
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    this.renderer.domElement.style.display = next ? 'block' : 'none';
    document.documentElement.classList.toggle('crt-active', next);

    cancelAnimationFrame(this.rafId);
    if (next && !this.disposed) {
      this.renderFrame();
      if (!this.reducedMotion) {
        this.tick();
      }
    }
  }

  public setTheme(theme: TerminalTheme): void {
    this.material.uniforms.uAccent.value.set(theme.accent);
    this.material.uniforms.uBg.value.set(theme.bg);
    this.material.uniforms.uIsLight.value = theme.dots.isLight ? 1.0 : 0.0;
    if (this.enabled && this.reducedMotion) {
      this.renderFrame();
    }
  }

  private resize(): void {
    if (this.disposed) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.material.uniforms.uResolution.value.set(w, h);
    if (this.enabled && this.reducedMotion) {
      this.renderFrame();
    }
  }

  private renderFrame(): void {
    this.material.uniforms.uTime.value = (performance.now() - this.startTime) * 0.001;
    this.renderer.render(this.scene, this.camera);
  }

  private tick = (): void => {
    if (this.disposed || !this.enabled) return;
    this.rafId = requestAnimationFrame(this.tick);
    this.renderFrame();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResizeBound);
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
