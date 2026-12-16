/**
 * Single source of truth for portfolio identity, neofetch resume specs,
 * projects, experience, and optional 3D head model path.
 *
 * Replace the placeholder entries below with your real details, and optionally
 * drop a 3D head scan at `public/models/head.glb` (or .gltf / .obj / .ply).
 */

export interface SpecEntry {
  key: string;
  value: string;
  href?: string;
  command?: string;
  tone?: 'default' | 'accent' | 'green' | 'blue' | 'muted';
}

export interface ProjectEntry {
  slug: string;
  name: string;
  year: string;
  tagline: string;
  stack: string[];
  summary: string;
  highlights: string[];
  url?: string;
}

export interface ExperienceEntry {
  period: string;
  role: string;
  org: string;
  location: string;
  summary: string;
}

export interface PortfolioConfig {
  handle: string;
  host: string;
  fullName: string;
  shell: string;
  /** Optional path under `public/` for your own 3D head model (.glb/.gltf/.obj/.ply). */
  modelPath?: string;
  neofetchSpecs: SpecEntry[];
  about: string[];
  experience: ExperienceEntry[];
  projects: ProjectEntry[];
  skills: Record<string, string[]>;
  contact: {
    email: string;
    github: string;
    linkedin: string;
    location: string;
    note: string;
  };
  quickCommands: { cmd: string; label: string }[];
}

export const PORTFOLIO: PortfolioConfig = {
  handle: 'emanuele',
  host: 'dev',
  fullName: 'Emanuele [placeholder profile]',
  shell: 'zsh 5.9 (interactive)',
  modelPath: './models/portrait.bin',

  neofetchSpecs: [
    { key: 'Role', value: 'Software Engineer & Creative Tech', tone: 'accent' },
    { key: 'Location', value: 'Milan, IT · UTC+1' },
    { key: 'Focus', value: 'Systems · WebGL · Dev Tools' },
    { key: 'Experience', value: '5+ yrs · web, graphics & tooling', command: 'resume' },
    { key: 'Stack', value: 'TypeScript · Rust · GLSL · Linux', command: 'skills' },
    { key: 'Projects', value: '4 builds in ~/projects/', command: 'projects', tone: 'blue' },
    { key: 'Status', value: 'Open to select collaborations', tone: 'green' },
    { key: 'Contact', value: 'hello@example.dev', command: 'contact' },
  ],

  about: [
    'Placeholder bio — edit `src/config/portfolio.ts` to replace with your own story.',
    'Engineer working at the intersection of low-level craft, interactive graphics, and calm developer interfaces.',
    'Drop a `.glb`, `.gltf`, `.obj`, or `.ply` head scan anywhere on this terminal (or save it to `public/models/head.glb`) to replace the procedural point-cloud bust in real time.',
  ],

  experience: [
    {
      period: '2024 — present',
      role: 'Senior Frontend & Graphics Engineer [sample]',
      org: 'Studio / Product Team',
      location: 'Milan / Remote',
      summary:
        'Built realtime WebGL visualizers, design tooling, and zero-jank browser interfaces with TypeScript and custom shaders.',
    },
    {
      period: '2022 — 2024',
      role: 'Full-Stack Systems Engineer [sample]',
      org: 'Developer Platform Co.',
      location: 'Remote',
      summary:
        'Designed CLI workflows, TypeScript SDKs, and high-throughput telemetry dashboards used daily by engineering teams.',
    },
    {
      period: '2020 — 2022',
      role: 'Software Engineer [sample]',
      org: 'Independent & R&D Lab',
      location: 'Milan, IT',
      summary:
        'Prototyped spatial interfaces, embedded Linux utilities, and interactive installations.',
    },
  ],

  projects: [
    {
      slug: 'mist-cloud',
      name: 'mist-cloud',
      year: '2026',
      tagline: 'GPU point-cloud portraits driven by curl-noise fields and gaze springs',
      stack: ['TypeScript', 'Three.js', 'GLSL', 'WebGL2'],
      summary:
        'Realtime surface-sampled point cloud renderer capable of morphing arbitrary 3D scans into living particle mist with cursor repulsion and dissolve pulses.',
      highlights: [
        'Procedural SDF bust fallback with zero external mesh dependencies',
        'Area-weighted triangle sampling for drop-in .glb / .obj / .ply scans',
        'Single-draw-call GLSL particle simulation with reduced-motion fallback',
      ],
      url: 'https://github.com/example/mist-cloud',
    },
    {
      slug: 'term-workbench',
      name: 'term-workbench',
      year: '2025',
      tagline: 'Keyboard-first browser shell emulator with virtual POSIX filesystem',
      stack: ['TypeScript', 'Vite', 'CSS Custom Properties'],
      summary:
        'Minimalist browser shell architecture supporting tab completion, ghost autosuggestions, command history, and clickable affordances for non-CLI visitors.',
      highlights: [
        'Zero framework runtime overhead; strict TypeScript state machine',
        '8 WCAG-AA audited terminal palettes hot-swappable from ANSI swatches',
      ],
      url: 'https://github.com/example/term-workbench',
    },
    {
      slug: 'shader-bench',
      name: 'shader-bench',
      year: '2025',
      tagline: 'CLI profiler for frame-time budgets and GLSL pass inspection',
      stack: ['Rust', 'WGPU', 'CLI'],
      summary:
        'Command-line diagnostic harness for benchmarking fragment shader cost across integrated and discrete GPUs.',
      highlights: [
        'Deterministic replay traces and flamegraph exports',
        'Automated regression alerts in CI pipelines',
      ],
      url: 'https://github.com/example/shader-bench',
    },
    {
      slug: 'field-notes',
      name: 'field-notes',
      year: '2024',
      tagline: 'Local-first plain-text knowledge graph with instant fuzzy search',
      stack: ['Rust', 'SQLite', 'TypeScript'],
      summary:
        'Markdown-native note workbench syncing cleanly over git with sub-5ms full-text indexing.',
      highlights: [
        'Zero proprietary lock-in; plain UTF-8 files on disk',
        'Vim-inspired modal navigation and terminal preview mode',
      ],
      url: 'https://github.com/example/field-notes',
    },
  ],

  skills: {
    languages: ['TypeScript', 'Rust', 'C / C++', 'GLSL / WGSL', 'Python', 'Shell (zsh / bash)'],
    graphics: ['Three.js', 'WebGL2', 'Signed Distance Fields', 'Particle Physics', 'Blender'],
    systems: ['Linux', 'Git', 'Docker', 'Vite / Rollup', 'Web Performance', 'Accessibility'],
  },

  contact: {
    email: 'hello@example.dev',
    github: 'https://github.com/example',
    linkedin: 'https://linkedin.com/in/example',
    location: 'Milan, Italy',
    note: 'Placeholder contact links — update `src/config/portfolio.ts` with your real handles.',
  },

  quickCommands: [
    { cmd: 'projects', label: 'projects' },
    { cmd: 'resume', label: 'resume' },
    { cmd: 'skills', label: 'skills' },
    { cmd: 'about', label: 'about' },
    { cmd: 'contact', label: 'contact' },
    { cmd: 'mist', label: 'mist' },
    { cmd: 'help', label: 'help' },
  ],
};
