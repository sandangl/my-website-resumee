/**
 * Portfolio identity, neofetch resume specs, experience, education,
 * featured GitHub projects, and 3D portrait paths loaded from ./assets/portfolio.json.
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
  /** Default built-in head mode: 'mii' (3D Mii bust GLB), 'textured' (360° photo-mapped 3D head), 'lowpoly', or 'photo' (2.5D depth). */
  defaultHead: 'mii' | 'textured' | 'lowpoly' | 'photo';
  /** Path under `public/` for the 3D Mii mascot bust (.glb/.gltf/.obj/.ply). */
  miiModelPath?: string;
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

export let PORTFOLIO: PortfolioConfig = {
  handle: 'user',
  host: 'dev',
  fullName: '',
  shell: 'zsh',
  defaultHead: 'mii',
  miiModelPath: './models/mii-head.glb',
  neofetchSpecs: [],
  about: [],
  experience: [],
  education: [],
  languages: [],
  projects: [],
  skills: {},
  contact: {
    email: '',
    github: '',
    location: '',
  },
  quickCommands: [],
};

export async function loadPortfolio(url = './assets/portfolio.json'): Promise<PortfolioConfig> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load portfolio JSON (${res.status} ${res.statusText})`);
  }
  PORTFOLIO = (await res.json()) as PortfolioConfig;
  return PORTFOLIO;
}
