import { PORTFOLIO } from '../config/portfolio';
import { THEMES, type TerminalTheme } from '../config/themes';
import { VirtualFS, type VirtualDir } from './fs';

export interface ShellActions {
  renderNeofetch: () => HTMLElement;
  setTheme: (themeId: string) => TerminalTheme | null;
  getTheme: () => TerminalTheme;
  setHeadMode: (mode: 'mii' | /* 'textured' | 'lowpoly' | */ 'photo') => Promise<boolean>;
  setCrt: (mode?: 'on' | 'off') => boolean;
  triggerMist: () => boolean;
  clearTerminal: () => void;
  runCommand: (cmd: string) => void;
  getHeadSourceLabel: () => string;
}

const KNOWN_COMMANDS = [
  'neofetch',
  'help',
  'projects',
  'resume',
  'experience',
  'skills',
  'about',
  'whoami',
  'contact',
  'theme',
  'head',
  'crt',
  'mist',
  'ls',
  'll',
  'cd',
  'cat',
  'pwd',
  'tree',
  'history',
  'clear',
  'uname',
  'date',
  'echo',
];

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class ZshShell {
  public readonly fs: VirtualFS;
  public readonly history: string[] = [];
  private actions: ShellActions;

  constructor(actions: ShellActions) {
    this.fs = new VirtualFS();
    this.actions = actions;
  }

  public getPromptCwd(): string {
    return this.fs.displayPath();
  }

  public getSuggestion(raw: string): string {
    if (!raw) return '';
    const trimmedStart = raw.trimStart();
    if (!trimmedStart) return '';

    const parts = trimmedStart.split(/\s+/);
    if (parts.length === 1 && !raw.endsWith(' ')) {
      const match = KNOWN_COMMANDS.find((c) => c.startsWith(parts[0]) && c !== parts[0]);
      return match ? raw + match.slice(parts[0].length) : '';
    }

    const cmd = parts[0];
    const arg = raw.endsWith(' ') ? '' : parts[parts.length - 1];

    if (cmd === 'theme') {
      const match = THEMES.find((t) => t.id.startsWith(arg) && t.id !== arg);
      return match ? raw + match.id.slice(arg.length) : '';
    }

    if (cmd === 'head') {
      const modes = [
        'mii',
        // 'textured',
        // 'lowpoly',
        'photo',
      ];
      const match = modes.find((m) => m.startsWith(arg) && m !== arg);
      return match ? raw + match.slice(arg.length) : '';
    }

    if (cmd === 'crt') {
      const modes = ['on', 'off'];
      const match = modes.find((m) => m.startsWith(arg) && m !== arg);
      return match ? raw + match.slice(arg.length) : '';
    }

    if (cmd === 'projects') {
      const match = PORTFOLIO.projects.find((p) => p.slug.startsWith(arg) && p.slug !== arg);
      return match ? raw + match.slug.slice(arg.length) : '';
    }

    if (cmd === 'cat' || cmd === 'ls' || cmd === 'cd' || cmd === 'tree') {
      const candidates = this.fs.listPathsForCompletion(arg);
      const match = candidates.find((c) => c !== arg);
      return match ? raw + match.slice(arg.length) : '';
    }

    return '';
  }

  public complete(raw: string): string {
    const suggestion = this.getSuggestion(raw);
    return suggestion || raw;
  }

  public execute(rawInput: string): HTMLElement | null {
    const trimmed = rawInput.trim();
    if (!trimmed) return null;

    if (this.history[this.history.length - 1] !== trimmed) {
      this.history.push(trimmed);
    }

    const tokens = trimmed.split(/\s+/);
    const cmd = tokens[0];
    const args = tokens.slice(1);

    switch (cmd) {
      case 'neofetch':
      case 'fastfetch':
        return this.actions.renderNeofetch();
      case 'clear':
      case 'cls':
        this.actions.clearTerminal();
        return null;
      case 'help':
      case '?':
        return this.renderHelp();
      case 'about':
      case 'whoami':
        return this.renderAbout();
      case 'projects':
        return this.renderProjects(args[0]);
      case 'resume':
      case 'experience':
      case 'cv':
        return this.renderResume();
      case 'skills':
        return this.renderSkills();
      case 'contact':
        return this.renderContact();
      case 'theme':
      case 'themes':
        return this.renderTheme(args[0]);
      case 'head':
        return this.renderHead(args[0]);
      case 'crt':
        return this.renderCrt(args[0]);
      case 'mist':
      case 'pulse':
        return this.renderMist();
      case 'ls':
        return this.renderLs(args);
      case 'll':
        return this.renderLs(['-la', ...args]);
      case 'cd':
        return this.renderCd(args[0]);
      case 'pwd':
        return el('div', 'out-line', this.fs.cwd);
      case 'cat':
        return this.renderCat(args[0]);
      case 'tree':
        return this.renderTree(args[0]);
      case 'history':
        return this.renderHistory();
      case 'uname':
        return el(
          'div',
          'out-line',
          args.includes('-a')
            ? `WebGL2 ${PORTFOLIO.host} 6.12.0-dothead #1 SMP PREEMPT_DYNAMIC x86_64 GPU/Terminal`
            : 'WebGL2',
        );
      case 'date':
        return el('div', 'out-line', new Date().toString());
      case 'echo':
        return el('div', 'out-line', args.join(' '));
      case 'sudo':
        return el(
          'div',
          'out-line tone-amber',
          `[sudo] permission denied: ${PORTFOLIO.handle} is not in the sudoers file. Try \`mist\` instead.`,
        );
      case 'vim':
      case 'nvim':
        return el(
          'div',
          'out-line tone-muted',
          'Nice try. You would still be stuck trying to type :q!. Use `cat <file>` to inspect files.',
        );
      case 'rm':
        return el(
          'div',
          'out-line tone-red',
          'rm: portfolio filesystem is mounted read-only (phew).',
        );
      case 'exit':
        return el(
          'div',
          'out-line tone-muted',
          'logout blocked — there is more to explore. Run `projects` or `contact`.',
        );
      default: {
        const box = el('div', 'out-block');
        const line = el('div', 'out-line tone-red');
        line.append(`zsh: command not found: ${cmd}`);
        const hint = el('div', 'out-line tone-muted');
        hint.append('Type ');
        hint.append(this.makeCmdLink('help'));
        hint.append(' to list available commands.');
        box.append(line, hint);
        return box;
      }
    }
  }

  private makeCmdLink(command: string, label = command, extraClass = ''): HTMLButtonElement {
    const btn = el('button', `cmd-link ${extraClass}`.trim(), label);
    btn.type = 'button';
    btn.addEventListener('click', () => this.actions.runCommand(command));
    return btn;
  }

  private renderHelp(): HTMLElement {
    const wrap = el('div', 'out-block');
    const heading = el('div', 'out-heading', 'available commands');
    wrap.append(heading);

    const rows: [string, string][] = [
      ['neofetch', 'render 3D dot-head & resume overview'],
      ['projects', 'browse featured builds (or `projects <slug>`)'],
      ['resume', 'experience timeline & background'],
      ['skills', 'languages, graphics & systems stack'],
      ['about', 'short bio & 3D head swap instructions'],
      ['contact', 'email & GitHub links'],
      ['theme [name]', `switch terminal + 3D dot color palette (${THEMES.length} themes)`],
      ['head [mode]', 'switch 3D head mode (`mii` | `photo`)'],
      ['crt [on|off]', 'toggle subtle CRT scanline & curvature shader'],
      ['mist', 'trigger dissolve-and-recombine wave on the 3D head'],
      ['ls / cd / cat / tree', 'explore the virtual ~/ directory'],
      ['clear', 'clear scrollback (shortcut: Ctrl+L)'],
    ];

    const table = el('div', 'kv-list');
    for (const [cmd, desc] of rows) {
      const row = el('div', 'kv-row');
      const keyCell = el('div', 'kv-key');
      const runnable = cmd.split(' ')[0];
      keyCell.append(this.makeCmdLink(runnable, cmd, 'tone-accent'));
      const valCell = el('div', 'kv-val tone-muted', desc);
      row.append(keyCell, valCell);
      table.append(row);
    }

    const tip = el(
      'div',
      'out-footnote',
      'Tips: Tab autocompletes commands & paths · ↑/↓ browses history · drag a .glb/.obj/.ply onto the page to swap the 3D head.',
    );

    wrap.append(table, tip);
    return wrap;
  }

  private renderAbout(): HTMLElement {
    const wrap = el('div', 'out-block');
    wrap.append(el('div', 'out-heading', `${PORTFOLIO.fullName} — ~/about.md`));
    for (const para of PORTFOLIO.about) {
      wrap.append(el('p', 'out-para', para));
    }
    const modelLine = el('div', 'out-footnote');
    modelLine.textContent = `active 3D head source: ${this.actions.getHeadSourceLabel()}`;
    wrap.append(modelLine);
    return wrap;
  }

  private renderProjects(slug?: string): HTMLElement {
    if (slug) {
      const clean = slug.replace(/\.md$/, '');
      const found = PORTFOLIO.projects.find((p) => p.slug === clean);
      if (!found) {
        const err = el('div', 'out-line tone-red', `projects: no entry named '${slug}'`);
        return err;
      }
      return this.renderSingleProject(found);
    }

    const wrap = el('div', 'out-block');
    wrap.append(el('div', 'out-heading', 'featured projects  ~/projects/'));

    const list = el('div', 'project-list');
    for (const p of PORTFOLIO.projects) {
      const item = el('div', 'project-row');
      const top = el('div', 'project-top');
      top.append(this.makeCmdLink(`cat ~/projects/${p.slug}.md`, `./${p.name}`, 'project-name'));
      top.append(el('span', 'project-year', p.year));
      top.append(el('span', 'project-stack', p.stack.join(' · ')));

      const tagline = el('div', 'project-tagline', p.tagline);
      item.append(top, tagline);
      list.append(item);
    }

    if (PORTFOLIO.projects.length > 0) {
      const tip = el('div', 'out-footnote');
      tip.append('Click any project above or run ');
      tip.append(this.makeCmdLink(`cat ~/projects/${PORTFOLIO.projects[0].slug}.md`));
      wrap.append(list, tip);
    } else {
      wrap.append(list);
    }
    return wrap;
  }

  private renderSingleProject(p: (typeof PORTFOLIO.projects)[number]): HTMLElement {
    const wrap = el('div', 'out-block');
    const head = el('div', 'out-heading', `${p.name} (${p.year})`);
    const tag = el('div', 'out-line tone-accent', p.tagline);
    const sum = el('p', 'out-para', p.summary);
    const stack = el('div', 'out-line tone-muted', `stack: ${p.stack.join(' · ')}`);

    const ul = el('ul', 'out-list');
    for (const h of p.highlights) {
      ul.append(el('li', '', h));
    }

    wrap.append(head, tag, sum, stack, ul);

    if (p.url) {
      const linkRow = el('div', 'out-line');
      linkRow.append('source: ');
      const a = el('a', 'term-anchor', p.url);
      a.href = p.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      linkRow.append(a);
      wrap.append(linkRow);
    }
    return wrap;
  }

  private renderResume(): HTMLElement {
    const wrap = el('div', 'out-block');
    wrap.append(el('div', 'out-heading', `${PORTFOLIO.fullName} — ~/resume.md`));

    const list = el('div', 'timeline-list');
    for (const exp of PORTFOLIO.experience) {
      const row = el('div', 'timeline-row');
      const period = el('div', 'timeline-period', exp.period);
      const body = el('div', 'timeline-body');
      body.append(el('div', 'timeline-role', exp.role));
      body.append(el('div', 'timeline-meta', `${exp.org} · ${exp.location}`));
      body.append(el('p', 'out-para', exp.summary));
      row.append(period, body);
      list.append(row);
    }

    const eduHeading = el('div', 'out-heading', 'education');
    const eduList = el('div', 'timeline-list');
    for (const edu of PORTFOLIO.education) {
      const row = el('div', 'timeline-row');
      const period = el('div', 'timeline-period', edu.period);
      const body = el('div', 'timeline-body');
      body.append(el('div', 'timeline-role', edu.degree));
      body.append(el('div', 'timeline-meta', edu.institution));
      body.append(el('p', 'out-para', edu.note));
      row.append(period, body);
      eduList.append(row);
    }

    const langLine = el('div', 'out-line tone-muted', `languages: ${PORTFOLIO.languages.join(' · ')}`);

    const next = el('div', 'out-footnote');
    next.append('See also: ');
    next.append(this.makeCmdLink('skills'));
    next.append(' · ');
    next.append(this.makeCmdLink('projects'));
    next.append(' · ');
    next.append(this.makeCmdLink('contact'));

    wrap.append(list, eduHeading, eduList, langLine, next);
    return wrap;
  }

  private renderSkills(): HTMLElement {
    const wrap = el('div', 'out-block');
    wrap.append(el('div', 'out-heading', 'technical stack  ~/skills.txt'));

    const table = el('div', 'kv-list');
    for (const [group, items] of Object.entries(PORTFOLIO.skills)) {
      const row = el('div', 'kv-row');
      row.append(el('div', 'kv-key tone-blue', group));
      row.append(el('div', 'kv-val', items.join(' · ')));
      table.append(row);
    }
    wrap.append(table);
    return wrap;
  }

  private renderContact(): HTMLElement {
    const wrap = el('div', 'out-block');
    wrap.append(el('div', 'out-heading', 'contact  ~/contact.sh'));

    const table = el('div', 'kv-list');

    // Email row with click-to-copy
    const emailRow = el('div', 'kv-row');
    emailRow.append(el('div', 'kv-key tone-accent', 'email'));
    const emailVal = el('div', 'kv-val');
    const mailto = el('a', 'term-anchor', PORTFOLIO.contact.email);
    mailto.href = `mailto:${PORTFOLIO.contact.email}`;
    const copyBtn = el('button', 'inline-copy', '[copy]');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', () => {
      navigator.clipboard?.writeText(PORTFOLIO.contact.email).then(
        () => {
          copyBtn.textContent = '[copied]';
          window.setTimeout(() => {
            copyBtn.textContent = '[copy]';
          }, 1600);
        },
        () => {
          copyBtn.textContent = '[copy failed]';
        },
      );
    });
    emailVal.append(mailto, ' ', copyBtn);
    emailRow.append(emailVal);
    table.append(emailRow);

    const links: [string, string][] = [
      ['github', PORTFOLIO.contact.github],
      ...(PORTFOLIO.contact.linkedin ? [['linkedin', PORTFOLIO.contact.linkedin] as [string, string]] : []),
    ];
    for (const [k, url] of links) {
      const r = el('div', 'kv-row');
      r.append(el('div', 'kv-key tone-blue', k));
      const v = el('div', 'kv-val');
      const a = el('a', 'term-anchor', url);
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      v.append(a);
      r.append(v);
      table.append(r);
    }

    const locRow = el('div', 'kv-row');
    locRow.append(el('div', 'kv-key tone-muted', 'location'));
    locRow.append(el('div', 'kv-val', PORTFOLIO.contact.location));
    table.append(locRow);

    wrap.append(table);
    if (PORTFOLIO.contact.note) {
      wrap.append(el('div', 'out-footnote', PORTFOLIO.contact.note));
    }
    return wrap;
  }

  private renderTheme(target?: string): HTMLElement {
    if (target) {
      const updated = this.actions.setTheme(target.toLowerCase());
      if (!updated) {
        return el(
          'div',
          'out-line tone-red',
          `theme: unknown palette '${target}'. Available: ${THEMES.map((t) => t.id).join(', ')}`,
        );
      }
      return el(
        'div',
        'out-line tone-green',
        `theme switched → ${updated.label} (${updated.scheme})`,
      );
    }

    const current = this.actions.getTheme();
    const wrap = el('div', 'out-block');
    wrap.append(el('div', 'out-heading', `palettes  (active: ${current.label})`));

    const grid = el('div', 'theme-list');
    for (const t of THEMES) {
      const btn = el('button', `theme-pill${t.id === current.id ? ' is-active' : ''}`);
      btn.type = 'button';
      const dot = el('span', 'theme-pill-dot');
      dot.style.background = t.bg;
      dot.style.borderColor = t.accent;
      const accent = el('span', 'theme-pill-accent');
      accent.style.background = t.accent;
      btn.append(dot, accent, el('span', '', t.label));
      btn.addEventListener('click', () => this.actions.runCommand(`theme ${t.id}`));
      grid.append(btn);
    }

    wrap.append(grid);
    return wrap;
  }

  private renderHead(mode?: string): HTMLElement {
    if (mode === 'mii' || /* mode === 'textured' || mode === 'lowpoly' || */ mode === 'photo') {
      const status = el('div', 'out-line tone-blue', `recombining 3D head → ${mode}...`);
      this.actions.setHeadMode(mode).then((ok) => {
        status.textContent = ok
          ? `3D head switched → ${this.actions.getHeadSourceLabel()}`
          : `head: failed to load '${mode}'`;
        status.className = ok ? 'out-line tone-green' : 'out-line tone-red';
      });
      return status;
    }

    const wrap = el('div', 'out-block');
    wrap.append(el('div', 'out-heading', `3D head mode  (active: ${this.actions.getHeadSourceLabel()})`));
    const row = el('div', 'ls-grid');
    row.append(this.makeCmdLink('head mii', 'mii (3D Mii bust .glb)', 'tone-accent'));
    // row.append(this.makeCmdLink('head textured', 'textured (360° photo-mapped)', 'tone-blue'));
    // row.append(this.makeCmdLink('head lowpoly', 'lowpoly (360° faceted)', 'tone-blue'));
    row.append(this.makeCmdLink('head photo', 'photo (2.5D neural depth)', 'tone-muted'));
    wrap.append(row, el('div', 'out-footnote', 'Or drag-and-drop any .glb / .gltf / .obj / .ply onto the terminal.'));
    return wrap;
  }

  private renderCrt(arg?: string): HTMLElement {
    const clean = arg?.toLowerCase();
    if (clean && clean !== 'on' && clean !== 'off') {
      return el('div', 'out-line tone-red', `crt: expected 'on' or 'off', got '${arg}'`);
    }
    const nowOn = this.actions.setCrt(clean as 'on' | 'off' | undefined);
    return el(
      'div',
      `out-line ${nowOn ? 'tone-green' : 'tone-muted'}`,
      `crt shader → ${nowOn ? 'on (scanlines + curvature + refresh beam)' : 'off'}`,
    );
  }

  private renderMist(): HTMLElement {
    const ok = this.actions.triggerMist();
    if (!ok) {
      const box = el('div', 'out-line tone-muted');
      box.append('No active 3D head mounted. Run ');
      box.append(this.makeCmdLink('neofetch'));
      box.append(' first.');
      return box;
    }
    return el('div', 'out-line tone-blue', 'disperse → curl-noise mist → recombining point cloud...');
  }

  private renderLs(args: string[]): HTMLElement {
    let showAll = false;
    let longFmt = false;
    let targetPath: string | undefined;

    for (const arg of args) {
      if (arg.startsWith('-')) {
        if (arg.includes('a')) showAll = true;
        if (arg.includes('l')) longFmt = true;
      } else {
        targetPath = arg;
      }
    }

    const resolved = this.fs.getNode(targetPath || '.');
    if (!resolved) {
      return el('div', 'out-line tone-red', `ls: cannot access '${targetPath}': No such file or directory`);
    }

    if (resolved.node.type === 'file') {
      return el('div', 'out-line', resolved.node.name);
    }

    const entries = Object.values(resolved.node.children)
      .filter((entry) => showAll || !entry.hidden)
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

    const wrap = el('div', longFmt ? 'out-block' : 'ls-grid');
    const basePrefix = targetPath ? `${targetPath.replace(/\/$/, '')}/` : '';

    for (const entry of entries) {
      const isDir = entry.type === 'dir';
      const isExec = entry.type === 'file' && entry.executable;
      const runCmd = isDir ? `cd ${basePrefix}${entry.name}` : `cat ${basePrefix}${entry.name}`;
      const displayName = isDir ? `${entry.name}/` : entry.name;
      const cls = isDir ? 'tone-blue' : isExec ? 'tone-green' : '';

      if (longFmt) {
        const row = el('div', 'ls-long-row');
        const perms = isDir ? 'drwxr-xr-x' : isExec ? '-rwxr-xr-x' : '-rw-r--r--';
        const size = entry.type === 'file' ? entry.size.padStart(5, ' ') : '   — ';
        row.append(
          el('span', 'tone-subtle', `${perms}  ${PORTFOLIO.handle}  ${size}  ${entry.updated}  `),
          this.makeCmdLink(runCmd, displayName, cls),
        );
        wrap.append(row);
      } else {
        wrap.append(this.makeCmdLink(runCmd, displayName, cls));
      }
    }

    return wrap;
  }

  private renderCd(target?: string): HTMLElement | null {
    const resolved = this.fs.getNode(target || '~');
    if (!resolved) {
      return el('div', 'out-line tone-red', `cd: no such file or directory: ${target}`);
    }
    if (resolved.node.type !== 'dir') {
      return el('div', 'out-line tone-red', `cd: not a directory: ${target}`);
    }
    this.fs.cwd = resolved.path;
    return null;
  }

  private renderCat(target?: string): HTMLElement {
    if (!target) {
      return el('div', 'out-line tone-muted', 'usage: cat <file>  (try `cat about.md` or `ls`)');
    }
    const resolved = this.fs.getNode(target);
    if (!resolved) {
      return el('div', 'out-line tone-red', `cat: ${target}: No such file or directory`);
    }
    if (resolved.node.type === 'dir') {
      return el('div', 'out-line tone-red', `cat: ${target}: Is a directory`);
    }

    // Use rich renderers for key portfolio files while preserving authentic `cat` ergonomics
    if (resolved.path === `${this.fs.homePath}/resume.md`) return this.renderResume();
    if (resolved.path === `${this.fs.homePath}/skills.txt`) return this.renderSkills();
    if (resolved.path === `${this.fs.homePath}/about.md`) return this.renderAbout();
    if (resolved.path.startsWith(`${this.fs.homePath}/projects/`)) {
      const slug = resolved.node.name.replace(/\.md$/, '');
      const project = PORTFOLIO.projects.find((p) => p.slug === slug);
      if (project) return this.renderSingleProject(project);
    }

    return el('pre', 'out-pre', resolved.node.content);
  }

  private renderTree(target?: string): HTMLElement {
    const resolved = this.fs.getNode(target || '.');
    if (!resolved || resolved.node.type !== 'dir') {
      return el('div', 'out-line tone-red', `tree: '${target ?? '.'}' is not a directory`);
    }

    const wrap = el('div', 'out-block');
    wrap.append(el('div', 'out-line tone-blue', this.fs.displayPath(resolved.path)));

    const walk = (dir: VirtualDir, prefix: string, relBase: string): void => {
      const entries = Object.values(dir.children)
        .filter((e) => !e.hidden)
        .sort((a, b) => (a.type !== b.type ? (a.type === 'dir' ? -1 : 1) : a.name.localeCompare(b.name)));

      entries.forEach((entry, idx) => {
        const isLast = idx === entries.length - 1;
        const connector = isLast ? '└── ' : '├── ';
        const line = el('div', 'tree-line');
        line.append(el('span', 'tone-subtle', `${prefix}${connector}`));
        const fullRel = relBase ? `${relBase}/${entry.name}` : entry.name;
        const cmd = entry.type === 'dir' ? `cd ${fullRel}` : `cat ${fullRel}`;
        line.append(
          this.makeCmdLink(
            cmd,
            entry.type === 'dir' ? `${entry.name}/` : entry.name,
            entry.type === 'dir' ? 'tone-blue' : '',
          ),
        );
        wrap.append(line);

        if (entry.type === 'dir') {
          walk(entry, `${prefix}${isLast ? '    ' : '│   '}`, fullRel);
        }
      });
    };

    walk(resolved.node, '', target && target !== '.' ? target.replace(/\/$/, '') : '');
    return wrap;
  }

  private renderHistory(): HTMLElement {
    const wrap = el('div', 'out-block');
    this.history.forEach((cmd, idx) => {
      const row = el('div', 'out-line');
      row.append(el('span', 'tone-subtle', `${String(idx + 1).padStart(4, ' ')}  `));
      row.append(this.makeCmdLink(cmd, cmd));
      wrap.append(row);
    });
    return wrap;
  }
}
