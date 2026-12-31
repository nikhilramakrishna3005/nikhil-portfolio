# Nikhil Rama Krishna: portfolio

Premium portfolio for Nikhil Rama Krishna, Software Engineer: full-stack, strongest on the backend. These rules apply to every change.

## Concept

The hero draws his portrait in square pixels. As the page scrolls, those squares travel into a dotted scene of him working at his desk, in "What I do". One WebGL particle field carries them across both sections. The sections after that are designed sheets with small canvas pictures in them.

Without WebGL, the page shows still images drawn from the same dots.

Every heading, paragraph, label, number, link and button is HTML. Only the animated pictures are canvas.

## Look

There are two designed themes. Dark is the default, and the light theme is designed, not just inverted.

Dark, red and gold:

- Matte black `#080808`, fluted, off-white text `#F3ECE8`, red `#E5202E` for actions. The warmer near-black `#0A0607` is still the token `--ground`: colours are mixed from it and the pictures draw with it, but it is not the page's fill.
- Gold `#E9C37B` is the token `--gold`. It is allowed only where the designs mark something in gold: a section label, a key number or a count, the focus ring, a glow, the light of his monitor while the second panel of "What I do" is on, the italic end of the quote in Contact, and in the bar the resume link and the theme's pull cord. It is not a colour for headings or body text, and not a second action colour.
- Key numbers are red, from `--number`, unless the design sets that one in gold.
- Violet `#B79CFF` is used only for his glasses lenses and for the focus ring in the hero.

Light, oat, forest and tomato:

- Oat paper `#F2EBDC`, fluted very faintly, forest ink `#144333`, tomato `#F2462E` for actions.
- No gold on paper: `--gold` is forest there, so what is gold on dark is forest on light. No violet either, apart from the hero's focus ring: his lenses are ink.
- A deeper tomato, `#C0321C`, is the token `--action-deep`, on paper only. It is for small tomato text, the italic end of the quote in Contact, and the fill of a tomato button with white words. Large type, his role, the particles and the glows keep `#F2462E`.
- Glows are tomato laid over the paper, never added light.

Both themes:

- Fonts: NRK Angular, the site's own display face, for display text (`font-display` for a heading or a title, `font-label` for a small label). Hanken Grotesk for text. JetBrains Mono for counts and readouts (`font-mono`). Playfair Display italic for one word on the whole site, "talk." in Contact (`font-serif`). The quote in Contact and the charm's speech bubble are set in a serif the screen already has, Georgia or Times New Roman (`font-quote`), so no file is loaded for them. Do not add another.
- NRK Angular has capitals only and one weight, and whatever is set in it is set in capitals by the stylesheet: the copy in `content/site.ts` stays as written. It is for the hero's name, every section heading, project and card titles, the numbered labels and the other small labels, the bar and its menus, buttons and links that act as buttons, the hero's tagline and its row of links, and key numbers. Paragraphs, descriptions, captions, lists of skills, the email address, a link whose words are an address, the quote, and anything longer than about a line stay in Hanken Grotesk. The red pixel role is not type and is never set in it.
- Its spacing goes by size, from the `--track` lengths in `app/globals.css`: closer than drawn for the name and the large headings, as drawn for titles, let out for controls and more for small labels.
- Large type, generous space, precise alignment.
- The page's ground is fluted: fine upright flutes, 18 pixels each, as one background behind the whole page, on both themes. It is still and evenly lit, with no glow of its own. Sections, pictures and canvases set no background, so it runs behind all of them with no seam. On paper no tone of it is darker than the paper. It is one flute, drawn once and repeated, and the script in the page's head keeps that flute a whole number of the screen's own pixels: so every flute is the same, and no slow pattern shows across them at any zoom.
- The keychain charm on the pull cord is approved artwork. It keeps its own colours in both themes, and only the shadow under it changes. Its speech bubble has colours of its own too: a dark fill with warm gold words on dark, ivory with forest words on paper.

## Page

The home page, in order. Every section after the hero has a numbered label over its heading, in the display face, written "01 / EXPERTISE". The numbers follow the order below, and the label is gold where marked and red elsewhere.

- Hero: his name at the back in the display face, as the approved mockup `assets-src/reference/blanka/Blanka-Matte-Black.png` sets it, the portrait over it, and "Software Engineer" under his collar in the same square pixels, in red: the approved bold lettering, `assets-src/reference/bold-pixel/Pixel-Role.svg`, whose letters are cut at an angle as the display face's are, on a grid finer than the portrait's. Under that the tagline, "I build full-stack apps that stay correct when everyone clicks at once.", on a line of its own, then a thin divider, then one row with the actions: "View work", the resume, his profiles and the theme switch. On a phone, under 600px wide, the hero follows the approved phone target, `assets-src/reference/phone-hero/Phone-Hero-Target.png`, which shows a screen 440 by 770. The name is at the top and starts at the left margin as on every screen, with "Krishna" three quarters of the screen across and the top of its letters about 4.5% of the screen's height under the top of the screen. The portrait is right under it, the top of his hair about 4% of the height under the name. Under the portrait the role stays on one line inside the tagline's margins, and "View work" and the resume are two quiet outlined buttons 40px tall on one row, with his profiles and the theme switch on a row under them, their words about 4.5% of the height over the foot of the screen. All of it is on one screen. Room a taller screen has over goes into the spaces under the portrait, never over the name, and on a screen with less room every space is smaller by the same share. The portrait there keeps the size it first had on each phone and is never made larger to fill room. The particle flow meets it level with the middle of his eyes: each end touches the outer edge of his hair there, no more than about 6px away, and never runs in over his hair or across his face.
- 01 / EXPERTISE, "What I do", gold label: the desk scene, with two panels of text beside it that take turns.
- 02 / FEATURED PROJECT: FairShot, with its live demo, the research results and the trade-off.
- 03 / SELECTED PROJECTS, "More work": DialGuard, TapAct and NutriCart AI, each with a small demo, and "Now building" under them.
- 04 / CAREER, "Experience": Mercedes-Benz R&D at length, with the SQL runtime picture, then the internships and the degrees.
- 05 / TECHNICAL SKILLS, "Skills": the projects as a row of tabs over every skill in five columns.
- 06 / CONTACT, "Let's talk.", gold label: the address, the links, and the envelope picture. His quote stands centred just over the rule of the last line, "“Another day to be the best. Nothing less.”", with its last two words in italic. On a phone it is under the links.

The full projects are on `/projects`. Any other address shows the 404 page: the site's look in both themes, the bar, and a link home.

Navigation is one glass bar fixed to the top of the screen. While any of the hero is on the screen the bar, its cord and the charm are hidden: invisible, inert and out of the pointer's way. It comes in once the hero's bottom edge is a bar's height above the top of the screen, and scrolling done inside the hero does not count toward its shape. A page with no hero, like `/projects`, always has it. It has two shapes:

- Opened out, after scrolling down about 36px: as wide as the screen, with his name, the sections, Projects and Resume. A red line slides under the section being read, and a thin line along its foot shows how far down the page is.
- Drawn in, after scrolling up about 44px: a small capsule in the middle with "NRK" and a Menu button, which opens it out again.

A link to a place on the page opens it out and keeps it so until the page arrives. It also keeps its shape while the pointer or the keyboard is in it. The theme's pull cord hangs from its right edge in both shapes, with a sun or a moon on it for the theme it changes to and a keychain charm on its end: a pull on the charm or the cord, a click, Enter or Space changes the theme, and the hero keeps its own switch. Each time the cord changes the theme, the charm says its line in a small speech bubble to its left, with a short tail pointing at it: it comes in after a moment, stays about three seconds and fades, and taking hold of the cord again puts it away at once. The hero's switch never shows it. The bubble is HTML, takes no pointer, follows the charm in both shapes of the bar and is smaller with the smaller charm, its words never under 14px. It stays on the screen, and never lies over the bar's links or the Menu button. It is read out once, politely. Its words are beside the charm in `content/site.ts`. With the page at rest on a section's top, or held in "What I do", the charm never lies over a section's words, in either shape of the bar, and its lowest point is at least 16px above the words under it. That room comes from the space over each section's first line. Below 1000px the links are in a list that the hamburger opens, and Menu opens it too. Opening the list moves focus to its first link, Tab stays inside it, and Escape closes it and returns focus to the button that opened it. Cmd+K, or Ctrl+K, opens a menu to jump anywhere. On wide screens the GitHub and LinkedIn icons stay at the foot of the screen on the left.

From 760px wide, each section from Featured on is exactly one screen tall, and its first line starts under the bar opened out, with space between. Keep it so. On a phone they are taller, and Contact is never shorter than the screen.

When a scroll with the wheel or a finger ends within about 22% of a screen of a section's top, the page eases to that top. The tops are the hero's, the start of "What I do" and each section after it, never a place inside one. A scroll that leaves a top is never pulled back. Nothing is pulled with the keyboard, while the cord is held, or under reduced motion. A link to a section lands on its top exactly.

## Pictures and controls

The pictures run by themselves and have no visible controls. A demo or an animation loops for as long as it is on screen, with no Play, Pause, Replay or slider beside it.

- FairShot's demo has nothing to press. It shows both rules side by side and starts the first time it is scrolled to. Then it loops: the run of 5.6 seconds, about 3 seconds on its finished frame with the final counts, a short fade back to how it began, and the run again with the counts at 0. It waits while it is off screen or the tab is hidden, and goes on from where it was.
- The SQL runtime picture in Experience and the envelope in Contact loop with nothing to press.
- Skills has nothing to press either. Pointing at a project's tab, or moving to it with the keyboard, shows that project's skills. Pointing at a skill shows only that skill and the tabs of the projects that used it. A tap does the same on a touch screen, and a tap beside them lets go. Left alone, it shows each project in turn, every 4 seconds.
- In "What I do" the two panels take turns. Pointing at a panel holds it and pressing it keeps it. The panel has no button drawn on it. On dark, the light of his monitor follows the panel that is on: red with the first, gold with the second, at the same size and strength. It crosses from one to the other in step with the panels, and the still image does the same. On paper it is tomato with both. The label and the network on his monitor's screen never show two at once: when the panels change over, what is there fades out all the way, in about 180ms, and only then does the other fade in, in about 220ms.

The exception, and the only one:

- Each More Work demo keeps its one action button. The three loop by themselves, and More Work has no Pause.

Where motion is not welcome, each picture stands still on its finished frame, and nothing takes turns.

## Avoid

- Identical rounded cards
- Fake code windows
- Skill percentage bars
- Skill icons in brand colours
- Gradient text
- Custom cursor blobs
- Long loading screens
- Fade-up on every element

## Facts

Never invent or add metrics. If a detail is not here, leave it out or ask.

- Arlington, Virginia, open to relocating. nikhilrk3005@gmail.com, github.com/nikhilramakrishna3005, linkedin.com/in/nikhil-rama-krishna3005. Do not show a phone number on the site. The one inside `public/resume.pdf` is approved.
- Title everywhere: "Software Engineer". Describe him as a full-stack software engineer, strongest on the backend.
- Now building: Rhaener AI, founder, since Oct 2026. A personal AI platform that learns how people work, learn and grow. Show it as "Now building", never as a job under experience.
- Software Engineer, Mercedes-Benz R&D, Bengaluru, Aug 2021 to Jul 2024. Gepard: 15 to 20 microservices, 4 production plants. 32+ REST APIs in Java and Spring Boot. One SQL query cut from about 15 minutes to 7 to 8. Team of 12, code reviews, onboarding, Scrum Master.
- Intern, Mercedes-Benz R&D, Apr to Jul 2021: 6 ProdFlix widgets for factory workers.
- Intern, GOGAME, Jan to Mar 2021.
- MS Computer Science, George Washington University, Dec 2026. B.Tech Computer Science, CHRIST University, 2021.
- FairShot: random-draw reservation queue. Java, Spring Boot, PostgreSQL, React, Docker, k6. Research prototype, simulated users only. Repo: fairshot.
  - Approved results: when simulated customers are patient, 27.7% of simulated people got a booking, instead of 18.8% with first come, first served. These rates are for simulated people only; bots are measured separately. The median wait for a booking rose from 5 to 157 seconds. If customers leave within a minute, the queue fails.
  - The same result as one more figure: a relative improvement of +47.3%. It is shown beside the two rates it comes from, never alone.
  - The live demo on the home page is its own illustrative simulation, and is labelled so: 200 applicants, 160 people and 40 bots, for 40 slots. Its counts are not research results.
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

- `app/` pages, `components/` sections and UI, `lib/` helpers, `lib/particles/` the particle engine, `lib/canvas/` what the canvas pictures share, `lib/share/` the image shown when the site is shared, `lib/meta.ts` each page's metadata, `content/site.ts` all copy and links, `scripts/` image processing, `public/` files the site serves.
- `assets-src/` holds private originals: `nikhil-portrait.png` and `portrait-pixels.json` (the hero portrait), `portrait.png` (the earlier portrait, no longer used), `desk.png`, `resume.pdf` and `reference/` (the section designs, in `reference/blanka/` the display face's original and the approved matte hero, and in `reference/bold-pixel/` the role's lettering and the mockup that shows it in place). Never edit, move, delete or commit them. `portrait.png` stays at 400px; do not upscale it with AI.
- The desk scene's points, stills and cover in `public/particles/` are built by `scripts/build_particles.py` from `assets-src/desk.png`. Fix the script and rebuild; do not edit its output or patch the scene at runtime.
- The display face in `app/fonts/` is built by `npm run font` (`scripts/build_font.py`) from `assets-src/reference/blanka/NRK-Angular.ttf`, which has only the letters, a hyphen and a full stop. The script adds the digits, punctuation, signs, arrows and kerning, and writes the WOFF2 the pages load, the WOFF the share image is drawn from, and `lib/fonts/angular.json`, the list of its characters. A character the copy needs is added in the script, never by editing the files, and `npm test` fails if the copy uses one the face lacks. A measure in `app/globals.css` that is a width of words in em was measured from this face as it is spaced there: measure it again if the words or the spacing change.
- His role's lettering, `lib/portrait/role-pixels.json`, is read by `npm run role` (`scripts/build_role.py`) from `assets-src/reference/bold-pixel/Pixel-Role.svg`: a cell for each square of the drawing. To change the lettering, replace the drawing and run it. Do not edit the file, and do not draw letters in code. The hero is laid out by the role's place, `ROLE_PLACE` in `lib/portrait/role.ts`, and not by the lettering, which is drawn in the middle of that place, as wide as it or nearly, at a cell that is a whole number of the screen's own pixels. So every square is sharp and the same as the next, down to a pixel and a half on a phone, and nothing else on the page moves with the lettering.
- The charm's files in `public/keychain/` are built by `npm run keychain` (`scripts/build_keychain.py`) from `public/keychain/source.*`, at the sizes set under `nav.charm` in `content/site.ts`. To change the artwork, replace the source, run it, and move the pivot there if its ring is elsewhere. Do not edit its output, and never redraw, regenerate or upscale the artwork.
- The screenshots in `public/work/` are built by `scripts/build_work_shots.py` from `scripts/work-sources/`. Do not edit its output.
- Copy and links come from `content/site.ts`, not from components.
- The site's title is "Nikhil Rama Krishna | Software Engineer" and its description, for search engines and link previews, is `description` in `content/site.ts`: longer than the hero's tagline, and never shown on the page. A page's metadata comes from `pageMeta` in `lib/meta.ts`, with its canonical address. The share image and the Apple icon are drawn at build time, from the portrait's grid and `app/icon.svg`. They are never screenshots.
- Live domain: https://nikhil-ramakrishna-portfolio-phi.vercel.app. It is what `url` in `content/site.ts` is unless `NEXT_PUBLIC_SITE_URL` is set, which replaces it when the site is built. An older site is live there. This project replaces it at launch, not before, so do not deploy to it until Nikhil says so.
- Colors come from the tokens in `app/globals.css`, which are set once for each theme. Tailwind's default palette is switched off.
- Red `#E5202E` on the dark ground and tomato `#F2462E` on the paper are both below 4.5:1, so use them for fills, underlines and large type, not small text. Small red text takes `--number`: the red a step lighter on dark, the deeper tomato on paper. A button with white words is filled with `--action-fill`: the red on dark, the deeper tomato on paper, where white on `#F2462E` does not pass. Flag any other contrast failure, and do not change the brand colours to fix it.
- Use the shared `:focus-visible` styles. The hero's ring is violet, with a forest outer line on paper, where violet alone is too faint. The sections under the hero and the bar use `--ring`, which is gold on dark and forest on light.
- A canvas picture is a `Board` from `lib/canvas/`, put on the page with `usePicture`. It reads its colours from the theme's tokens and stops when it is off screen.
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
