# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Vite + TypeScript + Three.js (vanilla TS, custom GLSL shaders, static build deployable anywhere such as GitHub Pages, Vercel, or Cloudflare Pages).

## Users

Mixed audience of engineers/technical peers and recruiters/prospective clients visiting a personal portfolio. Engineers expect authentic CLI ergonomics (real typing, tab-complete, history, virtual filesystem); recruiters and clients need immediate scannability and zero-friction clickable shortcuts to inspect experience, projects, and contact details without memorizing shell commands.

## Product Purpose

An interactive personal portfolio disguised as a live zsh terminal session opening on `neofetch`. Replaces static neofetch ASCII art with an interactive 3D point-cloud head rendered in tiny dots that tracks the cursor and exhibits a misty/recombining particle behavior, paired beside a concise resume recap. Success means visitors immediately remember the visual signature, scan the resume effortlessly, and explore projects or make contact via either CLI commands or clickable command chips.

## Positioning

Instead of a generic developer landing page or a static fake-terminal gimmick, the entire viewport operates as an authentic borderless GPU terminal (`Ghostty`/`Kitty` craft) anchored by a live WebGL dot-cloud sculptural head that coalesces from mist, tracks viewport-wide gaze, parts on hover, and recombines on click—paired with a real interactive zsh virtual filesystem and clickable shortcuts driven by a single editable config file plus drop-in 3D model support (`.glb`/`.gltf`/`.obj`/`.ply`).

## Operating Context

Desktop and mobile browsers. Visitors arrive from links (GitHub, LinkedIn, CV, referrals) and either scan the opening neofetch screen, click suggested command chips, click neofetch color swatches to cycle themes, or type zsh commands (`help`, `ls`, `cd`, `cat`, `projects`, `resume`, `skills`, `contact`, `neofetch`, `theme`, `mist`, `clear`). Owner later swaps real resume data in `src/config/portfolio.ts` and real 3D head scan via `public/models/` (or drag-and-drop preview).

## Capabilities and Constraints

- Full-bleed borderless modern GPU terminal surface (no fake OS window chrome or traffic lights).
- Opening `neofetch` output pairs live 3D dot-rendered head (left) with concise resume specs and clickable ANSI theme swatches (right).
- 3D dot-head physics: coalesces from mist on load, tracks cursor smoothly across the viewport, continuous curl-noise mist wisps at edges, cursor hover ripple/parting, click dissolve-and-recombine pulse.
- Authentic scrolling zsh prompt with command history (`↑`/`↓`), `Tab` autocomplete, `Ctrl+L` clear, mini virtual filesystem (`ls`, `cd`, `cat`, `pwd`, `tree`, `history`, `help`, `neofetch`, `projects`, `resume`, `skills`, `contact`, `theme`, `mist`, `clear`, plus subtle easter eggs like `sudo`, `uname`).
- Clickable command chips and file paths that auto-type and execute in the terminal so non-CLI visitors explore smoothly.
- Placeholder 3D head (procedurally sculpted anatomical bust) and placeholder resume/projects clearly structured in one config file (`src/config/portfolio.ts`) for rapid future replacement; supports drop-in `.glb`/`.gltf`/`.obj`/`.ply` models.
- Existing `tools/` directory in workspace is unrelated and excluded via `.gitignore`.
- Undecided / pending owner input: final personal resume copy, real projects/links, and final 3D head scan asset.

## Brand Commitments

- Aesthetic pinned by owner: modern borderless GPU zsh terminal (`Ghostty`/`Kitty` feel), Kanagawa-inspired warm charcoal default palette (bone ink, amber/sage/slate-blue/terracotta ANSI accents, pearl-mist 3D dots), with additional palettes switchable via clickable neofetch color blocks.
- Identity: Emanuele Pio Santangelo (`emanuele@dev`, Potenza, IT).

## Evidence on Hand

- Confirmed real profile in `src/config/portfolio.ts`: B.Sc. Computer Science & Technologies (110/110 cum Laude, UniBas), M.Sc. Computer & Information Engineering (in progress, UniBas), DevOps & Security Lead (`Responsabile in Sicurezza`) and former intern at Svelto! Srl.
- Confirmed public GitHub repositories (`github.com/sandangl`): `Homework-FdGT` (C++ ray tracer) and `eustachian_monument` (co-authored LLM/Image RAG/Conditional LDM image reconstruction).
- Baked neural-depth 3D portrait point cloud in `public/models/portrait.bin` generated from owner's portrait photo (`briaai/RMBG-1.4` + `Depth-Anything-V2-Small`).
- Absent / intentionally omitted: LinkedIn profile (not set), B.Sc. thesis code (private/company-owned), CHIP-8 emulator (WIP), ECDL / French A1 / Bootstrap / high school diploma.

## Product Principles

- Lead with the artifact: the 3D dot-head and neofetch resume occupy the first viewport immediately with zero marketing preamble.
- Dual-fluency ergonomics: every workflow works natively via keyboard CLI and effortlessly via click/tap.
- Authentic terminal grammar: communicate hierarchy through monospace alignment, ANSI color roles, and concise output rather than web cards or UI chrome.
- Single-source portability: swapping the owner's real identity and 3D head requires editing one config file and dropping in one model file.

## Accessibility & Inclusion

- Respect `prefers-reduced-motion`: disable turbulence/burst animations and present a calm, legible assembled dot-head.
- Maintain WCAG AA contrast (≥4.5:1) across all terminal themes and keep full keyboard navigation, screen-reader live regions for command output, and responsive mobile layout with touch-friendly command chips.
