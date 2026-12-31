# Nikhil Rama Krishna: portfolio

The portfolio of Nikhil Rama Krishna, a full-stack software engineer, strongest on the backend.

Live: https://nikhil-ramakrishna-portfolio-phi.vercel.app

## What it is

Two pages: the home page, and every project at length on `/projects`.

The hero draws his portrait in square pixels. As the page scrolls, those squares travel into a dotted scene of him working at his desk. One WebGL particle field carries them across both sections. The sections after that are designed sheets with small canvas pictures in them: a live seat-allocation simulation for FairShot, a demo for each of the other projects, a picture of a SQL query at runtime, a map of skills by project, and an envelope in Contact.

Some things it holds to:

- Every heading, paragraph, label, number, link and button is HTML. Only the animated pictures are canvas.
- It works without WebGL: the page shows still images drawn from the same dots.
- It respects `prefers-reduced-motion`: each picture stands still on its finished frame.
- It is usable from the keyboard, with a command menu on Cmd+K or Ctrl+K.
- It has two designed themes, dark and light, changed by a pull cord that hangs from the navigation bar.

## Stack

- [Next.js](https://nextjs.org) 16 (App Router, Turbopack) and React 19, in TypeScript
- Tailwind CSS 4, with the colours as tokens in `app/globals.css`
- three.js for the particle field, and the Canvas 2D API for the smaller pictures
- GSAP and ScrollTrigger for motion, Lenis for smooth scrolling
- Python with Pillow, NumPy and OpenCV for the scripts that build the image assets

## Run it

It needs Node.js 20.9 or later.

```bash
npm install
npm run dev        # http://localhost:3000
```

Other commands:

```bash
npm run build      # production build
npm run start      # serve the production build
npm run lint       # ESLint
npm run typecheck  # Next.js route types, then tsc
npm test           # unit tests, on Node's own test runner
```

`npm test` runs the TypeScript test files directly, so it needs Node.js 22.18 or later.

## Structure

```
app/              pages, metadata, the share image, sitemap, robots and the 404 page
  globals.css     the design tokens for both themes, and the styles
components/       the sections and the interface
content/site.ts   all copy, links and figures
lib/
  particles/      the WebGL particle field: the hero's squares and the desk scene
  portrait/       the hero portrait and his role under it, as grids of square pixels
  canvas/         what the canvas pictures share (a `Board`, put on the page with `usePicture`)
  flow/ what/ seats/ more/ query/ skills/ contact/    one picture each
  nav/ scroll/    the navigation bar, the pull cord and the scrolling
  share/          the image shown when the site is shared
  meta.ts         page metadata and structured data
  theme.ts        the two themes
scripts/          the scripts that build the image assets
public/           files the site serves: the resume, and the built assets
```

Copy and links are read from `content/site.ts`, never written into a component. Colours are read from the tokens in `app/globals.css`. `AGENTS.md` holds the design rules in full.

## Generated assets

Some files in `public/` and `lib/` are built by scripts. Change the script or its source and build again. Do not edit what a script wrote.

The Python scripts share one virtual environment:

```bash
python3 -m venv .venv
.venv/bin/pip install -r scripts/requirements.txt
```

### The desk scene

```bash
.venv/bin/python scripts/build_particles.py
```

It reads a photo of him at his desk, `assets-src/desk.png`, and writes to `public/particles/`:

- `desk.bin` and `particles.json`: the points of the scene and their layout
- `desk-dark.webp`, `desk-dark-first.webp` and `desk-light.webp`: the still images shown where WebGL is not available
- `desk-cover.webp`: a soft outline of the figure, which hides what is behind it

`--stills` and `--covers` redraw only those images from the stored points.

The photo is private. `assets-src/` is ignored by git and is not in this repository, so this script runs only where that folder is. The site does not need it: everything it serves is committed.

### The hero portrait

The portrait is `lib/portrait/portrait-pixels.json`: a grid of cells, each empty or filled at one of a few levels. The page draws it from that file and nothing else. It is the artwork itself, kept by hand, and no script writes it.

```bash
python3 scripts/build_silhouette.py
```

This writes `lib/portrait/portrait-silhouette.json`, the outline of his hair and head on the same grid. The light theme fills it in, so the portrait reads on paper.

### The role under the portrait

```bash
npm run role
```

"Software Engineer" under the portrait is drawn in the portrait's kind of squares, from `lib/portrait/role-pixels.json`: a grid 206 cells across and 15 down. The script reads it off the approved lettering, `assets-src/reference/bold-pixel/Pixel-Role.svg`, one cell for each square of the drawing, and needs only Python. `npm run role -- --check` says whether the file is still what the drawing gives. Like the photo, the drawing is private, so this runs only where `assets-src/` is.

### The keychain charm

```bash
npm run keychain
```

It reads the artwork, `public/keychain/source.webp`, and writes it beside itself at each width the page draws it, as AVIF and WebP, with `charm.json`. The sizes are set under `nav.charm` in `content/site.ts`. The artwork is only made smaller, never redrawn.

### The project screenshots

```bash
.venv/bin/python scripts/build_work_shots.py
```

It reads the real screenshots in `scripts/work-sources/` and writes them to `public/work/` as WebP at several widths, with `shots.json`.

### The share image and icons

The image shown when the site is shared is drawn at build time by `lib/share/card.tsx`, from the same portrait grid, with `next/og`. The Apple touch icon is drawn the same way from `app/icon.svg`. Neither is a screenshot, and neither is kept as a file.

## Deploy

The site is built for [Vercel](https://vercel.com) and needs no configuration there: every route is prerendered as static content.

One environment variable is read, and it is optional:

| Variable | What it is for | Default |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | The address of the site, with no path. Canonical links, the sitemap, `robots.txt`, the share image's address and the structured data are built from it. | `https://nikhil-ramakrishna-portfolio-phi.vercel.app` |

Set it when the site is served from another domain. It is read when the site is built, so build again after changing it.

## Fonts

NRK Angular, the site's own display face, and Hanken Grotesk, JetBrains Mono and Playfair Display, all loaded with `next/font`. NRK Angular has capitals only. `npm run font` (`scripts/build_font.py`) completes it from the original in `assets-src/reference/blanka/` with the digits, punctuation, signs and kerning the site needs, and writes `app/fonts/NRKAngular.woff2`, which pages load, and `NRKAngular.woff`, which the share image is drawn from. It needs `fonttools`, `brotli` and `skia-pathops` from `scripts/requirements.txt`.
