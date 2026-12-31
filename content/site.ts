/** All copy and links for the site. Facts come from AGENTS.md; add nothing that is not there. */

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

/**
 * The key numbers of a sentence, as they stand in it, set in red. A few to a section at most, and
 * only figures AGENTS.md approves.
 */
export type Figures = string[];

/** A count from a job: the number, what it counts, and a line about it. */
export type Stat = { value: string; unit: string; text: string };

/** One query before and after it was rewritten, as two rows of dots filling along one scale of minutes. */
export type QueryCopy = {
  label: string;
  /** Text read out for the picture. */
  picture: string;
  before: { label: string; value: string };
  after: { label: string; value: string };
  /** What the change comes to. It appears as the faster query finishes. */
  less: string;
  /** The marks along the scale, from its start to its end. */
  scale: string[];
  /** The same change in a line, where the screen is too narrow for the labels in the picture to carry it. */
  summary: { label: string; text: string };
};

export type ExperienceCopy = {
  eyebrow: string;
  heading: string;
  /** The job shown at length. Its id is its address on the page. */
  main: Role & {
    id: string;
    location: string;
    systems: { label: string; stats: Stat[] };
    /** One change, shown as a picture. */
    query: QueryCopy;
  };
  earlier: { label: string; roles: Role[] };
  education: { label: string; degrees: Degree[] };
};

/** A skill and where it was used: a project's chapter on the projects page, or a job on the home page. */
export type Skill = { name: string; proof: Link[] };

/** A project or a job as the Skills section shows it: a tab to point at, a short name under each skill, and a line. */
export type SkillProject = {
  /** Its name on its tab, and where it is told at length. */
  link: Link;
  short: string;
  /** What he did there, in a sentence. */
  note: string;
};

export type SkillsCopy = {
  eyebrow: string;
  heading: string;
  /** Says what the map does. */
  note: string;
  /** Names the row of tabs for a screen reader. */
  tabs: string;
  /** In the order their tabs stand in. */
  projects: SkillProject[];
  /** How many skills the project shown used. Takes {count}. The count comes from the skills below. */
  counted: Template;
  /** What the foot says of a skill: the projects that used it. Takes {projects}, their names joined by `and`. */
  usedIn: Template;
  and: string;
  /** How many projects used the skill shown. Takes {count}. The count comes from the skills below. */
  usedBy: { one: Template; many: Template };
  /** What is read out when a tab or a skill is pointed at or moved to. Takes {name}, {note} and {count}. */
  said: Template;
  /** How many of a column's skills it used. Takes {used} and {all}. */
  share: Template;
  /** Skills grouped by what he does with them. */
  groups: { title: string; skills: Skill[] }[];
};

export type ContactCopy = {
  eyebrow: string;
  /** The heading: its first word, and the word set in the serif. */
  heading: { lead: string; accent: string };
  /** Text read out for the picture. */
  picture: string;
  /** The button beside the address, the same once it has worked, and what is said if it cannot. */
  copy: string;
  copied: string;
  failed: string;
  /** Names the list of links under the address, and gives the profiles in it. The resume follows them. */
  links: string;
  profiles: Link[];
  /** His own line, set over the rule of the page's last line: how it begins, and how it ends, in italic. */
  quote: { lead: string; accent: string };
  /** The page's last line: where he is, and whose page it is. */
  place: string;
  open: string;
  rights: string;
};

/**
 * A link in the bar. `room` says how wide the screen has to be for it: "some" from a tablet up,
 * "most" on a desktop. Without it the link is always there. `work` marks a section about projects:
 * on the projects page the way back home stands in its place.
 */
export type BarLink = Link & { room?: "some" | "most"; work?: boolean };

/**
 * The charm that hangs on the end of the pull cord: a keychain. Everything about the artwork that
 * the page and scripts/build_keychain.py need is here. To change the artwork, put the new file in
 * public/keychain as source.webp (or .png), run `npm run keychain`, and move the pivot if its ring
 * is somewhere else. Its natural size is measured by the script, not written here. What it says
 * when the cord is pulled is here too, so that a new charm can have words of its own.
 */
export type Charm = {
  /** Where its files are, without their width and type: the script writes <src>-<width>.avif and .webp. */
  src: string;
  /** It is decoration. The switch it hangs on is named by its label. */
  alt: "";
  /** The ring it hangs from and swings about, in percent of the artwork's width and height. */
  pivot: { x: number; y: number };
  /** The charm's width, as a share of its art size. */
  scale: number;
  /**
   * Its art size in pixels by the screen's width, as [the bar opened out, the bar drawn in].
   * `wide` is above 1350px, `mid` from 1000px to 1350px and `narrow` below 1000px.
   */
  art: { wide: [number, number]; mid: [number, number]; narrow: [number, number] };
  /** What it says, in a speech bubble beside it, after a pull of the cord has changed the theme: two lines. */
  says: [string, string];
};

export type NavCopy = {
  /** Names the bar. */
  label: string;
  /** His name, which leads to the top of the home page. */
  top: Link;
  /** His name in three letters, which stands for it while the bar is small. */
  monogram: string;
  /** What the pull cord is called on each theme: it names the theme it changes to. */
  theme: { toLight: string; toDark: string };
  /** What hangs on the pull cord. */
  charm: Charm;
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

/**
 * One kind of work, said in a sentence. `number` and `tag` stand over its title, and `screen` is
 * what his monitor shows while it is the one on.
 */
export type Practice = {
  number: string;
  tag: string;
  title: string;
  /** Its sentence, in the lines a wide screen sets it in. A narrow one lets it wrap where it will. */
  text: string[];
  screen: string;
};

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

/** Text with {names} in it, which a component fills in. */
export type Template = string;

/** One of the demo's two rules, as its panel shows it: its name, what it does in a sentence, and what is read out for its picture. */
export type RuleCopy = { name: string; rule: string; picture: string };

/** The FairShot demo: two rules side by side. Its numbers are its own. The research result is quoted apart from it. */
export type SeatsCopy = {
  /** Says what the demo is, so its numbers are not taken for research. */
  label: string;
  /** Who is in it, and how many slots each rule has to give. */
  legend: { people: string; bots: string; slots: string };
  /** First come, first served, then the random draw. */
  panels: [RuleCopy, RuleCopy];
  /** Follow the two counts under each picture. */
  kinds: { people: string; bots: string };
  /** How many slots are filled. Takes {count}. */
  filled: Template;
};

/** A result as a change from one figure to another, with a sentence under it. `figures` are the sentence's key numbers. */
export type Change = { label: string; title: string; from: string; to: string; text: string; figures?: Figures };

/** The featured project: its name, a question, the demo to watch, and the research result with what it cost. */
export type FeaturedCopy = {
  eyebrow: string;
  project: Researched;
  /** The question beside the name, and what the project does about it. */
  headline: string;
  intro: string;
  /** What it is built with, as this section lists it. */
  stack: string[];
  demo: SeatsCopy;
  /** The research result. It is never shown without the trade-off. */
  research: Change;
  /** What the result cost, and where it stops working. */
  tradeOff: Change;
  /** What the demo and the figures under it each show, to be opened and read. `to` is read out for the arrow between two figures. */
  read: { summary: string; text: string[]; to: string };
  /** Its repository, and the projects page. */
  code: Link;
  details: Link;
};

/*
 * The small demo under a project on the home page, built from the project's own idea. `alt` is
 * read out for its picture, `action` is on the button under it, and the rest are the few words
 * set in it.
 */
/** Two calls are made at once with one attempt left. Only one goes through. */
export type CallsDemo = {
  kind: "calls";
  alt: string;
  /** Over the guard, before and after the attempt is taken. */
  left: string;
  none: string;
  /** Under each call while both are on their way, and once the guard has decided. */
  calls: [string, string];
  allowed: string;
  blocked: string;
  action: string;
};
/** Two rings fill around a timer, yours and a rival's, and the lead passes between them. */
export type DuelDemo = { kind: "duel"; alt: string; label: string; activity: string; you: string; rival: string; action: string };
/** Groceries drop into a basket until a budget is spent. */
export type CartDemo = { kind: "cart"; alt: string; budget: string; building: string; within: string; action: string };

export type DemoCopy = CallsDemo | DuelDemo | CartDemo;

/** A project in a few lines on the home page, with a small demo of its idea. */
export type Tile = {
  id: string;
  name: string;
  /** Its place among the three, as it is written. */
  number: string;
  /** One line. */
  summary: string;
  /** A line under the summary, in gold. */
  award?: string;
  stack: string[];
  /** Where its name leads: the live app, or the code. */
  link: Link;
  demo: DemoCopy;
};

export type MoreWorkCopy = {
  eyebrow: string;
  heading: string;
  /** The button to the projects page. */
  all: Link;
  tiles: Tile[];
  /** How "now building" is signed here. Takes {role} and {since}. */
  byline: Template;
};

/** A page that is not there. */
export type MissingCopy = {
  /** The page's title, and the small label over its heading. */
  title: string;
  eyebrow: string;
  heading: string;
  text: string;
  /** The way home. */
  home: Link;
};

export type Site = {
  /** Live address, used for link previews, canonical addresses and the sitemap. No slash at its end. */
  url: string;
  name: string;
  role: string;
  /** The home page's title, and what follows a page's own title on any other page. Takes {page}. */
  title: string;
  pageTitle: Template;
  /** His profiles as search engines are told of them. */
  sameAs: string[];
  /** Read out in place of the picture a shared link shows. */
  shareImage: string;
  missing: MissingCopy;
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
    /** The small label over the heading. */
    eyebrow: string;
    heading: string;
    /** Text read out for the picture of him at his desk. */
    scene: string;
    practices: Practice[];
    /** The button on a panel, which keeps it showing. Takes {title}. */
    keep: Template;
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

/** The hero's tagline. */
const tagline = "I build full-stack apps that stay correct when everyone clicks at once.";
/** What search engines and link previews say of the site: the tagline's claim, his stack and where he worked. */
const description =
  "Software engineer who builds full-stack apps that stay correct when everyone clicks at once. Java, Spring Boot, React and PostgreSQL; ex-Mercedes-Benz R&D.";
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

/** Where the site is live. NEXT_PUBLIC_SITE_URL says, where the site is built for another address. */
const liveUrl = "https://nikhil-ramakrishna-portfolio-phi.vercel.app";
const url = (process.env.NEXT_PUBLIC_SITE_URL || liveUrl).replace(/\/+$/, "");

export const site: Site = {
  url,
  name: "Nikhil Rama Krishna",
  role: "Software Engineer",
  title: "Nikhil Rama Krishna | Software Engineer",
  pageTitle: "{page} | Nikhil Rama Krishna",
  sameAs: [profiles.github.href, `${profiles.linkedin.href}/`],
  shareImage: "Nikhil Rama Krishna, Software Engineer. A portrait drawn in square pixels.",
  missing: {
    title: "Page not found",
    eyebrow: "404 / PAGE NOT FOUND",
    heading: "Not here",
    text: "This page does not exist, or it has moved.",
    home: { label: "Back to home", href: pages.home },
  },
  statement: [tagline],
  description,
  location: "Arlington, Virginia",
  availability: "Open to relocating",
  email: { label: email, href: `mailto:${email}` },
  profiles: [profiles.github, profiles.linkedin],
  sideLinks: "Profiles",
  resume: { label: "Resume", href: "/resume.pdf", format: "PDF" },
  work: { label: "View work", href: onHome(ids.featured) },
  pixelPortrait: "Portrait of Nikhil Rama Krishna, drawn in square pixels.",
  whatIDo: {
    eyebrow: "01 / EXPERTISE",
    heading: "What I do",
    scene: "Nikhil Rama Krishna typing at a desk, drawn in dots.",
    practices: [
      {
        number: "01",
        tag: "API REQUEST",
        title: "Full-stack engineering",
        text: ["I build and test the path from a", "React interface to a Spring Boot", "API and a PostgreSQL database."],
        screen: "API / REQUEST",
      },
      {
        number: "02",
        tag: "INFERENCE",
        title: "AI products",
        text: ["I connect AI to everyday decisions,", "like planning meals around a budget", "with NutriCart AI."],
        screen: "MODEL / INFERENCE",
      },
    ],
    keep: "Keep {title} showing",
  },
  featured: {
    eyebrow: "02 / FEATURED PROJECT",
    project: fairShot,
    headline: "Can people beat bots to an appointment?",
    intro: "Bots can book faster than people. I built FairShot to give every entry an equal chance by drawing names at random.",
    stack: ["Java", "Spring Boot", "PostgreSQL", "React", "Docker", "k6"],
    demo: {
      label: "LIVE DEMO",
      legend: { people: "160 people", bots: "40 bots", slots: "40 slots per rule" },
      panels: [
        {
          name: "First come, first served",
          rule: "The fastest 40 entries get the slots.",
          picture: "Two hundred dots, 160 people and 40 bots, cross a gate one at a time to fill forty slots. The fastest entries go first.",
        },
        {
          name: "FairShot · Random draw",
          rule: "All 200 entries have the same chance.",
          picture: "The same two hundred dots cross a gate one at a time to fill forty slots. They go in the order of a random draw.",
        },
      ],
      kinds: { people: "people", bots: "bots" },
      filled: "{count} / 40 filled",
    },
    research: {
      label: "RESEARCH / SEPARATE SIMULATION",
      title: "Human booking rate",
      from: "18.8%",
      to: "27.7%",
      text: "With patient customers, FairShot raised the human booking rate by 47.3% relative to first come, first served.",
      figures: ["47.3%"],
    },
    tradeOff: {
      label: "THE TRADE-OFF",
      title: "Median wait",
      from: "5 s",
      to: "157 s",
      text: "The queue failed when customers left within a minute.",
    },
    read: {
      summary: "How to read the results",
      to: "to",
      text: [
        "The two panels replay the same 200 simulated applicants. Each dot on the left represents an entry. The first rule awards the 40 slots to the fastest arrivals. FairShot randomly selects 40 entries without replacement. Every loop uses the same arrivals and draw so you can follow individual changes.",
        "The live counts show who got a slot in this example. The percentages below the demo come from a separate study and measure the fraction of human applicants who booked successfully.",
      ],
    },
    code: { label: "Code", href: `${github}/FairShot` },
    details: { label: "Full project details", href: pages.projects },
  },
  moreWork: {
    eyebrow: "03 / SELECTED PROJECTS",
    heading: "More work",
    all: { label: "See all projects", href: pages.projects },
    tiles: [
      {
        id: ids.dialGuard,
        name: "DialGuard",
        number: "01",
        summary: "Two calls. One attempt left. Which goes through?",
        stack: ["Next.js", "TypeScript", "Neon PostgreSQL"],
        link: { label: "DialGuard", href: `${github}/DialGuard` },
        demo: {
          kind: "calls",
          alt: "Two calls are made at the same moment with one attempt left. One call goes through and the other is blocked.",
          left: "1 ATTEMPT LEFT",
          none: "0 ATTEMPTS LEFT",
          calls: ["Call A", "Call B"],
          allowed: "Allowed",
          blocked: "Blocked",
          action: "Run both calls",
        },
      },
      {
        id: ids.tapAct,
        name: "TapAct",
        number: "02",
        summary: "Track activity, sync offline and compete 1v1.",
        stack: ["Next.js", "Supabase"],
        link: { label: "TapAct", href: "https://tap-act.vercel.app" },
        demo: {
          kind: "duel",
          alt: "A one-on-one duel. Two rings fill around a running timer, one for you and one for a rival.",
          label: "1v1 DUEL",
          activity: "Coding",
          you: "You",
          rival: "Rival",
          action: "Switch pace",
        },
      },
      {
        id: ids.nutriCart,
        name: "NutriCart AI",
        number: "03",
        summary: "Plan meals and groceries around a budget.",
        award: "2nd place at a hackathon",
        stack: ["Next.js", "FastAPI", "Gemini"],
        link: { label: "NutriCart AI", href: `${github}/nutricart-ai` },
        demo: {
          kind: "cart",
          alt: "Groceries drop into a basket until the budget is spent.",
          budget: "BUDGET",
          building: "Building basket…",
          within: "Within budget",
          action: "Change budget",
        },
      },
    ],
    byline: "{role} since {since}",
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
    eyebrow: "04 / CAREER",
    heading: "Experience",
    main: {
      id: ids.mercedes,
      title: "Software Engineer",
      company: "Mercedes-Benz R&D",
      location: "Bengaluru",
      period: "Aug 2021 – Jul 2024",
      systems: {
        label: "PRODUCTION SYSTEMS",
        stats: [
          { value: "15–20", unit: "microservices", text: "Gepard supports 4 production plants." },
          { value: "32+", unit: "REST APIs", text: "Built with Java and Spring Boot." },
          { value: "12", unit: "team members", text: "Code reviews, onboarding and Scrum Master duties." },
        ],
      },
      query: {
        label: "ONE SQL QUERY / RUNTIME",
        picture:
          "Experience at Mercedes-Benz R&D. One SQL query took about 15 minutes before optimization and 7 to 8 minutes after.",
        before: { label: "Before", value: "~15 min" },
        after: { label: "After", value: "7–8 min" },
        less: "≈50% less time",
        scale: ["0 min", "5 min", "10 min", "15 min"],
        summary: { label: "SQL QUERY RUNTIME", text: "About half the wait for one production query." },
      },
    },
    earlier: {
      label: "EARLIER",
      roles: [
        {
          title: "Intern",
          company: "Mercedes-Benz R&D",
          period: "Apr – Jul 2021",
          summary: "Built 6 ProdFlix widgets for factory workers.",
        },
        { title: "Intern", company: "GOGAME", period: "Jan – Mar 2021" },
      ],
    },
    education: {
      label: "EDUCATION",
      degrees: [
        { degree: "MS Computer Science", school: "George Washington University", date: "Dec 2026" },
        { degree: "B.Tech Computer Science", school: "CHRIST University", date: "2021" },
      ],
    },
  },
  // Every skill is named in AGENTS.md or used in the code of the repository it links to.
  skills: {
    eyebrow: "05 / TECHNICAL SKILLS",
    heading: "Skills",
    note: "Hover or tap a project or a skill to see how they connect.",
    tabs: "Projects",
    projects: [
      {
        link: at.mercedes,
        short: "Mercedes",
        note: "Built Java and Spring Boot APIs for manufacturing systems used across four plants.",
      },
      {
        link: at.fairShot,
        short: "FairShot",
        note: "Tested how competing booking requests behave when appointment slots are scarce.",
      },
      {
        link: at.dialGuard,
        short: "DialGuard",
        note: "Checked call policies when two requests compete for the last allowed attempt.",
      },
      { link: at.tapAct, short: "TapAct", note: "Built an activity tracker with offline sync and one-on-one duels." },
      {
        link: at.nutriCart,
        short: "NutriCart",
        note: "Built a budget meal planner that took second place at a hackathon.",
      },
    ],
    counted: "{count} SKILLS",
    usedIn: "Used in {projects}.",
    and: " and ",
    usedBy: { one: "{count} PROJECT", many: "{count} PROJECTS" },
    said: "{name}. {note} {count}.",
    share: "{used} / {all}",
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
    eyebrow: "06 / CONTACT",
    heading: { lead: "Let’s", accent: "talk." },
    picture: "A red envelope opens and a card rises out of it, with a portrait of Nikhil Rama Krishna drawn in square pixels.",
    copy: "Copy email",
    copied: "Copied",
    failed: "Copying did not work here. Select the address instead.",
    links: "Elsewhere",
    profiles: [profiles.linkedin, profiles.github],
    quote: { lead: "“Another day to be the best.", accent: "Nothing less.”" },
    place: "Arlington, VA",
    open: "Open to relocation",
    rights: "© 2026 Nikhil Rama Krishna",
  },
  nav: {
    label: "Site",
    top: { label: "Nikhil Rama Krishna", href: pages.home },
    monogram: "NRK",
    theme: { toLight: "Switch to light mode", toDark: "Switch to dark mode" },
    charm: {
      src: "/keychain/charm",
      alt: "",
      pivot: { x: 50, y: 3.4 },
      scale: 0.5,
      art: { wide: [108, 76], mid: [88, 76], narrow: [70, 63] },
      says: ["“I never go back on my word.", "That’s my ninja way.”"],
    },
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
