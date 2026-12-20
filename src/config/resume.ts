/**
 * Zero-dependency parser for `./assets/resume.md`.
 * Keeps `public/assets/portfolio.json` focused on neofetch/shell identity while
 * all resume prose lives in plain Markdown for fast editing and `cat ~/resume.md`.
 */

import type { EducationEntry, ExperienceEntry, ProjectEntry } from './portfolio';

export interface ContactInfo {
  email: string;
  github: string;
  linkedin?: string;
  location: string;
  note?: string;
}

export interface ResumeData {
  about: string[];
  experience: ExperienceEntry[];
  education: EducationEntry[];
  languages: string[];
  projects: ProjectEntry[];
  skills: Record<string, string[]>;
  contact: ContactInfo;
  raw: string;
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
}

function stripBold(s: string): string {
  return s.replace(/^\*\*(.+?)\*\*$/, '$1').trim();
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function splitListValues(raw: string): string[] {
  const sep = raw.includes('·') ? '·' : ',';
  return raw
    .split(sep)
    .map((v) => v.trim())
    .filter(Boolean);
}

function parseBulletKv(line: string): { key: string; value: string } | null {
  const m = line.match(/^[-*]\s+\*\*([^:*]+):?\*\*:?\s*(.+)$/);
  if (!m) return null;
  return { key: m[1].trim().toLowerCase(), value: m[2].trim() };
}

function splitSections(markdown: string, level: 2 | 3): Array<{ heading: string; body: string }> {
  const prefix = '#'.repeat(level) + ' ';
  const lines = markdown.split('\n');
  const sections: Array<{ heading: string; body: string }> = [];
  let currentHeading: string | null = null;
  let buffer: string[] = [];

  for (const line of lines) {
    if (line.startsWith(prefix) && !line.startsWith(prefix + '#')) {
      if (currentHeading !== null) {
        sections.push({ heading: currentHeading, body: buffer.join('\n').trim() });
      }
      currentHeading = line.slice(prefix.length).trim();
      buffer = [];
    } else if (currentHeading !== null) {
      buffer.push(line);
    }
  }
  if (currentHeading !== null) {
    sections.push({ heading: currentHeading, body: buffer.join('\n').trim() });
  }
  return sections;
}

function parseExperience(body: string): ExperienceEntry[] {
  return splitSections(body, 3).map(({ heading, body: entryBody }) => {
    const [rolePart, periodPart = ''] = heading.split('|').map((s) => s.trim());
    const lines = entryBody.split('\n');
    const firstNonEmpty = lines.findIndex((l) => l.trim().length > 0);
    let org = '';
    let location = '';
    let restStart = 0;

    if (firstNonEmpty >= 0) {
      const metaLine = lines[firstNonEmpty].trim();
      const [orgPart, locPart = ''] = metaLine.split('·').map((s) => s.trim());
      org = stripBold(orgPart);
      location = locPart;
      restStart = firstNonEmpty + 1;
    }

    const summary = splitParagraphs(lines.slice(restStart).join('\n')).join(' ');
    return { period: periodPart, role: rolePart, org, location, summary };
  });
}

function parseEducation(body: string): EducationEntry[] {
  return splitSections(body, 3).map(({ heading, body: entryBody }) => {
    const [degreePart, periodPart = ''] = heading.split('|').map((s) => s.trim());
    const lines = entryBody.split('\n');
    const firstNonEmpty = lines.findIndex((l) => l.trim().length > 0);
    let institution = '';
    let restStart = 0;

    if (firstNonEmpty >= 0) {
      institution = stripBold(lines[firstNonEmpty].trim());
      restStart = firstNonEmpty + 1;
    }

    const note = splitParagraphs(lines.slice(restStart).join('\n')).join(' ');
    return { period: periodPart, degree: degreePart, institution, note };
  });
}

function parseBullets(body: string): string[] {
  return body
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^[-*]\s+/.test(l))
    .map((l) => l.replace(/^[-*]\s+/, '').trim())
    .filter(Boolean);
}

function parseProjects(body: string): ProjectEntry[] {
  return splitSections(body, 3).map(({ heading, body: entryBody }) => {
    let title = heading.trim();
    let slug = '';
    let year = '';

    const slugMatch = title.match(/\s*\{#([^}]+)\}\s*$/);
    if (slugMatch) {
      slug = slugMatch[1].trim();
      title = title.slice(0, slugMatch.index).trim();
    }

    const yearMatch = title.match(/\s*\(([^)]+)\)\s*$/);
    if (yearMatch) {
      year = yearMatch[1].trim();
      title = title.slice(0, yearMatch.index).trim();
    }

    if (!slug) slug = slugify(title);

    let tagline = '';
    let stack: string[] = [];
    let url: string | undefined;
    const highlights: string[] = [];
    const summaryLines: string[] = [];

    for (const rawLine of entryBody.split('\n')) {
      const line = rawLine.trim();
      if (!line) {
        if (summaryLines.length > 0 && summaryLines[summaryLines.length - 1] !== '') {
          summaryLines.push('');
        }
        continue;
      }

      if (line.startsWith('>')) {
        tagline = line.slice(1).trim();
        continue;
      }

      const kv = parseBulletKv(line);
      if (kv) {
        if (kv.key === 'stack') {
          stack = splitListValues(kv.value);
        } else if (kv.key === 'url' || kv.key === 'repo') {
          url = kv.value;
        }
        continue;
      }

      if (/^[-*]\s+/.test(line)) {
        highlights.push(line.replace(/^[-*]\s+/, '').trim());
        continue;
      }

      summaryLines.push(line);
    }

    const summary = splitParagraphs(summaryLines.join('\n')).join(' ');
    return {
      slug,
      name: title,
      year,
      tagline,
      stack,
      summary,
      highlights,
      ...(url ? { url } : {}),
    };
  });
}

function parseSkills(body: string): Record<string, string[]> {
  const skills: Record<string, string[]> = {};
  for (const rawLine of body.split('\n')) {
    const kv = parseBulletKv(rawLine.trim());
    if (kv) {
      skills[kv.key] = splitListValues(kv.value);
    }
  }
  return skills;
}

function parseContact(body: string): ContactInfo {
  const contact: ContactInfo = { email: '', github: '', location: '' };
  for (const rawLine of body.split('\n')) {
    const kv = parseBulletKv(rawLine.trim());
    if (!kv) continue;
    if (kv.key === 'email') contact.email = kv.value;
    else if (kv.key === 'github') contact.github = kv.value;
    else if (kv.key === 'linkedin') contact.linkedin = kv.value;
    else if (kv.key === 'location') contact.location = kv.value;
    else if (kv.key === 'note') contact.note = kv.value;
  }
  return contact;
}

export function parseResumeMarkdown(markdown: string): ResumeData {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const data: ResumeData = {
    about: [],
    experience: [],
    education: [],
    languages: [],
    projects: [],
    skills: {},
    contact: { email: '', github: '', location: '' },
    raw: normalized.trimEnd(),
  };

  for (const { heading, body } of splitSections(normalized, 2)) {
    switch (heading.trim().toLowerCase()) {
      case 'about':
        data.about = splitParagraphs(body);
        break;
      case 'experience':
        data.experience = parseExperience(body);
        break;
      case 'education':
        data.education = parseEducation(body);
        break;
      case 'languages':
        data.languages = parseBullets(body);
        break;
      case 'projects':
        data.projects = parseProjects(body);
        break;
      case 'skills':
        data.skills = parseSkills(body);
        break;
      case 'contact':
        data.contact = parseContact(body);
        break;
    }
  }

  return data;
}

export async function loadResume(url = './assets/resume.md'): Promise<ResumeData> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load resume markdown (${res.status} ${res.statusText})`);
  }
  return parseResumeMarkdown(await res.text());
}
