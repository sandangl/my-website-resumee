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

export const THEMES: TerminalTheme[] = [
  {
    id: 'kanagawa',
    label: 'kanagawa',
    scheme: 'dark',
    bg: '#14151a',
    bgElevated: '#1b1d24',
    bgHover: '#232630',
    border: '#2c303d',
    fg: '#e6dfd3',
    fgMuted: '#b4aea3',
    fgSubtle: '#948f85',
    accent: '#dca561',
    ansi: [
      '#2a2c36',
      '#e46876',
      '#98bb6c',
      '#dca561',
      '#7fb4ca',
      '#957fb8',
      '#7aa89f',
      '#dcd7ba',
    ],
    dots: {
      core: '#d9d2c5',
      highlight: '#f7f1e3',
      mist: '#7fb4ca',
      rim: '#dca561',
      isLight: false,
    },
  },
  {
    id: 'vesper',
    label: 'vesper',
    scheme: 'dark',
    bg: '#101012',
    bgElevated: '#17171a',
    bgHover: '#202025',
    border: '#2b2b31',
    fg: '#e8e6e3',
    fgMuted: '#b2afab',
    fgSubtle: '#918e8a',
    accent: '#ffc799',
    ansi: [
      '#28282d',
      '#f28779',
      '#99ffe4',
      '#ffc799',
      '#8cb4ff',
      '#c8a5ff',
      '#7fd6c2',
      '#e8e6e3',
    ],
    dots: {
      core: '#dedad4',
      highlight: '#fff4e6',
      mist: '#99ffe4',
      rim: '#ffc799',
      isLight: false,
    },
  },
  {
    id: 'nord',
    label: 'nord',
    scheme: 'dark',
    bg: '#191e26',
    bgElevated: '#212732',
    bgHover: '#2a3240',
    border: '#343e4f',
    fg: '#eceff4',
    fgMuted: '#b2bfd2',
    fgSubtle: '#8e9eb4',
    accent: '#88c0d0',
    ansi: [
      '#323b4a',
      '#d06f79',
      '#a3be8c',
      '#ebcb8b',
      '#81a1c1',
      '#b48ead',
      '#88c0d0',
      '#e5e9f0',
    ],
    dots: {
      core: '#d8dee9',
      highlight: '#f5f8fc',
      mist: '#88c0d0',
      rim: '#81a1c1',
      isLight: false,
    },
  },
  {
    id: 'gruvbox',
    label: 'gruvbox',
    scheme: 'dark',
    bg: '#1c1e1f',
    bgElevated: '#252728',
    bgHover: '#2f3132',
    border: '#3c3836',
    fg: '#ebdbb2',
    fgMuted: '#c7b99e',
    fgSubtle: '#a19582',
    accent: '#fabd2f',
    ansi: [
      '#3c3836',
      '#fb4934',
      '#b8bb26',
      '#fabd2f',
      '#83a598',
      '#d3869b',
      '#8ec07c',
      '#ebdbb2',
    ],
    dots: {
      core: '#e5d4aa',
      highlight: '#fbf1c7',
      mist: '#8ec07c',
      rim: '#fabd2f',
      isLight: false,
    },
  },
  {
    id: 'rose-pine',
    label: 'rose-pine',
    scheme: 'dark',
    bg: '#161420',
    bgElevated: '#1f1d2e',
    bgHover: '#28253a',
    border: '#35314b',
    fg: '#e0def4',
    fgMuted: '#b0accb',
    fgSubtle: '#8e89ab',
    accent: '#ebbcba',
    ansi: [
      '#312d45',
      '#eb6f92',
      '#9ccfd8',
      '#f6c177',
      '#7ea8be',
      '#c4a7e7',
      '#ebbcba',
      '#e0def4',
    ],
    dots: {
      core: '#dcd9f0',
      highlight: '#f5f3ff',
      mist: '#9ccfd8',
      rim: '#ebbcba',
      isLight: false,
    },
  },
  {
    id: 'everforest',
    label: 'everforest',
    scheme: 'dark',
    bg: '#1a201e',
    bgElevated: '#222927',
    bgHover: '#2b3431',
    border: '#38433f',
    fg: '#dfd7c3',
    fgMuted: '#adb7a8',
    fgSubtle: '#8b9687',
    accent: '#a7c080',
    ansi: [
      '#333d39',
      '#e67e80',
      '#a7c080',
      '#dbbc7f',
      '#7fbbb3',
      '#d699b6',
      '#83c092',
      '#dfd7c3',
    ],
    dots: {
      core: '#d7cfbc',
      highlight: '#f2ead7',
      mist: '#83c092',
      rim: '#dbbc7f',
      isLight: false,
    },
  },
  {
    id: 'monochrome',
    label: 'monochrome',
    scheme: 'dark',
    bg: '#0f1012',
    bgElevated: '#17181b',
    bgHover: '#202226',
    border: '#2d3036',
    fg: '#ececef',
    fgMuted: '#acafb7',
    fgSubtle: '#868992',
    accent: '#ef5b4c',
    ansi: [
      '#282a30',
      '#ef5b4c',
      '#b8bcc4',
      '#d4d7de',
      '#9599a3',
      '#b2b5be',
      '#ced1d8',
      '#ececef',
    ],
    dots: {
      core: '#d4d6dc',
      highlight: '#ffffff',
      mist: '#8a8e98',
      rim: '#ef5b4c',
      isLight: false,
    },
  },
  {
    id: 'paper',
    label: 'paper',
    scheme: 'light',
    bg: '#f2ede4',
    bgElevated: '#e8e1d5',
    bgHover: '#dfd7c8',
    border: '#cbc1b1',
    fg: '#1f1d1a',
    fgMuted: '#504a42',
    fgSubtle: '#645d53',
    accent: '#b24b2e',
    ansi: [
      '#2e2b26',
      '#b24b2e',
      '#466c45',
      '#9b6b1d',
      '#35627c',
      '#6d4e7f',
      '#2f6f6a',
      '#585249',
    ],
    dots: {
      core: '#2c2925',
      highlight: '#12100e',
      mist: '#35627c',
      rim: '#b24b2e',
      isLight: true,
    },
  },
];

export const DEFAULT_THEME_ID = 'kanagawa';

export function getThemeById(id: string): TerminalTheme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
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
