import './styles/terminal.css';

import { PORTFOLIO, loadPortfolio } from './config/portfolio';
import {
  DEFAULT_THEME_ID,
  THEMES,
  applyThemeToDocument,
  getThemeById,
  loadThemes,
  type TerminalTheme,
} from './config/themes';
import { CrtOverlay } from './scene/CrtOverlay';
import { DotHeadCanvas } from './scene/DotHeadCanvas';
import {
  loadModelFromFile,
  loadModelFromUrl,
  type HeadPointCloudData,
} from './scene/headGeometry';
import { buildLowPolyHeadCloud } from './scene/lowPolyHead';
import { ZshShell } from './terminal/shell';
import {
  findSpecMediaConfig,
  hasPlayableSrc,
  loadNeofetchModels,
  tokenizeSpecValue,
} from './config/neofetchModels';
import {
  isSupportedDropFile,
  loadMediaFromDroppedFile,
  warmNeofetchMediaCache,
} from './scene/mediaCloud';
import { NeofetchHover, type HoverTarget } from './terminal/neofetchHover';

const historyEl = document.getElementById('terminal-history') as HTMLElement;
const promptRowEl = document.getElementById('prompt-row') as HTMLElement;
const promptPrefixEl = document.getElementById('prompt-prefix') as HTMLElement;
const cmdInput = document.getElementById('cmd-input') as HTMLInputElement;
const cmdCursor = document.getElementById('cmd-cursor') as HTMLElement;
const cmdGhost = document.getElementById('cmd-ghost') as HTMLElement;
const rpromptEl = document.getElementById('rprompt') as HTMLElement;
const quickChipsEl = document.getElementById('quick-chips') as HTMLElement;
const dropOverlay = document.getElementById('drop-overlay') as HTMLElement;

let activeTheme: TerminalTheme = getThemeById(DEFAULT_THEME_ID);
let crtOverlay: CrtOverlay | null = null;
let shell!: ZshShell;

let currentCloud: HeadPointCloudData | null = null;
let activeDotHead: DotHeadCanvas | null = null;
let activeDotHeadStage: HTMLElement | null = null;
let activeMetaLabel: HTMLElement | null = null;

let historyCursor = -1;
let draftInput = '';
let typingTimer = 0;

/** Only the live (latest) neofetch drives the head; older scrollback snapshots stay inert. */
let activeNeofetchRoot: HTMLElement | null = null;

const hover = new NeofetchHover(
  () => activeDotHead,
  (text) => {
    if (!activeMetaLabel) return;
    activeMetaLabel.textContent =
      text ??
      (currentCloud
        ? `${currentCloud.sourceLabel} · ${currentCloud.count.toLocaleString('en-US')} dots`
        : 'loading 3D point cloud...');
  },
);

/** Hover (mouse/pen) and keyboard focus on `el` preview `target`; leaving falls back to `parent`. */
function bindHoverTarget(
  el: HTMLElement,
  root: HTMLElement,
  target: HoverTarget,
  parent: HoverTarget | null,
): void {
  const isLive = (): boolean => root === activeNeofetchRoot;
  el.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'touch' || !isLive()) return;
    hover.request(target);
  });
  el.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'touch' || !isLive()) return;
    hover.request(parent);
  });
  el.addEventListener('focusin', (e) => {
    if (!isLive()) return;
    if (parent) e.stopPropagation();
    hover.request(target);
  });
  el.addEventListener('focusout', (e) => {
    if (!isLive()) return;
    if (parent) e.stopPropagation();
    const next = e.relatedTarget as Node | null;
    if (next && el.contains(next)) return;
    hover.request(parent);
  });
}

function createPromptNode(cwd: string): DocumentFragment {
  const frag = document.createDocumentFragment();

  const user = document.createElement('span');
  user.className = 'prompt-user';
  user.textContent = PORTFOLIO.handle;

  const at = document.createElement('span');
  at.className = 'prompt-at';
  at.textContent = '@';

  const host = document.createElement('span');
  host.className = 'prompt-host';
  host.textContent = PORTFOLIO.host;

  const dir = document.createElement('span');
  dir.className = 'prompt-cwd';
  dir.textContent = cwd;

  const sym = document.createElement('span');
  sym.className = 'prompt-symbol';
  sym.textContent = '%';

  frag.append(user, at, host, dir, sym);
  return frag;
}

function updateLivePrompt(): void {
  if (!shell) return;
  promptPrefixEl.replaceChildren(createPromptNode(shell.getPromptCwd()));
  rpromptEl.textContent = `${activeTheme.label} · Tab · drop .glb`;
}

function updateCaret(): void {
  const pos = cmdInput.selectionStart ?? cmdInput.value.length;
  cmdCursor.style.setProperty('--caret-ch', String(pos));
}

function updateGhost(): void {
  if (!shell) return;
  const suggestion = shell.getSuggestion(cmdInput.value);
  cmdGhost.textContent = suggestion;
  updateCaret();
}

function syncSwatchesInDom(): void {
  document.querySelectorAll<HTMLButtonElement>('.swatch-btn').forEach((btn) => {
    const isActive = btn.dataset.themeId === activeTheme.id;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });
  document.querySelectorAll<HTMLElement>('.swatch-active-name').forEach((el) => {
    el.textContent = activeTheme.label;
  });
  rpromptEl.textContent = `${activeTheme.label} · Tab · drop .glb`;
}

function setTheme(themeId: string): TerminalTheme | null {
  const found = THEMES.find((t) => t.id === themeId);
  if (!found) return null;
  activeTheme = found;
  applyThemeToDocument(found);
  window.localStorage.setItem('portfolio-theme', found.id);
  activeDotHead?.setTheme(found);
  crtOverlay?.setTheme(found);
  syncSwatchesInDom();
  return found;
}

function disposeActiveDotHead(keepSnapshot: boolean): void {
  const head = activeDotHead;
  if (!head) return;
  if (keepSnapshot && activeDotHeadStage) {
    const canvas = activeDotHeadStage.querySelector('canvas');
    if (canvas) {
      try {
        const dataUrl = canvas.toDataURL('image/png');
        const img = document.createElement('img');
        img.src = dataUrl;
        img.alt = 'Snapshot of 3D point-cloud head from previous neofetch output';
        img.className = 'dothead-snapshot';
        head.dispose();
        activeDotHeadStage.replaceChildren(img);
        activeDotHead = null;
        activeDotHeadStage = null;
        activeMetaLabel = null;
        return;
      } catch {
        // Fall through to normal disposal if canvas cannot export
      }
    }
  }
  head.dispose();
  activeDotHead = null;
  activeDotHeadStage = null;
  activeMetaLabel = null;
}

function buildNeofetchElement(): HTMLElement {
  // Preserve any earlier neofetch in scrollback as a lightweight snapshot so only one WebGL context runs
  disposeActiveDotHead(true);

  const root = document.createElement('section');
  root.className = 'neofetch';
  root.setAttribute('aria-label', 'Neofetch portfolio overview');
  activeNeofetchRoot = root;

  // Left: 3D dot-rendered head canvas
  const visual = document.createElement('div');
  visual.className = 'neofetch-visual';

  const stage = document.createElement('div');
  stage.className = 'dothead-stage';
  stage.title = 'Click to disperse into mist · Drop .glb/.obj/.ply to load your own head';

  const meta = document.createElement('div');
  meta.className = 'dothead-meta';
  const sourceSpan = document.createElement('span');
  sourceSpan.textContent = currentCloud
    ? `${currentCloud.sourceLabel} · ${currentCloud.count.toLocaleString('en-US')} dots`
    : 'loading 3D point cloud...';
  const pulseBtn = document.createElement('button');
  pulseBtn.type = 'button';
  pulseBtn.className = 'dothead-action';
  pulseBtn.textContent = '[mist]';
  pulseBtn.addEventListener('click', () => activeDotHead?.triggerPulse());
  meta.append(sourceSpan, pulseBtn);

  visual.append(stage, meta);

  // Right: concise resume specs & clickable ANSI palette swatches
  const specs = document.createElement('div');
  specs.className = 'neofetch-specs';

  const header = document.createElement('div');
  header.className = 'neo-header';
  const hUser = document.createElement('span');
  hUser.className = 'prompt-user';
  hUser.textContent = PORTFOLIO.handle;
  const hAt = document.createElement('span');
  hAt.className = 'prompt-at';
  hAt.textContent = '@';
  const hHost = document.createElement('span');
  hHost.className = 'prompt-host';
  hHost.textContent = PORTFOLIO.host;
  header.append(hUser, hAt, hHost);

  const rule = document.createElement('div');
  rule.className = 'neo-rule';
  rule.textContent = '─'.repeat(34);

  const list = document.createElement('div');
  list.className = 'neo-list';

  for (const spec of PORTFOLIO.neofetchSpecs) {
    const row = document.createElement('div');
    row.className = 'neo-row';

    const key = document.createElement('div');
    key.className = 'neo-key';
    if (spec.key.toLowerCase() === 'stack' && spec.command) {
      const keyBtn = document.createElement('button');
      keyBtn.type = 'button';
      keyBtn.className = 'neo-key-btn';
      keyBtn.textContent = spec.key;
      keyBtn.title = `Run \`${spec.command}\``;
      keyBtn.addEventListener('click', () => runCommandAnimated(spec.command!));
      key.append(keyBtn);
    } else {
      key.textContent = spec.key;
    }

    const val = document.createElement('div');
    val.className = 'neo-val';
    const toneClass =
      spec.tone === 'accent'
        ? 'tone-accent'
        : spec.tone === 'green'
          ? 'tone-green'
          : spec.tone === 'blue'
            ? 'tone-blue'
            : spec.tone === 'muted'
              ? 'tone-muted'
              : '';

    // Hover model/photo binding (public/assets/neofetch-models.json), independent of portfolio.json
    const mediaCfg = findSpecMediaConfig(spec.key);
    const rowTarget: HoverTarget = { id: spec.key, entry: mediaCfg };
    row.dataset.mediaId = spec.key;
    if (hasPlayableSrc(mediaCfg)) row.classList.add('has-media');
    bindHoverTarget(row, root, rowTarget, null);

    if (spec.command && mediaCfg?.tokens) {
      // Sub-voices (e.g. each technology in `Stack`) are individual hover targets
      val.setAttribute('role', 'group');
      for (const seg of tokenizeSpecValue(spec.value, mediaCfg.tokens)) {
        if (seg.isSeparator || !seg.tokenKey) {
          val.append(seg.text);
          continue;
        }
        const tokenTarget: HoverTarget = {
          id: `${spec.key}::${seg.tokenKey}`,
          entry: seg.entry ?? null,
        };
        const tok = document.createElement('button');
        tok.type = 'button';
        tok.className = `spec-link spec-token ${toneClass}`.trim();
        tok.textContent = seg.text;
        tok.dataset.mediaId = tokenTarget.id;
        tok.title = `Run \`${spec.command}\``;
        tok.addEventListener('click', () => runCommandAnimated(spec.command!));
        bindHoverTarget(tok, root, tokenTarget, rowTarget);
        val.append(tok);
      }
    } else if (spec.command) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `spec-link ${toneClass}`.trim();
      btn.textContent = spec.value;
      btn.title = `Run \`${spec.command}\``;
      btn.addEventListener('click', () => runCommandAnimated(spec.command!));
      val.append(btn);
    } else if (spec.href) {
      const a = document.createElement('a');
      a.className = `term-anchor ${toneClass}`.trim();
      a.href = spec.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = spec.value;
      val.append(a);
    } else {
      if (toneClass) val.classList.add(toneClass);
      val.textContent = spec.value;
      if (hasPlayableSrc(mediaCfg)) {
        // Plain rows need a focus stop so keyboard users can trigger the preview too
        val.tabIndex = 0;
      }
    }

    row.append(key, val);
    list.append(row);
  }

  // Clickable 8-swatch ANSI color bar (each swatch selects one curated theme)
  const swatchesWrap = document.createElement('div');
  swatchesWrap.className = 'neo-swatches-wrap';

  const swatchBar = document.createElement('div');
  swatchBar.className = 'neo-swatches';
  swatchBar.setAttribute('role', 'group');
  swatchBar.setAttribute('aria-label', 'Terminal color palette swatches');

  THEMES.forEach((theme, idx) => {
    const isActive = theme.id === activeTheme.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `swatch-btn${isActive ? ' is-active' : ''}`;
    btn.dataset.themeId = theme.id;
    btn.style.background = idx < 8 ? `var(--ansi-${idx})` : theme.accent;
    btn.title = `Switch palette → ${theme.label}`;
    btn.setAttribute('aria-label', `Switch terminal theme to ${theme.label}`);
    btn.setAttribute('aria-pressed', String(isActive));
    btn.addEventListener('click', () => {
      setTheme(theme.id);
      activeDotHead?.triggerPulse();
    });
    swatchBar.append(btn);
  });

  const hint = document.createElement('div');
  hint.className = 'neo-swatch-hint';
  hint.append('palette: ');
  const activeName = document.createElement('strong');
  activeName.className = 'swatch-active-name';
  activeName.textContent = activeTheme.label;
  hint.append(activeName, ' · click blocks to switch theme');

  swatchesWrap.append(swatchBar, hint);
  specs.append(header, rule, list, swatchesWrap);
  root.append(visual, specs);

  // Mount live WebGL point-cloud head once attached to DOM (when cloud is ready)
  activeDotHeadStage = stage;
  activeMetaLabel = sourceSpan;
  queueMicrotask(() => {
    if (!stage.isConnected || !currentCloud || activeDotHead) return;
    activeDotHead = new DotHeadCanvas(stage, currentCloud, activeTheme);
  });

  return root;
}

function createShell(): ZshShell {
  return new ZshShell({
    renderNeofetch: () => buildNeofetchElement(),
    setTheme: (id) => setTheme(id),
    getTheme: () => activeTheme,
    setHeadMode: async (mode) => {
      if (mode === 'mii') {
        const miiPath = PORTFOLIO.miiModelPath ?? './models/mii-head.glb';
        const loaded = await loadModelFromUrl(miiPath);
        if (!loaded) return false;
        mountInitialCloud(loaded);
        return true;
      }
      // if (mode === 'textured' && PORTFOLIO.texturedModelPath) {
      //   const loaded = await loadModelFromUrl(PORTFOLIO.texturedModelPath);
      //   if (!loaded) return false;
      //   mountInitialCloud(loaded);
      //   return true;
      // }
      // if (mode === 'lowpoly') {
      //   mountInitialCloud(buildLowPolyHeadCloud());
      //   return true;
      // }
      if (mode === 'photo' && PORTFOLIO.modelPath) {
        const loaded = await loadModelFromUrl(PORTFOLIO.modelPath);
        if (!loaded) return false;
        mountInitialCloud(loaded);
        return true;
      }
      return false;
    },
    setCrt: (mode) => {
      if (!crtOverlay) return false;
      const next = mode ? mode === 'on' : !crtOverlay.isEnabled();
      crtOverlay.setEnabled(next);
      window.localStorage.setItem('portfolio-crt', next ? 'on' : 'off');
      return next;
    },
    triggerMist: () => {
      if (!activeDotHead) return false;
      activeDotHead.triggerPulse();
      return true;
    },
    clearTerminal: () => {
      disposeActiveDotHead(false);
      historyEl.replaceChildren();
    },
    runCommand: (cmd) => runCommandAnimated(cmd),
    getHeadSourceLabel: () => currentCloud?.sourceLabel ?? 'loading',
  });
}

function executeCommand(raw: string, opts: { scroll?: boolean } = {}): void {
  if (!shell) return;
  const { scroll = true } = opts;
  const trimmed = raw.trim();
  if (!trimmed) return;

  const cwdBefore = shell.getPromptCwd();
  const output = shell.execute(trimmed);
  updateLivePrompt();

  // `clear` empties historyEl directly and returns null
  if (trimmed === 'clear' || trimmed === 'cls') {
    cmdInput.value = '';
    updateGhost();
    historyCursor = -1;
    return;
  }

  const entry = document.createElement('div');
  entry.className = 'history-entry';

  const echo = document.createElement('div');
  echo.className = 'cmd-echo';
  const echoPrefix = document.createElement('span');
  echoPrefix.className = 'prompt-prefix';
  echoPrefix.append(createPromptNode(cwdBefore));
  const echoText = document.createElement('span');
  echoText.className = 'cmd-echo-text';
  echoText.textContent = trimmed;
  echo.append(echoPrefix, echoText);
  entry.append(echo);

  if (output) {
    entry.append(output);
  }

  historyEl.append(entry);
  cmdInput.value = '';
  updateGhost();
  historyCursor = -1;

  if (scroll) {
    // Keep prompt smoothly in view after user-initiated command execution
    requestAnimationFrame(() => {
      document.getElementById('prompt-row')?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'nearest',
      });
    });
  }
}

/** Auto-types clicked command chips briskly so non-CLI visitors see the terminal respond natively */
function runCommandAnimated(cmd: string): void {
  window.clearInterval(typingTimer);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    executeCommand(cmd);
    cmdInput.focus();
    return;
  }

  cmdInput.value = '';
  updateGhost();
  cmdInput.focus();

  let i = 0;
  typingTimer = window.setInterval(() => {
    i += 1;
    cmdInput.value = cmd.slice(0, i);
    updateGhost();
    if (i >= cmd.length) {
      window.clearInterval(typingTimer);
      window.setTimeout(() => executeCommand(cmd), 65);
    }
  }, 22);
}

function renderQuickChips(): void {
  quickChipsEl.replaceChildren();
  for (const item of PORTFOLIO.quickCommands) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip-btn';
    btn.textContent = item.label;
    btn.addEventListener('click', () => runCommandAnimated(item.cmd));
    quickChipsEl.append(btn);
  }
}

/* ---------- Keyboard & Focus Ergonomics ---------- */
cmdInput.addEventListener('input', () => {
  historyCursor = -1;
  updateGhost();
});

cmdInput.addEventListener('keyup', updateCaret);
cmdInput.addEventListener('click', updateCaret);
cmdInput.addEventListener('focus', () => {
  promptRowEl.classList.add('is-focused');
  updateCaret();
});
cmdInput.addEventListener('blur', () => {
  promptRowEl.classList.remove('is-focused');
});

cmdInput.addEventListener('keydown', (e) => {
  if (!shell) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    executeCommand(cmdInput.value);
    return;
  }

  if (e.key === 'Tab') {
    e.preventDefault();
    const completed = shell.complete(cmdInput.value);
    if (completed !== cmdInput.value) {
      cmdInput.value = completed;
      updateGhost();
    }
    return;
  }

  if (e.key === 'ArrowRight' && cmdInput.selectionStart === cmdInput.value.length) {
    const suggestion = shell.getSuggestion(cmdInput.value);
    if (suggestion && suggestion !== cmdInput.value) {
      e.preventDefault();
      cmdInput.value = suggestion;
      updateGhost();
    }
    return;
  }

  if (e.key === 'ArrowUp') {
    if (!shell.history.length) return;
    e.preventDefault();
    if (historyCursor === -1) {
      draftInput = cmdInput.value;
      historyCursor = shell.history.length - 1;
    } else if (historyCursor > 0) {
      historyCursor -= 1;
    }
    cmdInput.value = shell.history[historyCursor] ?? '';
    updateGhost();
    return;
  }

  if (e.key === 'ArrowDown') {
    if (historyCursor === -1) return;
    e.preventDefault();
    if (historyCursor < shell.history.length - 1) {
      historyCursor += 1;
      cmdInput.value = shell.history[historyCursor] ?? '';
    } else {
      historyCursor = -1;
      cmdInput.value = draftInput;
    }
    updateGhost();
    return;
  }

  if (e.ctrlKey && e.key.toLowerCase() === 'l') {
    e.preventDefault();
    executeCommand('clear');
    return;
  }

  if (e.ctrlKey && e.key.toLowerCase() === 'c') {
    e.preventDefault();
    cmdInput.value = '';
    updateGhost();
    historyCursor = -1;
  }
});

// Clicking empty terminal ground focuses prompt without hijacking text selection or buttons
document.getElementById('terminal-app')?.addEventListener('click', (e) => {
  const target = e.target as HTMLElement | null;
  if (!target) return;
  if (target.closest('button, a, input, .dothead-stage')) return;
  if (window.getSelection()?.toString()) return;
  cmdInput.focus({ preventScroll: true });
});

/* ---------- Drag-and-Drop 3D Head Model Swap (.glb / .gltf / .obj / .ply) ---------- */
let dragDepth = 0;

window.addEventListener('dragenter', (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  dragDepth += 1;
  dropOverlay.classList.add('is-visible');
});

window.addEventListener('dragover', (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
});

window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.remove('is-visible');
});

window.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.remove('is-visible');

  const file = e.dataTransfer?.files?.[0];
  if (!file) return;

  // Dropped onto a neofetch row or Stack token: live-preview it there for this session
  const dropTarget = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-media-id]');
  if (dropTarget?.dataset.mediaId && isSupportedDropFile(file)) {
    try {
      hover.setOverride(dropTarget.dataset.mediaId, await loadMediaFromDroppedFile(file));
    } catch (err) {
      const notice = document.createElement('div');
      notice.className = 'out-line tone-red';
      notice.textContent = err instanceof Error ? err.message : 'Failed to read dropped file.';
      historyEl.append(notice);
    }
    return;
  }

  try {
    const cloud = file.type.startsWith('image/')
      ? await loadMediaFromDroppedFile(file)
      : await loadModelFromFile(file);
    currentCloud = cloud;
    if (activeDotHead) {
      activeDotHead.setPointCloud(cloud, true);
      if (activeMetaLabel) {
        activeMetaLabel.textContent = `${cloud.sourceLabel} · ${cloud.count.toLocaleString('en-US')} dots`;
      }
    } else {
      executeCommand('neofetch');
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to parse 3D file.';
    const notice = document.createElement('div');
    notice.className = 'out-line tone-red';
    notice.textContent = msg;
    historyEl.append(notice);
  }
});

function mountInitialCloud(cloud: HeadPointCloudData): void {
  currentCloud = cloud;
  if (activeDotHead) {
    activeDotHead.setPointCloud(cloud, true);
  } else if (activeDotHeadStage && activeDotHeadStage.isConnected) {
    activeDotHead = new DotHeadCanvas(activeDotHeadStage, cloud, activeTheme);
  }
  if (activeMetaLabel) {
    activeMetaLabel.textContent = `${cloud.sourceLabel} · ${cloud.count.toLocaleString('en-US')} dots`;
  }
}

/* ---------- Boot Session ---------- */
async function boot(): Promise<void> {
  try {
    await Promise.all([loadThemes(), loadPortfolio(), loadNeofetchModels()]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to load configuration assets.';
    const notice = document.createElement('div');
    notice.className = 'out-line tone-red';
    notice.textContent = msg;
    historyEl.append(notice);
  }

  activeTheme = getThemeById(
    window.localStorage.getItem('portfolio-theme') ?? DEFAULT_THEME_ID,
  );
  applyThemeToDocument(activeTheme);
  document.title = `${PORTFOLIO.handle}@${PORTFOLIO.host} — zsh`;

  const initialCrt = window.localStorage.getItem('portfolio-crt') !== 'off';
  crtOverlay = new CrtOverlay(activeTheme, initialCrt);

  shell = createShell();

  updateLivePrompt();
  renderQuickChips();
  executeCommand('neofetch', { scroll: false });

  // Boot default head mode ('mii' 3D Mii bust GLB, 'textured' 360° photo-mapped head, 'lowpoly', or 'photo')
  const defaultMiiPath = PORTFOLIO.miiModelPath ?? './models/mii-head.glb';
  if (PORTFOLIO.defaultHead === 'mii') {
    loadModelFromUrl(defaultMiiPath).then((customCloud) => {
      mountInitialCloud(customCloud ?? buildLowPolyHeadCloud());
    });
  // } else if (PORTFOLIO.defaultHead === 'textured' && PORTFOLIO.texturedModelPath) {
  //   loadModelFromUrl(PORTFOLIO.texturedModelPath).then((customCloud) => {
  //     mountInitialCloud(customCloud ?? buildLowPolyHeadCloud());
  //   });
  } else if (PORTFOLIO.defaultHead === 'photo' && PORTFOLIO.modelPath) {
    loadModelFromUrl(PORTFOLIO.modelPath).then((customCloud) => {
      mountInitialCloud(customCloud ?? buildLowPolyHeadCloud());
    });
  } else {
    loadModelFromUrl(defaultMiiPath).then((customCloud) => {
      mountInitialCloud(customCloud ?? buildLowPolyHeadCloud());
    });
  }

  // Keep keyboard ready on desktop without triggering mobile virtual keyboard on load
  warmNeofetchMediaCache();
  if (window.matchMedia('(pointer: fine)').matches) {
    cmdInput.focus({ preventScroll: true });
    promptRowEl.classList.add('is-focused');
    updateCaret();
  }
}

void boot();
