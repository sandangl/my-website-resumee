---
name: Zsh Dot-Head Portfolio
description: Borderless GPU terminal portfolio pairing a misty 3D WebGL point-cloud head with an interactive zsh neofetch resume.
colors:
  ink-ground: "#14151a"
  ink-elevated: "#1b1d24"
  ink-hover: "#232630"
  hairline-border: "#2c303d"
  bone-foreground: "#e6dfd3"
  warm-ash: "#b4aea3"
  stone-subtle: "#948f85"
  kanagawa-amber: "#dca561"
  ansi-crimson: "#e46876"
  ansi-sage: "#98bb6c"
  ansi-slate-blue: "#7fb4ca"
  ansi-plum: "#957fb8"
  ansi-teal: "#7aa89f"
typography:
  terminal-header:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.62
    letterSpacing: "-0.01em"
  terminal-body:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.62
  terminal-meta:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  sm: "3px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "14px"
  lg: "22px"
components:
  command-chip:
    backgroundColor: "{colors.ink-elevated}"
    textColor: "{colors.warm-ash}"
    typography: "{typography.terminal-meta}"
    rounded: "{rounded.sm}"
    padding: "6px 11px"
  command-chip-hover:
    backgroundColor: "{colors.ink-hover}"
    textColor: "{colors.bone-foreground}"
  ansi-swatch:
    width: "30px"
    height: "17px"
  terminal-input:
    backgroundColor: "{colors.ink-ground}"
    textColor: "{colors.bone-foreground}"
    typography: "{typography.terminal-body}"
---

# Design System: Zsh Dot-Head Portfolio

## Overview

**Creative North Star: "The Living GPU Terminal"**

The entire browser viewport operates as a borderless modern GPU terminal (`Ghostty` / `Kitty` lineage) rather than a web page dressed in a fake OS window frame. Hierarchy comes exclusively from monospace alignment, restrained ANSI color roles, and the living 3D WebGL point-cloud head replacing static `neofetch` ASCII art.

Every surface rejects web-card bloat, macOS traffic-light chrome, neon glow halos, and marketing preambles. Both terminal power users and non-CLI visitors move seamlessly through the same surface via live keyboard entry (`Tab` completion, history, virtual POSIX filesystem) or zero-friction clickable command chips and palette swatches.

**Key Characteristics:**
- Full-bleed ink canvas with zero decorative window chrome or cards.
- Sculptural 22k-dot WebGL point-cloud bust with viewport-wide gaze tracking, curl-noise mist wisps, cursor hover ripple, and click dissolve-recombine pulses.
- Authentic zsh prompt grammar with tactile block cursor, inline autosuggestion ghost text, and right-aligned `RPROMPT`.
- Eight WCAG-AA audited terminal palettes (7 dark, 1 warm paper light) hot-swappable directly from the flush ANSI neofetch color strip.

## Colors

Warm charcoal ink ground paired with bone typography and muted Kanagawa ANSI accents (swappable across 8 curated palettes including `vesper`, `nord`, `gruvbox`, `rose-pine`, `everforest`, `monochrome`, and `paper`).

### Primary
- **Kanagawa Amber** (`#dca561`): Active accent, neofetch spec keys, prompt working directory, active ANSI swatch marker, and tactile block cursor.

### Secondary
- **ANSI Sage** (`#98bb6c`): Username identity in prompts, executable files, availability status, and positive confirmations.
- **ANSI Slate Blue** (`#7fb4ca`): Hostname, directory links, project slugs, external anchors, and WebGL mist vapor tint.
- **ANSI Crimson** (`#e46876`): Error feedback and read-only guardrails.

### Neutral
- **Ink Ground** (`#14151a`): Full-bleed terminal canvas.
- **Ink Elevated** (`#1b1d24`) and **Ink Hover** (`#232630`): Subtle tonal step for clickable command chips, theme pills, and `<pre>` file output.
- **Hairline Border** (`#2c303d`): Crisp 1px borders and neofetch horizontal rules.
- **Bone Foreground** (`#e6dfd3`), **Warm Ash** (`#b4aea3`), **Stone Subtle** (`#948f85`): Primary text, secondary descriptions, and metadata/placeholders — all maintained at ≥4.5:1 contrast against Ink Ground.

**The Single-Canvas Rule.** Never wrap terminal outputs in elevated cards or drop-shadowed modals; reserve tonal elevation (`#1b1d24`) strictly for interactive pills, swatches, and literal `<pre>` code blocks.

## Typography

**Terminal Monospace Font:** Self-hosted `JetBrains Mono` (400, 500, 600, 700) with tabular numerals (`font-variant-numeric: tabular-nums`) so columns, dot counts, file sizes, and timelines stay vertically locked.

### Hierarchy
- **Terminal Header** (`700`, `15px`, `1.62` line-height, `-0.01em` tracking): Neofetch `user@host` identity header.
- **Terminal Body** (`400`/`500`/`600`, `14px`, `1.62` line-height, max `72ch`–`78ch` measure): Executed commands, neofetch key-value specs, project summaries, and timeline entries.
- **Terminal Meta** (`400`, `12px`, `1.5` line-height): Dot-cloud caption, `[sample profile]` tag, `RPROMPT`, palette hint, and command chips.

## Layout

Single centered terminal column (`max-width: 1180px`) inside a full-bleed `100dvh` canvas with responsive padding (`clamp(20px, 3.4vw, 44px)` vertical, `clamp(18px, 4vw, 52px)` horizontal). Opening `neofetch` uses a 2-column CSS Grid (`minmax(290px, 44%) minmax(310px, 1fr)`) on desktop, collapsing below `860px` to a tight single-column stack calibrated so the 3D head, resume specs, ANSI swatches, live prompt, and quick command chips remain visible above the `844px` mobile fold.

## Elevation & Depth

Flat tonal layering with zero CSS box-shadows. Depth is carried solely by the 3D WebGL point-cloud head's directional key/fill/rim shading and atmospheric mist particle drift.

## Shapes

Sharp technical geometry (`3px` corner radius on interactive chips, pills, and `<pre>` blocks; `0px` raw flush edges on the 8 ANSI palette blocks and tactile terminal cursor).

## Components

- **3D Dot-Head Stage** (`.dothead-stage`): Signature interactive WebGL canvas (`4 / 3.85` desktop, `max-height: 410px`; compact `215×200px` mobile) with `crosshair` pointer cue, load coalescence, viewport gaze spring, hover scatter, click dissolve pulse, and full-viewport drag-and-drop `.glb/.gltf/.obj/.ply` replacement overlay.
- **Neofetch Spec Row** (`.neo-row`, `.spec-link`): `104px` amber key column (`82px` mobile) aligned top-edge with value; clickable specs stay clean at rest and gain accent text + underline strictly on `:hover` and `:focus-visible`.
- **ANSI Theme Swatches** (`.neo-swatches`, `.swatch-btn`): Eight flush `30×17px` (`26×15px` mobile) ANSI blocks with `aria-pressed` state and a `2px` accent bar anchored `-5px` below the active swatch.
- **Live Zsh Prompt** (`.prompt-row`, `.term-cursor`, `.rprompt`): Borderless prompt flowing directly in scrollback with a `0.62ch` block cursor (hollow outline unfocused, blinking accent block focused, static under reduced motion), inline ghost autosuggestion, and desktop right-aligned `RPROMPT`.
- **Command Chips** (`.chip-btn`): Elevated `6px 11px` pill controls with `1px solid` hairline border shifting to accent border and foreground ink on hover/focus; clicking auto-types and executes the command in the live prompt.

## Do's and Don'ts

### Do:
- **Do** preserve ≥4.5:1 contrast for body, subtle metadata, and input placeholder text (`opacity: 1`) across all 8 palettes.
- **Do** mark synthetic placeholder copy and procedural assets visibly until replaced in `src/config/portfolio.ts` or `public/models/head.glb`.
- **Do** keep `prefers-reduced-motion` static (no cursor blink, no particle turbulence or dissolve bursts) while preserving full legibility and click interactivity.

### Don't:
- **Don't** add fake OS titlebars, traffic-light window controls, or floating desktop window frames around the terminal.
- **Don't** apply default full-sentence underlines to multi-word spec values or add CSS box-shadow neon halos.
- **Don't** duplicate WebGL contexts across repeated `neofetch` runs; snapshot prior canvases before disposing old renderers.
