# Nikhil Rama Krishna: portfolio

Premium portfolio for Nikhil Rama Krishna, Software Engineer: full-stack, strongest on the backend. These rules apply to every change.

## Concept

One persistent WebGL particle field behind the page. It forms his portrait, then him working at a desk, then breaks apart into the content.

Without WebGL, the page shows a still image drawn from the same dots.

## Look

- Near-black with a deep red glow, off-white text, red `#E5202E` for actions.
- Violet `#B79CFF` is used only for his glasses lenses and focus states.
- One expressive wide grotesque for headings, one quiet sans for text.
- Large type, generous space, precise alignment.
- Dark is the default. The light theme is designed, not just inverted.
- The glow is one continuous background behind the whole page. Never restart it per section or leave a hard edge between sections.

## Avoid

- Identical rounded cards
- Numbered eyebrow labels
- Fake code windows
- Skill percentage bars
- Gradient text
- Custom cursor blobs
- Long loading screens
- Fade-up on every element

Two exceptions, both intentional and both only in Skills:

- Each skill sits in a small bordered card, so the proof wires have an edge to land on.
- The section has a staggered entrance that plays once, the first time it is scrolled to.

Do not carry either into another section. Skill icons stay one colour and turn red when lit; no brand colours.

## Facts

Never invent or add metrics. If a detail is not here, leave it out or ask.

- Arlington, Virginia, open to relocating. nikhilrk3005@gmail.com, github.com/nikhilramakrishna3005, linkedin.com/in/nikhil-rama-krishna3005. Do not show a phone number on the site. The one inside `public/resume.pdf` is approved.
- Title everywhere: "Software Engineer". Describe him as a full-stack software engineer, strongest on the backend.
- Now building: Rhaener AI, founder, since Oct 2026. A personal AI platform that learns how people work, learn and grow. Show it as "Now building", never as a job under experience.
- Software Engineer, Mercedes-Benz R&D, Bengaluru, Aug 2021 to Jul 2024. Gepard: 15 to 20 microservices, 4 production plants. 32+ REST APIs in Java and Spring Boot. One SQL query cut from about 15 minutes to 7 to 8. Team of 12, code reviews, onboarding, Scrum Master.
- Intern, Mercedes-Benz R&D, Apr to Jul 2021: 6 ProdFlix widgets for factory workers.
- Intern, GOGAME, Jan to Mar 2021.
- MS Computer Science, George Washington University, Dec 2026. B.Tech Computer Science, CHRIST University, 2021.
- FairShot: random-draw reservation queue. Java, Spring Boot, PostgreSQL, React. Research prototype, simulated users only. Repo: fairshot.
  - Approved results: when simulated customers are patient, 27.7% of simulated people got a booking, instead of 18.8% with first come, first served. These rates are for simulated people only; bots are measured separately. The median wait for a booking rose from 5 to 157 seconds. If customers leave within a minute, the queue fails.
  - Always say it is a simulation, and always show the benefit and the cost together. Do not use other FairShot figures.
- DialGuard: pre-call policy engine safe under simultaneous requests. Next.js, TypeScript, Neon PostgreSQL. dial-guard.vercel.app needs an access code. Repo: DialGuard.
- TapAct: activity tracker with 1v1 duels and offline sync. Next.js, Supabase. tap-act.vercel.app. Repo: TapAct.
- NutriCart AI: budget meal planner, 2nd place at a hackathon. Next.js, FastAPI, Gemini. Repo: nutricart-ai.
- Leave out TapAct user counts and the 95% test coverage. The resume holds more figures than the site; being in the resume does not make a figure approved.

## Quality

- Works without WebGL
- Respects `prefers-reduced-motion`
- Keyboard accessible
- No horizontal scroll at 360px
- Real text in the HTML

## Project conventions

- `app/` pages, `components/` sections and UI, `lib/` helpers, `lib/particles/` the particle engine, `content/site.ts` all copy and links, `scripts/` image processing, `public/` files the site serves.
- `assets-src/` holds private originals: `nikhil-portrait.png` (the hero portrait is built from it), `portrait.png` (the earlier portrait, no longer used), `desk.png` and `resume.pdf`. Never edit, move, delete or commit them. `portrait.png` stays at 400px; do not upscale it with AI.
- Copy and links come from `content/site.ts`, not from components.
- Live domain: https://nikhil-ramakrishna-portfolio-phi.vercel.app, set as `url` in `content/site.ts`. An older site is live there. This project replaces it at launch, not before, so do not deploy to it until Nikhil says so.
- Colors come from the tokens in `app/globals.css`. Tailwind's default palette is switched off.
- `#E5202E` on either background is below 4.5:1, so use it for fills, underlines and large type, not small text. White on red passes.
- Violet alone is too faint on the light background, so the light focus ring adds a dark outer line. Use the shared `:focus-visible` style.
- Import GSAP and ScrollTrigger from `lib/motion.ts`, and put animation inside `gsap.matchMedia()` with `motionOK`.
- Before finishing: `npm run lint`, `npm run typecheck`, `npm run build`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
