/**
 * Single source of truth for portfolio identity, neofetch resume specs,
 * experience, education, featured GitHub projects, and 3D portrait path.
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

export interface EducationEntry {
  period: string;
  degree: string;
  institution: string;
  note: string;
}

export interface PortfolioConfig {
  handle: string;
  host: string;
  fullName: string;
  shell: string;
  /** Default built-in head mode: 'textured' (360° photo-mapped 3D head), 'lowpoly', or 'photo' (2.5D depth). */
  defaultHead: 'textured' | 'lowpoly' | 'photo';
  /** Path under `public/` for the 360° photo-textured 3D head (.bin/.glb/.gltf/.obj/.ply). */
  texturedModelPath?: string;
  /** Path under `public/` for the 2.5D neural depth portrait fallback. */
  modelPath?: string;
  neofetchSpecs: SpecEntry[];
  about: string[];
  experience: ExperienceEntry[];
  education: EducationEntry[];
  languages: string[];
  projects: ProjectEntry[];
  skills: Record<string, string[]>;
  contact: {
    email: string;
    github: string;
    linkedin?: string;
    location: string;
    note?: string;
  };
  quickCommands: { cmd: string; label: string }[];
}

export const PORTFOLIO: PortfolioConfig = {
  handle: 'emanuele',
  host: 'dev',
  fullName: 'Emanuele Pio Santangelo',
  shell: 'zsh 5.9 (interactive)',
  defaultHead: 'textured',
  texturedModelPath: './models/textured-head.bin',
  modelPath: './models/portrait.bin',

  neofetchSpecs: [
    { key: 'Role', value: 'Software, DevOps & Security Engineer · M.Sc. Student', tone: 'accent' },
    { key: 'Location', value: 'Potenza, IT · UTC+1' },
    { key: 'Focus', value: 'DevOps · AppSec · 3D Graphics · Gen-AI' },
    { key: 'Experience', value: 'Svelto! Srl — DevOps & Security Lead', command: 'resume' },
    { key: 'Education', value: 'M.Sc. Computer Eng. · B.Sc. CS (110L)', command: 'resume' },
    { key: 'Stack', value: 'Java/Quarkus · Angular/Nx · C++ · Docker · Linux', command: 'skills' },
    { key: 'Projects', value: '2 public builds in ~/projects/', command: 'projects', tone: 'blue' },
    { key: 'Status', value: 'Building & securing systems at Svelto! Srl', tone: 'green' },
    { key: 'Contact', value: 'emanuelepio.santangelo@gmail.com', command: 'contact' },
  ],

  about: [
    'Computer Science graduate (110/110 cum Laude) and M.Sc. student in Computer & Information Engineering at the University of Basilicata.',
    'Currently working at university spin-off Svelto! Srl, where I manage Docker, CI/CD, and Linux deployment infrastructure and serve as Security Lead (Responsabile in Sicurezza) — auditing codebases and remediating code and dependency vulnerabilities across commercial projects.',
    'Outside production systems, I enjoy C++ 3D graphics, generative AI / computer vision research, IT security, and 3D modeling.',
  ],

  experience: [
    {
      period: 'Mar 2025 — present',
      role: 'DevOps & Security Lead (Responsabile in Sicurezza)',
      org: 'Svelto! Srl (UniBas Spin-off)',
      location: 'Potenza, IT',
      summary:
        'Own Docker, CI/CD, and Linux deployment infrastructure while leading application security across commercial projects — actively auditing codebases and remediating code and dependency vulnerabilities.',
    },
    {
      period: 'Sep 2024 — Feb 2025',
      role: 'Software Engineering Intern',
      org: 'Svelto! Srl (UniBas Spin-off)',
      location: 'Potenza, IT',
      summary:
        'Developed a commercial Gen-AI document management platform alongside my B.Sc. thesis within an agile team using Java/Quarkus, Angular/Nx, and MongoDB.',
    },
  ],

  education: [
    {
      period: '2025 — present',
      degree: 'M.Sc. in Computer & Information Engineering',
      institution: 'University of Basilicata',
      note: 'In progress — focus on 3D graphics, computer vision, distributed systems & security.',
    },
    {
      period: '2021 — Feb 2025',
      degree: 'B.Sc. in Computer Science & Technologies · 110/110 cum Laude',
      institution: 'University of Basilicata',
      note: 'Thesis: Design, Development & Experimentation of a Gen-AI Document Management Platform. Extra coursework in Probability & Statistics.',
    },
  ],

  languages: ['Italian (Native)', 'English (B2 - Working Proficiency)'],

  projects: [
    {
      slug: 'homework-fdgt',
      name: 'Homework-FdGT',
      year: '2026',
      tagline: 'C++ ray tracer with Monte Carlo soft shadows, 3D anaglyph, cel shading & motion blur',
      stack: ['C++', 'SDL2', 'OpenMP', 'CMake', 'MinGW', 'FFmpeg'],
      summary:
        'Coursework ray tracer built for 3D Graphics Fundamentals at the University of Basilicata, paired with a Linux-to-Windows MinGW/CMake/OpenMP cross-compilation pipeline.',
      highlights: [
        '3D red/cyan anaglyph rendering and Catmull-Rom spline camera animation exported via FFmpeg',
        'Polymorphic lighting hierarchy with Monte Carlo planar area-light soft shadows and cel shading',
        '360° equirectangular sky mapping with Stochastic Gradient Ascent solar direction estimation',
        'Temporal motion blur and thread-safe moving instances without BVH rebuilding',
      ],
      url: 'https://github.com/sandangl/Homework-FdGT',
    },
    {
      slug: 'eustachian-monument',
      name: 'eustachian_monument',
      year: '2025',
      tagline: 'LLM-driven geometric image restoration & reconstruction (co-authored)',
      stack: ['Python', 'PyTorch', 'Image RAG', 'Conditional LDM', 'Ollama', 'CUDA'],
      summary:
        'Co-authored computer vision pipeline for Visione e Percezione 24/25 exploring LLM-driven geometrical understanding and spatial transformation of damaged/monumental imagery.',
      highlights: [
        'Combines LLM spatial reasoning with Image RAG to preserve rare visual concepts',
        'High-fidelity detail reconstruction via Conditional Latent Diffusion Models (LDM)',
        'Supports both CUDA GPU acceleration and CPU fallback with local Ollama vision models',
      ],
      url: 'https://github.com/sandangl/eustachian_monument',
    },
  ],

  skills: {
    languages: ['Java', 'TypeScript / JS', 'C / C++', 'Python', 'C#', 'Kotlin', 'R', 'Shell (zsh / bash)'],
    'web & backend': ['Quarkus', 'Angular', 'Nx', 'Tailwind CSS (DaisyUI)', 'MongoDB'],
    'devops & sec': [
      'Docker',
      'Linux',
      'CI/CD',
      'AppSec Auditing',
      'Vulnerability Remediation',
      'Git',
    ],
    'graphics & ai': [
      'C++ Ray Tracing',
      '3D Modeling',
      'Gen-AI / Image RAG',
      'PyTorch / Ollama',
      'Probability & Statistics',
    ],
  },

  contact: {
    email: 'emanuelepio.santangelo@gmail.com',
    github: 'https://github.com/sandangl',
    location: 'Potenza, Basilicata, Italy',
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
