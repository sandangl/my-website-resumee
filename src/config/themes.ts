export interface TerminalTheme {
  id: string;
  label: string;
  scheme: 'dark' | 'light';
  bg: string;
  bgElevated: string;
  bgHover: string;
  border: string;
  fg: string;
  fgMuted: string;
  fgSubtle: string;
  accent: string;
  ansi: [string, string, string, string, string, string, string, string];
  dots: {
    core: string;
    highlight: string;
    mist: string;
    rim: string;
    isLight: boolean;
  };
}

export interface ThemesAsset {
  defaultTheme?: string;
  themes: TerminalTheme[];
}

const FALLBACK_DRACULA: TerminalTheme = {
  id: 'dracula',
  label: 'dracula',
  scheme: 'dark',
  bg: '#282a36',
  bgElevated: '#313442',
  bgHover: '#3a3d4e',
  border: '#44475a',
  fg: '#f8f8f2',
  fgMuted: '#cbd0e6',
  fgSubtle: '#8c98c9',
  accent: '#bd93f9',
  ansi: [
    '#21222c',
    '#ff5555',
    '#50fa7b',
    '#f1fa8c',
    '#bd93f9',
    '#ff79c6',
    '#8be9fd',
    '#f8f8f2',
  ],
  dots: {
    core: '#e4e6f2',
    highlight: '#ffffff',
    mist: '#8be9fd',
    rim: '#bd93f9',
    isLight: false,
  },
};

export let THEMES: TerminalTheme[] = [FALLBACK_DRACULA];
export let DEFAULT_THEME_ID = 'dracula';

export async function loadThemes(url = './assets/themes.json'): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load themes JSON (${res.status} ${res.statusText})`);
  }
  const data = (await res.json()) as ThemesAsset | TerminalTheme[];
  const list = Array.isArray(data) ? data : data.themes;
  if (Array.isArray(list) && list.length > 0) {
    THEMES = list;
  }
  if (!Array.isArray(data) && data.defaultTheme) {
    DEFAULT_THEME_ID = data.defaultTheme;
  } else if (!THEMES.some((t) => t.id === DEFAULT_THEME_ID)) {
    DEFAULT_THEME_ID = THEMES[0].id;
  }
}

export function getThemeById(id: string): TerminalTheme {
  return (
    THEMES.find((t) => t.id === id) ??
    THEMES.find((t) => t.id === DEFAULT_THEME_ID) ??
    THEMES[0]
  );
}

export function applyThemeToDocument(theme: TerminalTheme): void {
  const root = document.documentElement;
  root.dataset.theme = theme.id;
  root.style.colorScheme = theme.scheme;
  root.style.setProperty('--bg', theme.bg);
  root.style.setProperty('--bg-elevated', theme.bgElevated);
  root.style.setProperty('--bg-hover', theme.bgHover);
  root.style.setProperty('--border', theme.border);
  root.style.setProperty('--fg', theme.fg);
  root.style.setProperty('--fg-muted', theme.fgMuted);
  root.style.setProperty('--fg-subtle', theme.fgSubtle);
  root.style.setProperty('--accent', theme.accent);
  theme.ansi.forEach((hex, idx) => {
    root.style.setProperty(`--ansi-${idx}`, hex);
  });
}
