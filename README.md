# zsh-dothead-portfolio

Interactive personal portfolio disguised as a live, borderless `zsh` terminal opening on `neofetch`. Replaces static ASCII art with a real-time Three.js WebGL point-cloud head that tracks the cursor, hovers with mist/ripple physics, and dissolves/recombines on click.

Built with Vite, vanilla TypeScript, and Three.js (custom GLSL shaders). Produces a static bundle deployable on GitHub Pages, Vercel, or Cloudflare Pages (`base: './'`).

## Features

- **Borderless GPU terminal surface**: no fake OS window chrome, monospace alignment, ANSI color roles, and optional CRT overlay toggle (`crt`).
- **3D dot-cloud portrait**: coalesces from mist on load, tracks cursor gaze across the viewport, emits curl-noise mist wisps, parts on hover, and pulses on click. Supports drop-in `.glb`, `.gltf`, `.obj`, `.ply`, and pre-baked `.bin` point clouds.
- **Neofetch hover previews**: hovering `neofetch` spec rows or technology tokens morphs the point cloud into corresponding 3D models, SVGs, or photos configured in `public/assets/neofetch-models.json`.
- **Interactive `zsh` shell & virtual filesystem**: command history (`↑`/`↓`), `Tab` autocomplete, `Ctrl+L` clear, clickable command chips/paths for non-CLI visitors, and a virtual filesystem rooted at `~`.
- **Themeable ANSI palettes**: 9 built-in themes (`dracula` default, `kanagawa`, `vesper`, `nord`, `gruvbox`, `rose-pine`, `everforest`, `monochrome`, `paper`) switchable via `theme <name>` or clicking the `neofetch` color swatches.
- **Zero-edit-build content**: identity, resume copy, themes, and hover assets live under `public/assets/` as plain JSON and Markdown.
- **Accessibility**: respects `prefers-reduced-motion`, full keyboard navigation, and responsive mobile layout.

## Getting Started

```bash
npm install
npm run dev
```

Build and preview the production bundle:

```bash
npm run build
npm run preview
```

`npm run build` runs `tsc --noEmit && vite build` and outputs static files to `dist/`.

## Shell Commands

| Command | Description |
| --- | --- |
| `neofetch` / `fastfetch` | Render the 3D dot-head beside resume specs and theme swatches |
| `help` / `?` | List available commands |
| `about` / `whoami` | Print profile summary |
| `projects` | List featured projects |
| `resume` / `experience` / `cv` | Show experience, education, and languages |
| `skills` | Show grouped technical skills |
| `contact` | Show contact links and location |
| `theme` / `themes [name]` | List or switch color palette |
| `head` | Configure or inspect the 3D head model |
| `crt` | Toggle CRT scanline/vignette overlay |
| `mist` / `pulse` | Trigger mist density or dissolve/recombine pulse |
| `ls` / `ll`, `cd`, `pwd`, `cat`, `tree` | Navigate the virtual filesystem |
| `history`, `clear` / `cls`, `date`, `echo`, `uname` | Standard shell utilities |

Easter eggs included: `sudo`, `vim`/`nvim`, `rm`, `exit`.

## Configuration & Customization

Most content can be changed without touching TypeScript:

| Path | Purpose |
| --- | --- |
| `public/assets/portfolio.json` | Handle, host, `neofetch` spec rows, and 3D portrait paths |
| `public/assets/resume.md` | All resume prose (about, experience, education, languages, projects, skills, contact); also readable via `cat ~/resume.md` |
| `public/assets/themes.json` | Default theme and ANSI/dot-cloud color definitions |
| `public/assets/neofetch-models.json` | Hover 3D model, SVG, and photo mappings for `neofetch` rows and sub-tokens |
| `public/models/` | Portrait assets (`.bin` baked point clouds or `.glb` / `.gltf` / `.obj` / `.ply` meshes) |

## Project Structure

```text
├── public/
│   ├── assets/
│   │   ├── portfolio.json
│   │   ├── resume.md
│   │   ├── themes.json
│   │   ├── neofetch-models.json
│   │   └── neofetch/          # .glb and .svg hover icons
│   └── models/                # portrait.bin, textured-head.bin, mii-head.glb
├── scripts/
│   ├── generate-mii-glb.mjs
│   └── generate-neofetch-assets.mjs
└── src/
    ├── main.ts
    ├── config/                # portfolio, resume parser, themes, neofetchModels
    ├── scene/                 # DotHeadCanvas, headGeometry, mediaCloud, CrtOverlay, dotBudget
    ├── styles/terminal.css
    └── terminal/              # shell, virtual fs, neofetchHover
```

## Asset Generation Scripts

Regenerate bundled 3D/SVG hover assets and procedural models under `public/`:

```bash
node scripts/generate-neofetch-assets.mjs
node scripts/generate-mii-glb.mjs
```

## License

Licensed under the [GNU General Public License v3.0](./LICENSE).
