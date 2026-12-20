/**
 * Portfolio identity, neofetch specs, and 3D portrait paths loaded from
 * `./assets/portfolio.json`. Resume prose (about, experience, education,
 * languages, projects, skills, contact) is loaded from `./assets/resume.md`.
 */

import { loadResume, type ContactInfo } from './resume';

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
  contact: ContactInfo;
  quickCommands: { cmd: string; label: string }[];
  resumeMarkdown: string;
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
  resumeMarkdown: '',
};

export async function loadPortfolio(
  portfolioUrl = './assets/portfolio.json',
  resumeUrl = './assets/resume.md',
): Promise<PortfolioConfig> {
  const [res, resume] = await Promise.all([fetch(portfolioUrl), loadResume(resumeUrl)]);
  if (!res.ok) {
    throw new Error(`Failed to load portfolio JSON (${res.status} ${res.statusText})`);
  }
  const base = (await res.json()) as Partial<PortfolioConfig>;
  PORTFOLIO = {
    ...PORTFOLIO,
    ...base,
    about: resume.about,
    experience: resume.experience,
    education: resume.education,
    languages: resume.languages,
    projects: resume.projects,
    skills: resume.skills,
    contact: resume.contact,
    resumeMarkdown: resume.raw,
  };
  return PORTFOLIO;
}
