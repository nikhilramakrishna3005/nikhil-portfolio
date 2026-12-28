/** All copy and links for the site. Facts come from AGENTS.md; add nothing that is not there. */

import type { Mode } from "@/lib/seats/simulate";
import type { Phase } from "@/lib/seats/picture";
import type { ShotName } from "@/lib/work/shots";

export type Link = { label: string; href: string };

/** A job shown in a line or two. */
export type Role = {
  title: string;
  company: string;
  period: string;
  summary?: string;
};

export type Degree = { degree: string; school: string; date: string };

/** One side of a comparison of two durations. `minutes` is what the picture draws: one length, or a range. */
export type Duration = { label: string; value: string; minutes: number | [number, number] };

/**
 * The key numbers of a sentence, as they stand in it, set in red. A few to a section at most, and
 * only figures AGENTS.md approves.
 */
export type Figures = string[];

export type ExperienceCopy = {
  heading: string;
  /** The job shown at length. Its id is its address on the page. */
  main: Role & {
    id: string;
    location: string;
    facts: { label: string; text: string; figures?: Figures }[];
    /** One change, shown as two rows of dots on one scale. The faster time is its key number. */
    query: { label: string; before: Duration; after: Duration; scale: string };
  };
  earlier: { label: string; roles: Role[] };
  education: { label: string; degrees: Degree[] };
};

/** A skill and where it was used: a project's chapter on the projects page, or a job on the home page. */
export type Skill = { name: string; proof: Link[] };

export type SkillsCopy = {
  heading: string;
  /** Says what the links beside each skill are. */
  note: string;
  /** The row of chips over the grid: the job and the projects that prove skills, each with how many. */
  proofs: {
    /** Names the row for a screen reader. */
    label: string;
    /** In the order their chips stand in. */
    items: Link[];
    /** Read after a chip's name in place of the bare number. Takes {count}. */
    counted: Template;
    /** Shown under the chips on a phone, where there is no pointer to hover with. */
    hint: string;
    /** The link that takes its place once a chip has been tapped. Takes {name}. */
    open: Template;
  };
  /** Skills grouped by what he does with them. */
  groups: { title: string; skills: Skill[] }[];
};

export type ContactCopy = {
  /** Its two lines. */
  heading: [string, string];
  /** The button beside the address, the same once it has worked, and what is said if it cannot. */
  copy: string;
  copied: string;
  failed: string;
  /** Names the list of links under the address, and gives the profiles in it. The resume follows them. */
  links: string;
  profiles: Link[];
};

/**
 * A link in the bar. `room` says how wide the screen has to be for it: "some" from a tablet up,
 * "most" on a desktop. Without it the link is always there. `work` marks a section about projects:
 * on the projects page the way back home stands in its place.
 */
export type BarLink = Link & { room?: "some" | "most"; work?: boolean };

export type NavCopy = {
  /** Names the bar. */
  label: string;
  /** His name, which leads to the top of the home page. */
  top: Link;
  /** The way back home, shown on every other page. */
  home: Link;
  /** The home page's sections the bar lists, in page order. The one being read is marked. */
  sections: BarLink[];
  /** The projects page. */
  projects: Link;
  menu: {
    /** The button that opens the menu, and the keys that do the same on a Mac and elsewhere. */
    open: string;
    keys: { mac: string; other: string };
    /** Names the menu, and stands in its empty search field. */
    title: string;
    search: string;
    groups: { sections: string; projects: string; actions: string };
    /** The first line: the top of the home page, as it is named on that page and on any other. */
    top: string;
    home: string;
    /** Every section of the home page the menu can jump to, in page order. */
    sections: Link[];
    /** The projects page as a whole, listed before each project. */
    allProjects: string;
    /** The two actions, and what is said once the address has been copied, or could not be. */
    copyEmail: string;
    copied: string;
    failed: string;
    openResume: string;
    /** Shown when nothing matches what was typed. */
    empty: string;
    /** The keys that work in the menu, shown along its foot. */
    hints: { move: string; choose: string; close: string };
  };
};

/** One kind of work, said in a sentence. */
export type Practice = { title: string; text: string };

export type NowBuilding = {
  label: string;
  name: string;
  role: string;
  since: string;
  /** The role and the date in one line, with {role} and {since} filled in. */
  byline: string;
  summary: string;
};

/** Every field is required, so a benefit can never be shown without its cost. */
export type SimulationResult = {
  setting: string;
  benefit: string;
  cost: string;
  limit: string;
  /** One from the benefit and one from the cost, so neither stands out over the other. */
  figures: Figures;
};

export type Project = {
  name: string;
  summary: string;
  stack: string[];
  repo: Link;
  /** `access` is how to get in where the live site asks for a code. */
  live?: Link & { note?: string; access?: Link };
  note?: string;
  noteFigures?: Figures;
  result?: SimulationResult;
};

/** A project whose research result may be quoted. */
export type Researched = Project & { result: SimulationResult };

/** A real screenshot from the project's repository or its live site. Never a drawn one. */
export type Screenshot = {
  /** The whole screen. It is always shown whole. */
  file: ShotName;
  /** Taken on a phone-sized screen, and shown in the outline of a phone. Any other is shown in the outline of a browser window. */
  phone?: boolean;
  /** Read out in place of the picture. */
  alt: string;
  caption: string;
};

/** One stop on a request's way through a system. */
export type Stop = { name: string; text: string };

/** A project shown at length on the projects page. Every sentence comes from its repository. */
export type Chapter = Project & {
  /** Its address on the page. */
  id: string;
  /** One sentence each: what goes wrong without it, and the hardest engineering decision in it. */
  problem: string;
  decision: string;
  shot: Screenshot;
  /** "How it works": the stops one request passes, in order, and a line on what follows. */
  path: Stop[];
  after: string;
  /** Where it can be tried, for a project with no live site. */
  demo?: Link;
};

/** The projects page. */
export type WorkCopy = {
  heading: string;
  /** For search results and link previews. */
  description: string;
  /** The way back to the home page, at the foot. The bar holds one the whole way down. */
  back: Link;
  /** Names the list of links to the chapters. */
  index: string;
  /** Each stands right over the sentence or list it names. */
  labels: { problem: string; decision: string; stack: string };
  /** Opens the diagram. */
  how: string;
  /** Names the diagram, with the project's {name} filled in. */
  path: string;
  /** Follows the name of a repository in a link to it. */
  source: string;
  chapters: Chapter[];
  /** Shown smaller, in one row after the chapters. Its id is its address on the page. Its note is its result. */
  more: Project & { id: string; detail: string };
};

/**
 * Text with {names} in it, which the demo fills in as it runs: {contenders}, {seats}, {bots},
 * {people}, {seconds}, {left} and {rule}. Every number that goes in comes from the browser simulation.
 */
export type Template = string;

/** The seat demo. Its numbers are its own. The research result is quoted apart from it. */
export type SeatsCopy = {
  /** Says what the demo is: a live demo of the project. */
  label: string;
  /** And what kind, so its numbers are not taken for research. */
  note: string;
  /** Text read out for the picture. */
  picture: string;
  /** `left` names the crowd once the seats are gone: those who did not get one, back where they stood. */
  zones: { crowd: string; queue: string; gate: string; seats: string; left: Template };
  rule: string;
  /** For each rule: its name, what it does, and the button that runs it once the other has run. */
  modes: Record<Mode, { name: string; rule: Template; run: string }>;
  bots: { label: string; value: Template; spoken: Template };
  start: string;
  replay: string;
  /** While the demo plays by itself, Start pauses it. Once paused mid-run, it plays the run on. */
  pause: string;
  play: string;
  reset: string;
  /** Over the picture: whether the rule on show is running, paused or standing still, then its name. */
  now: { running: string; paused: string; showing: string };
  kinds: { people: string; bots: string };
  /** Shown in place of the results until a rule has run. */
  compare: string;
  /** One line under the picture, before a run and at each step of it. "done" is the result, under the results. */
  status: Record<Phase, string> & { ready: Template; done: Template };
  /** Read out by screen readers as a run goes on. */
  spoken: { started: Template; tally: Template; reset: string };
  /** Shown once both rules have run. */
  summary: string;
};

/** The featured project: what it is, the problem, the demo to try, and the research result in a line. */
export type FeaturedCopy = {
  /** Names the section. */
  label: string;
  project: Researched;
  /** One sentence: what goes wrong. */
  problem: string;
  demo: SeatsCopy;
  /** Names the research result. */
  research: string;
  /** Its repository, and its chapter on the projects page. */
  code: Link;
  details: Link;
};

/*
 * The small animation on a tile, built from the project's own idea. `alt` is read out in its place.
 * The rest are the few words drawn in it.
 */
/** Two reps press call at once with one attempt left. Only one call goes through. */
export type CallsScene = {
  kind: "calls";
  alt: string;
  /** Over the contact, before and after the attempt is taken. */
  left: string;
  none: string;
  /** On each button, and under it. */
  call: string;
  reps: [string, string];
  allowed: string;
  blocked: string;
};
/** A timer runs at the centre of a ring, which fills as the time adds up. */
export type OrbitScene = { kind: "orbit"; alt: string; activity: string };
/** Groceries fill a basket while a budget is spent, and stop short of going over it. */
export type BasketScene = { kind: "basket"; alt: string; budget: string; within: string; over: string };

/** A project in a few lines on the home page. It leads to its chapter on the projects page. */
export type Tile = {
  id: string;
  name: string;
  /** One line. */
  summary: string;
  figures?: Figures;
  stack: string[];
  href: string;
  scene: CallsScene | OrbitScene | BasketScene;
};

export type MoreWorkCopy = {
  heading: string;
  /** The button to the projects page. */
  all: Link;
  tiles: Tile[];
};

export type Site = {
  /** Live address, used for link previews. */
  url: string;
  name: string;
  role: string;
  /** Under the role in the hero: its sentences, which a narrow line breaks between, not inside. */
  statement: string[];
  /** The page's meta description. */
  description: string;
  location: string;
  availability: string;
  email: Link;
  profiles: Link[];
  /** Names the column of profile icons fixed at the foot of the screen once the hero has gone. */
  sideLinks: string;
  resume: Link & { format: string };
  /** The hero's button, which leads to the featured project. */
  work: Link;
  /** Text read out for the hero's portrait, which is drawn in squares. */
  pixelPortrait: string;
  whatIDo: {
    heading: string;
    /** Text read out for the picture of him at his desk. */
    scene: string;
    practices: Practice[];
  };
  featured: FeaturedCopy;
  moreWork: MoreWorkCopy;
  nowBuilding: NowBuilding;
  projects: WorkCopy;
  experience: ExperienceCopy;
  skills: SkillsCopy;
  contact: ContactCopy;
  nav: NavCopy;
};

const github = "https://github.com/nikhilramakrishna3005";
const email = "nikhilrk3005@gmail.com";

/** The site's pages. */
export const pages = { home: "/", projects: "/projects" };

/** Addresses on a page. Each section sets its own from here, so a link to it cannot go stale. */
export const ids = {
  featured: "featured",
  moreWork: "more-work",
  fairShot: "fairshot",
  dialGuard: "dialguard",
  tapAct: "tapact",
  nutriCart: "nutricart-ai",
  experience: "experience",
  mercedes: "mercedes-benz",
  skills: "skills",
  contact: "contact",
};

/*
 * Every link inside the site is written in full, page and place: "/#skills", "/projects#tapact".
 * The page it is shown on shortens it to the place alone where that is on the same page. See lib/nav/href.ts.
 */
const onHome = (id: string) => `${pages.home}#${id}`;
const onProjects = (id: string) => `${pages.projects}#${id}`;

/** Where a skill was used. Each leads to that project's chapter or to that job. */
const at = {
  mercedes: { label: "Mercedes-Benz R&D", href: onHome(ids.mercedes) },
  fairShot: { label: "FairShot", href: onProjects(ids.fairShot) },
  dialGuard: { label: "DialGuard", href: onProjects(ids.dialGuard) },
  tapAct: { label: "TapAct", href: onProjects(ids.tapAct) },
  nutriCart: { label: "NutriCart AI", href: onProjects(ids.nutriCart) },
} satisfies Record<string, Link>;

const profiles = {
  github: { label: "GitHub", href: github },
  linkedin: { label: "LinkedIn", href: "https://www.linkedin.com/in/nikhil-rama-krishna3005" },
} satisfies Record<string, Link>;

/** The home page's sections a visitor can jump to, as the menu names them. */
const sections = {
  featured: { label: "Featured project", href: onHome(ids.featured) },
  moreWork: { label: "More work", href: onHome(ids.moreWork) },
  experience: { label: "Experience", href: onHome(ids.experience) },
  skills: { label: "Skills", href: onHome(ids.skills) },
  contact: { label: "Contact", href: onHome(ids.contact) },
} satisfies Record<string, Link>;

const fairShot: Researched = {
  name: "FairShot",
  summary: "Random-draw reservation queue.",
  stack: ["Java", "Spring Boot", "PostgreSQL", "React"],
  repo: { label: "fairshot", href: `${github}/fairshot` },
  note: "Research prototype, simulated users only.",
  result: {
    setting: "In a simulation with patient customers",
    benefit:
      "27.7% of simulated people got a booking, instead of 18.8% with first come, first served.",
    cost: "The median wait for a booking rose from 5 to 157 seconds.",
    limit: "If customers leave within a minute, the queue fails.",
    figures: ["27.7%", "157"],
  },
};

export const site: Site = {
  url: "https://nikhil-ramakrishna-portfolio-phi.vercel.app",
  name: "Nikhil Rama Krishna",
  role: "Software Engineer",
  statement: ["Full-stack apps that stay correct when everyone clicks at once.", "Faster with AI."],
  description: "Full-stack software engineer in Arlington, Virginia, strongest on the backend. Open to relocating.",
  location: "Arlington, Virginia",
  availability: "Open to relocating",
  email: { label: email, href: `mailto:${email}` },
  profiles: [profiles.github, profiles.linkedin],
  sideLinks: "Profiles",
  resume: { label: "Resume", href: "/resume.pdf", format: "PDF" },
  work: { label: "View work", href: onHome(ids.featured) },
  pixelPortrait: "Portrait of Nikhil Rama Krishna, drawn in square pixels.",
  whatIDo: {
    heading: "What I do",
    scene: "Nikhil Rama Krishna typing at a desk, drawn in dots.",
    practices: [
      {
        title: "Full-stack engineering",
        text: "I build APIs, data models and services in Java, Spring Boot and Python, and the interfaces on top in React and Next.js, and test what happens when many requests arrive at once.",
      },
      {
        title: "AI products",
        text: "I build AI into working products, like NutriCart AI, which plans meals and groceries around a budget.",
      },
    ],
  },
  featured: {
    label: "Featured project",
    project: fairShot,
    problem: "Bots take scarce appointment slots because they are faster than people.",
    demo: {
      label: "Live demo of my project",
      note: "A simplified simulation that runs in your browser.",
      picture:
        "Dots leave a crowd, queue at a gate and fill a block of seats. People are off-white dots, bots are red dots. Those left without a seat go back to where they stood.",
      zones: { crowd: "Crowd", queue: "Queue", gate: "Gate", seats: "Seats", left: "{left} without a seat" },
      rule: "Rule",
      modes: {
        "first-come": {
          name: "First come, first served",
          rule: "Whoever reaches the gate first gets in first.",
          run: "Run first come, first served",
        },
        draw: {
          name: "Random draw",
          rule: "Everyone who arrives in the first {seconds} seconds joins the queue. A draw then sets the order.",
          run: "Run random draw",
        },
      },
      bots: {
        label: "Bots",
        value: "{bots} of {contenders}",
        spoken: "{bots} bots, {people} people",
      },
      start: "Start",
      replay: "Replay",
      pause: "Pause",
      play: "Play",
      reset: "Reset",
      now: { running: "Now running", paused: "Paused", showing: "Showing" },
      kinds: { people: "People", bots: "Bots" },
      compare: "Run both rules to compare.",
      status: {
        ready: "{contenders} dots, {seats} seats. Press Start.",
        open: "Gate open.",
        window: "Window open. Everyone who arrives now joins the queue.",
        drawing: "Window closed. Drawing the order.",
        entering: "Gate open. Entering in drawn order.",
        sold: "Sold out.",
        done: "Sold out. People got {people} of {seats} seats, bots got {bots}.",
      },
      spoken: {
        started: "{rule} started.",
        tally: "People {people}, bots {bots}.",
        reset: "Reset.",
      },
      summary: "Same crowd, same arrival times. Only the rule changed.",
    },
    research: "FairShot research result",
    code: { label: "Code", href: fairShot.repo.href },
    details: { label: "Full project details", href: onProjects(ids.fairShot) },
  },
  moreWork: {
    heading: "More work",
    all: { label: "See all projects", href: pages.projects },
    tiles: [
      {
        id: ids.dialGuard,
        name: "DialGuard",
        summary: "Pre-call policy engine safe under simultaneous requests.",
        stack: ["Next.js", "TypeScript", "Neon PostgreSQL"],
        href: onProjects(ids.dialGuard),
        scene: {
          kind: "calls",
          alt: "Two reps press call at the same moment with one attempt left. One call goes through and the other is blocked.",
          left: "1 attempt left",
          none: "0 attempts left",
          call: "Call",
          reps: ["Rep 1", "Rep 2"],
          allowed: "Allowed",
          blocked: "Blocked",
        },
      },
      {
        id: ids.tapAct,
        name: "TapAct",
        summary: "Activity tracker with 1v1 duels and offline sync.",
        stack: ["Next.js", "Supabase"],
        href: onProjects(ids.tapAct),
        scene: {
          kind: "orbit",
          alt: "A timer runs at the centre of a ring, which fills as the time adds up.",
          activity: "Coding",
        },
      },
      {
        id: ids.nutriCart,
        name: "NutriCart AI",
        summary: "Budget meal planner. 2nd place at a hackathon.",
        figures: ["2nd"],
        stack: ["Next.js", "FastAPI", "Gemini"],
        href: onProjects(ids.nutriCart),
        scene: {
          kind: "basket",
          alt: "Groceries drop into a basket while a budget is spent. The one that would go over the budget is left out.",
          budget: "Budget",
          within: "Within budget",
          over: "Over budget",
        },
      },
    ],
  },
  nowBuilding: {
    label: "Now building",
    name: "Rhaener AI",
    role: "Founder",
    since: "Oct 2026",
    byline: "{role}, since {since}.",
    summary:
      "A personal AI platform that learns how people work, learn and grow.",
  },
  projects: {
    heading: "Projects",
    description:
      "FairShot, DialGuard, TapAct and NutriCart AI: the problem each one solves, its hardest decision, its stack and how it works.",
    back: { label: "Back to home", href: pages.home },
    index: "Projects",
    labels: { problem: "Problem", decision: "Hardest decision", stack: "Stack" },
    how: "How it works",
    path: "The path of one request through {name}",
    source: "on GitHub",
    chapters: [
      {
        ...fairShot,
        id: ids.fairShot,
        problem:
          "When scarce appointments go to whoever sends the first request, people refreshing a page by hand lose to automation.",
        decision:
          "The queue lives in PostgreSQL beside the seats, not in Redis, so using an admission and holding a seat is one transaction: both happen or neither does.",
        shot: {
          file: "fairshot-waiting-room",
          alt: "FairShot waiting room. A ring counts down to the draw, beside the words: You're in. The draw is pending.",
          caption:
            "The waiting room. The order is drawn when registration closes, so joining first gives no advantage.",
        },
        path: [
          { name: "Browser", text: "The React app joins the queue while registration is open." },
          { name: "nginx", text: "Serves the app and passes API calls on to the server." },
          {
            name: "Spring Boot, admission",
            text: "Keeps the queue. Each account gets one entry, and joining early earns no better rank.",
          },
          {
            name: "Spring Boot, allocator",
            text: "Runs on a timer: draws the order once registration closes, then admits a few at a time, in rank order.",
          },
          { name: "PostgreSQL", text: "Using the admission and holding the seat happen in one transaction." },
        ],
        after: "If a hold ends unpaid, the seat is offered to the next person in line, not to the fastest request.",
        demo: { label: "Try the live demo and see its results", href: onHome(ids.featured) },
      },
      {
        name: "DialGuard",
        summary: "Pre-call policy engine safe under simultaneous requests.",
        stack: ["Next.js", "TypeScript", "Neon PostgreSQL"],
        repo: { label: "DialGuard", href: `${github}/DialGuard` },
        live: {
          label: "dial-guard.vercel.app",
          href: "https://dial-guard.vercel.app",
          note: "Needs an access code.",
          access: { label: "Ask for one by email", href: `mailto:${email}` },
        },
        id: ids.dialGuard,
        problem:
          "Before a sales rep dials, something has to check calling hours, call limits and opt-outs, and say why a call is stopped.",
        decision:
          "Each decision locks the person being called, not the rep or the number, so two reps can never both take the last allowed attempt.",
        shot: {
          file: "dialguard-race",
          alt: "DialGuard scenario: two reps, one attempt left. One rep's answer reads Checks passed, got the last attempt. The other reads Don't call, this contact has reached today's call limit.",
          caption:
            "Two reps press call at the same moment with one attempt left. Only one gets it. Made-up people, simulated calls.",
        },
        path: [
          {
            name: "Dial screen",
            text: "A rep presses call. The request carries a unique key, so a retry never counts twice.",
          },
          { name: "API route", text: "Checks the session and the input before any query runs." },
          {
            name: "Transaction",
            text: "Locks the request's key, then the contact. Other requests for that person wait.",
          },
          {
            name: "Policy engine",
            text: "Pure functions with no database and no clock of their own: allowed, blocked or review.",
          },
          {
            name: "Neon PostgreSQL",
            text: "Saves the decision with its evidence and, only if allowed, reserves the attempt.",
          },
        ],
        after: "Decisions cannot be changed or deleted. Each keeps the facts and policy versions behind it.",
      },
      {
        name: "TapAct",
        summary: "Activity tracker with 1v1 duels and offline sync.",
        stack: ["Next.js", "Supabase"],
        repo: { label: "TapAct", href: `${github}/TapAct` },
        live: {
          label: "tap-act.vercel.app",
          href: "https://tap-act.vercel.app",
        },
        id: ids.tapAct,
        problem:
          "A time tracker has to keep working offline and on several devices, without ever counting the same minutes twice.",
        decision:
          "Devices sync the timer segments themselves, not daily totals, because two devices' 30 minutes may be the same 30 minutes.",
        shot: {
          file: "tapact-orbit",
          phone: true,
          alt: "TapAct on a phone. A ring shows today's tracked time as coloured arcs, with a Coding timer running at its centre.",
          caption: "The day orbit. Each activity's time today is an arc against the daily target.",
        },
        path: [
          { name: "Tap", text: "Starts or stops a timer. It is saved on the device first, so it works offline." },
          { name: "Outbox", text: "Each change adds its exact timer segment, which stays until the server confirms it." },
          { name: "Sync", text: "Runs after changes, on reconnect and on focus. Only one tab syncs at a time." },
          {
            name: "Supabase",
            text: "Database triggers enforce the merge rules, so a stale or repeated upload cannot overwrite newer data.",
          },
          { name: "Every device", text: "Rebuilds daily totals from the segments, so time is never counted twice." },
        ],
        after: "Duel points are worked out on the server from the same segments. Devices never send points.",
      },
    ],
    more: {
      id: ids.nutriCart,
      name: "NutriCart AI",
      summary: "Budget meal planner.",
      detail:
        "Chat is only the way in. Plans, stores, basket, meals and nutrition come back as structured sections.",
      stack: ["Next.js", "FastAPI", "Gemini"],
      repo: { label: "nutricart-ai", href: `${github}/nutricart-ai` },
      note: "2nd place at a hackathon.",
      noteFigures: ["2nd"],
    },
  },
  experience: {
    heading: "Experience",
    main: {
      id: ids.mercedes,
      title: "Software Engineer",
      company: "Mercedes-Benz R&D",
      location: "Bengaluru",
      period: "Aug 2021 to Jul 2024",
      facts: [
        { label: "Gepard", text: "15 to 20 microservices, used by 4 production plants.", figures: ["15 to 20", "4"] },
        { label: "APIs", text: "32+ REST APIs in Java and Spring Boot.", figures: ["32+"] },
        { label: "Team", text: "A team of 12: code reviews, onboarding, Scrum Master.", figures: ["12"] },
      ],
      query: {
        label: "One SQL query",
        before: { label: "Before", value: "about 15 minutes", minutes: 15 },
        after: { label: "After", value: "7 to 8 minutes", minutes: [7, 8] },
        scale: "One dot is one minute.",
      },
    },
    earlier: {
      label: "Earlier",
      roles: [
        {
          title: "Intern",
          company: "Mercedes-Benz R&D",
          period: "Apr to Jul 2021",
          summary: "6 ProdFlix widgets for factory workers.",
        },
        { title: "Intern", company: "GOGAME", period: "Jan to Mar 2021" },
      ],
    },
    education: {
      label: "Education",
      degrees: [
        { degree: "MS Computer Science", school: "George Washington University", date: "Dec 2026" },
        { degree: "B.Tech Computer Science", school: "CHRIST University", date: "2021" },
      ],
    },
  },
  // Every skill is named in AGENTS.md or used in the code of the repository it links to.
  skills: {
    heading: "Skills",
    note: "Each one links to the project or job that proves it.",
    proofs: {
      label: "What proves them",
      items: [at.mercedes, at.fairShot, at.dialGuard, at.tapAct, at.nutriCart],
      counted: "{count} skills",
      hint: "Tap a project or a skill to see what it connects to.",
      open: "Open {name}",
    },
    groups: [
      {
        title: "Build APIs",
        skills: [
          { name: "Java", proof: [at.mercedes, at.fairShot] },
          { name: "Spring Boot", proof: [at.mercedes, at.fairShot] },
          { name: "REST APIs", proof: [at.mercedes] },
          { name: "Microservices", proof: [at.mercedes] },
          { name: "Next.js API routes", proof: [at.dialGuard] },
          { name: "Python and FastAPI", proof: [at.nutriCart] },
        ],
      },
      {
        title: "Store data",
        skills: [
          { name: "SQL", proof: [at.mercedes, at.fairShot] },
          { name: "PostgreSQL", proof: [at.fairShot, at.dialGuard] },
          { name: "Transactions and locks", proof: [at.fairShot, at.dialGuard] },
          { name: "Supabase", proof: [at.tapAct] },
        ],
      },
      {
        title: "Build interfaces",
        skills: [
          { name: "React", proof: [at.fairShot] },
          { name: "Next.js", proof: [at.dialGuard, at.tapAct, at.nutriCart] },
          { name: "TypeScript", proof: [at.dialGuard, at.tapAct] },
          { name: "Offline sync", proof: [at.tapAct] },
        ],
      },
      {
        title: "Ship",
        skills: [
          { name: "Docker", proof: [at.fairShot] },
          { name: "nginx", proof: [at.fairShot] },
          { name: "Vercel", proof: [at.dialGuard, at.tapAct] },
          { name: "Code reviews", proof: [at.mercedes] },
          { name: "Scrum", proof: [at.mercedes] },
        ],
      },
      {
        title: "Test",
        skills: [
          { name: "JUnit and Testcontainers", proof: [at.fairShot] },
          { name: "Concurrency tests", proof: [at.fairShot, at.dialGuard] },
          { name: "Playwright", proof: [at.fairShot, at.dialGuard] },
          { name: "Vitest", proof: [at.dialGuard, at.tapAct] },
          { name: "k6 load tests", proof: [at.fairShot] },
          { name: "pytest", proof: [at.nutriCart] },
        ],
      },
    ],
  },
  contact: {
    heading: ["Need someone", "to build it?"],
    copy: "Copy email",
    copied: "Copied",
    failed: "Copying did not work here. Select the address instead.",
    links: "Elsewhere",
    profiles: [profiles.linkedin, profiles.github],
  },
  nav: {
    label: "Site",
    top: { label: "Nikhil Rama Krishna", href: pages.home },
    home: { label: "Home", href: pages.home },
    sections: [
      { label: "Featured", href: sections.featured.href, work: true },
      { label: "More work", href: sections.moreWork.href, work: true, room: "most" },
      sections.experience,
      { ...sections.skills, room: "most" },
      sections.contact,
    ],
    projects: { label: "Projects", href: pages.projects },
    menu: {
      open: "Menu",
      keys: { mac: "\u2318K", other: "Ctrl K" },
      title: "Jump to",
      search: "Search sections, projects and actions",
      groups: { sections: "Sections", projects: "Projects", actions: "Actions" },
      top: "Top",
      home: "Home",
      sections: [sections.featured, sections.moreWork, sections.experience, sections.skills, sections.contact],
      allProjects: "All projects",
      copyEmail: "Copy email",
      copied: "Copied",
      failed: "Copying did not work here",
      openResume: "Open resume",
      empty: "Nothing matches.",
      hints: { move: "Move", choose: "Choose", close: "Close" },
    },
  },
};
