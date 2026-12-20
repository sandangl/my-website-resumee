import { PORTFOLIO } from '../config/portfolio';

export interface VirtualFile {
  type: 'file';
  name: string;
  hidden?: boolean;
  executable?: boolean;
  size: string;
  updated: string;
  content: string;
}

export interface VirtualDir {
  type: 'dir';
  name: string;
  hidden?: boolean;
  updated: string;
  children: Record<string, VirtualNode>;
}

export type VirtualNode = VirtualFile | VirtualDir;

export class VirtualFS {
  public readonly homePath: string;
  public cwd: string;
  private root: VirtualDir;

  constructor() {
    this.homePath = `/home/${PORTFOLIO.handle}`;
    this.cwd = this.homePath;
    this.root = this.buildTree();
  }

  private buildTree(): VirtualDir {
    const projectFiles: Record<string, VirtualNode> = {};
    for (const p of PORTFOLIO.projects) {
      const lines = [
        `# ${p.name} (${p.year})`,
        '',
        p.tagline,
        '',
        p.summary,
        '',
        `stack: ${p.stack.join(' · ')}`,
        '',
        'highlights:',
        ...p.highlights.map((h) => `  - ${h}`),
        ...(p.url ? ['', `repo: ${p.url}`] : []),
      ];
      projectFiles[`${p.slug}.md`] = {
        type: 'file',
        name: `${p.slug}.md`,
        size: `${lines.join('\n').length}B`,
        updated: `${p.year}-01`,
        content: lines.join('\n'),
      };
    }

    const resumeContent =
      PORTFOLIO.resumeMarkdown ||
      [
        `# ${PORTFOLIO.fullName}`,
        '',
        '## Experience',
        ...PORTFOLIO.experience.flatMap((exp) => [
          `${exp.period}  |  ${exp.role}`,
          `               ${exp.org} · ${exp.location}`,
          `               ${exp.summary}`,
          '',
        ]),
        '## Education',
        ...PORTFOLIO.education.flatMap((edu) => [
          `${edu.period}  |  ${edu.degree}`,
          `               ${edu.institution}`,
          `               ${edu.note}`,
          '',
        ]),
        `Languages: ${PORTFOLIO.languages.join(' · ')}`,
        '',
        'Run `skills` or `projects` to inspect technical focus and public builds.',
      ].join('\n');

    const skillsLines = Object.entries(PORTFOLIO.skills).map(
      ([group, items]) => `${group.padEnd(14, ' ')}  ${items.join(' · ')}`,
    );

    const contactScript = [
      '#!/usr/bin/env zsh',
      ...(PORTFOLIO.contact.note ? [`# ${PORTFOLIO.contact.note}`, ''] : ['']),
      `EMAIL="${PORTFOLIO.contact.email}"`,
      `GITHUB="${PORTFOLIO.contact.github}"`,
      ...(PORTFOLIO.contact.linkedin ? [`LINKEDIN="${PORTFOLIO.contact.linkedin}"`] : []),
      `LOCATION="${PORTFOLIO.contact.location}"`,
      '',
      'echo "Reach out anytime: $EMAIL"',
    ].join('\n');

    const zshrc = [
      '# ~/.zshrc — minimal interactive portfolio config',
      `export USER="${PORTFOLIO.handle}"`,
      `export HOST="${PORTFOLIO.host}"`,
      'export TERM="xterm-ghostty"',
      'export DOTHEAD_MODE="mist-recombine"',
      '',
      'alias ll="ls -la"',
      'alias cv="cat ~/resume.md"',
      '',
      '# run on login',
      'neofetch',
    ].join('\n');

    const homeDir: VirtualDir = {
      type: 'dir',
      name: PORTFOLIO.handle,
      updated: '2026-12',
      children: {
        'about.md': {
          type: 'file',
          name: 'about.md',
          size: `${PORTFOLIO.about.join('\n\n').length}B`,
          updated: '2026-12',
          content: PORTFOLIO.about.join('\n\n'),
        },
        'resume.md': {
          type: 'file',
          name: 'resume.md',
          size: `${resumeContent.length}B`,
          updated: '2026-12',
          content: resumeContent,
        },
        'skills.txt': {
          type: 'file',
          name: 'skills.txt',
          size: `${skillsLines.join('\n').length}B`,
          updated: '2026-12',
          content: skillsLines.join('\n'),
        },
        'contact.sh': {
          type: 'file',
          name: 'contact.sh',
          executable: true,
          size: `${contactScript.length}B`,
          updated: '2026-12',
          content: contactScript,
        },
        '.zshrc': {
          type: 'file',
          name: '.zshrc',
          hidden: true,
          size: `${zshrc.length}B`,
          updated: '2026-12',
          content: zshrc,
        },
        projects: {
          type: 'dir',
          name: 'projects',
          updated: '2026-12',
          children: projectFiles,
        },
      },
    };

    return {
      type: 'dir',
      name: '/',
      updated: '2026-12',
      children: {
        home: {
          type: 'dir',
          name: 'home',
          updated: '2026-12',
          children: {
            [PORTFOLIO.handle]: homeDir,
          },
        },
      },
    };
  }

  public displayPath(absPath = this.cwd): string {
    if (absPath === this.homePath) return '~';
    if (absPath.startsWith(`${this.homePath}/`)) {
      return `~${absPath.slice(this.homePath.length)}`;
    }
    return absPath;
  }

  public resolvePath(rawPath?: string): string {
    if (!rawPath || rawPath === '~') return this.homePath;
    let expanded = rawPath;
    if (expanded.startsWith('~/')) {
      expanded = `${this.homePath}/${expanded.slice(2)}`;
    } else if (!expanded.startsWith('/')) {
      expanded = `${this.cwd}/${expanded}`;
    }

    const parts = expanded.split('/').filter(Boolean);
    const stack: string[] = [];
    for (const part of parts) {
      if (part === '.') continue;
      if (part === '..') {
        stack.pop();
      } else {
        stack.push(part);
      }
    }
    return `/${stack.join('/')}`;
  }

  public getNode(rawPath?: string): { path: string; node: VirtualNode } | null {
    const path = this.resolvePath(rawPath);
    if (path === '/') return { path: '/', node: this.root };
    const segments = path.split('/').filter(Boolean);
    let current: VirtualNode = this.root;
    for (const seg of segments) {
      if (current.type !== 'dir') return null;
      const next: VirtualNode | undefined = current.children[seg];
      if (!next) return null;
      current = next;
    }
    return { path, node: current };
  }

  public listPathsForCompletion(prefix: string): string[] {
    const lastSlash = prefix.lastIndexOf('/');
    const dirPart = lastSlash >= 0 ? prefix.slice(0, lastSlash + 1) : '';
    const filePart = lastSlash >= 0 ? prefix.slice(lastSlash + 1) : prefix;
    const resolvedDir = this.getNode(dirPart || '.');
    if (!resolvedDir || resolvedDir.node.type !== 'dir') return [];

    return Object.values(resolvedDir.node.children)
      .filter((entry) => {
        if (entry.hidden && !filePart.startsWith('.')) return false;
        return entry.name.startsWith(filePart);
      })
      .map((entry) => `${dirPart}${entry.name}${entry.type === 'dir' ? '/' : ''}`)
      .sort();
  }
}
