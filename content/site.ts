/** All copy and links for the site. Facts come from AGENTS.md; add nothing that is not there. */

import type { Mode } from "@/lib/seats/simulate";
import type { Phase } from "@/lib/seats/picture";
import type { ShotName } from "@/lib/work/shots";

export type Link = { label: string; href: string };

export type Role = {
  title: string;
  company: string;
  location?: string;
  start: string;
  end: string;
  summary?: string;
  points?: string[];
};

export type Degree = { degree: string; school: string; date: string };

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
};

export type Project = {
  name: string;
  summary: string;
  stack: string[];
  repo: Link;
  /** `access` is how to get in where the live site asks for a code. */
  live?: Link & { note?: string; access?: Link };
  note?: string;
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

/** A project shown at length in the work section. Every sentence comes from its repository. */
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
  /** Where on this page it can be tried, for a project with no live site. */
  demo?: Link;
};

export type WorkCopy = {
  heading: string;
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
  /** Shown smaller, after the chapters. */
  more: Project & { detail: string };
};

/**
 * Text with {names} in it, which the demo fills in as it runs: {contenders}, {seats}, {bots},
 * {people}, {seconds} and {rule}. Every number that goes in comes from the browser simulation.
 */
export type Template = string;

/** The demo after "What I do". Its numbers are its own. The research result is quoted apart from it. */
export type SeatsCopy = {
  heading: string;
  /** One sentence: what goes wrong. */
  problem: string;
  /** Says what the demo is, so its numbers are not taken for research. */
  label: string;
  /** Text read out for the picture. */
  picture: string;
  zones: { crowd: string; gate: string; seats: string };
  rule: string;
  /** For each rule: its name, what it does, and the button that runs it once the other has run. */
  modes: Record<Mode, { name: string; rule: Template; run: string }>;
  bots: { label: string; value: Template; spoken: Template };
  start: string;
  replay: string;
  reset: string;
  kinds: { people: string; bots: string };
  /** Shown in place of the results until a rule has run. */
  compare: string;
  /** One line under the picture, before a run and at each step of it. "done" is the result, under the results. */
  status: Record<Phase, string> & { ready: Template; done: Template };
  /** Read out by screen readers as a run goes on. */
  spoken: { started: Template; tally: Template; reset: string };
  /** Shown once both rules have run. */
  summary: string;
  research: { label: string; project: Researched; source: string };
};

export type Site = {
  /** Live address, used for link previews. */
  url: string;
  name: string;
  role: string;
  /** One line under the name in the hero. */
  statement: string;
  intro: string;
  location: string;
  availability: string;
  email: Link;
  profiles: Link[];
  resume: Link & { format: string };
  /** Link to the projects section. */
  work: Link;
  /** Text read out for the portrait. */
  portrait: string;
  whatIDo: {
    heading: string;
    /** Text read out for the picture of him at his desk. */
    scene: string;
    practices: Practice[];
  };
  lastSeats: SeatsCopy;
  nowBuilding: NowBuilding;
  experience: Role[];
  education: Degree[];
  projects: WorkCopy;
};

const github = "https://github.com/nikhilramakrishna3005";
const email = "nikhilrk3005@gmail.com";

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
  },
};

export const site: Site = {
  url: "https://nikhil-ramakrishna-portfolio-phi.vercel.app",
  name: "Nikhil Rama Krishna",
  role: "Software Engineer",
  statement: "I build backends that stay correct when everyone clicks at once.",
  intro: "I focus on the backend.",
  location: "Arlington, Virginia",
  availability: "Open to relocating",
  email: { label: email, href: `mailto:${email}` },
  profiles: [
    { label: "GitHub", href: github },
    {
      label: "LinkedIn",
      href: "https://www.linkedin.com/in/nikhil-rama-krishna3005",
    },
  ],
  resume: { label: "Resume", href: "/resume.pdf", format: "PDF" },
  work: { label: "View work", href: "#work" },
  portrait: "Portrait of Nikhil Rama Krishna, drawn in dots.",
  whatIDo: {
    heading: "What I do",
    scene: "Nikhil Rama Krishna typing at a desk, drawn in dots.",
    practices: [
      {
        title: "Backend engineering",
        text: "I design APIs, data models and services in Java, Spring Boot and Python, and test what happens when many requests arrive at once.",
      },
      {
        title: "AI products",
        text: "I build AI into working products, like NutriCart AI, which plans meals and groceries around a budget.",
      },
    ],
  },
  lastSeats: {
    heading: "Who gets the last seats?",
    problem: "When slots open, bots win because they're faster than people.",
    label: "Simplified browser simulation",
    picture:
      "Dots leave a crowd, line up at a gate and fill a block of seats. People are off-white dots, bots are red dots.",
    zones: { crowd: "Crowd", gate: "Gate", seats: "Seats" },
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
    reset: "Reset",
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
    research: {
      label: "FairShot research result",
      project: fairShot,
      source: "on GitHub",
    },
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
  experience: [
    {
      title: "Software Engineer",
      company: "Mercedes-Benz R&D",
      location: "Bengaluru",
      start: "Aug 2021",
      end: "Jul 2024",
      summary: "Gepard: 15 to 20 microservices, 4 production plants.",
      points: [
        "32+ REST APIs in Java and Spring Boot.",
        "One SQL query cut from about 15 minutes to 7 to 8 minutes.",
        "Team of 12: code reviews, onboarding, Scrum Master.",
      ],
    },
    {
      title: "Intern",
      company: "Mercedes-Benz R&D",
      start: "Apr 2021",
      end: "Jul 2021",
      summary: "6 ProdFlix widgets for factory workers.",
    },
    {
      title: "Intern",
      company: "GOGAME",
      start: "Jan 2021",
      end: "Mar 2021",
    },
  ],
  education: [
    {
      degree: "MS Computer Science",
      school: "George Washington University",
      date: "Dec 2026",
    },
    {
      degree: "B.Tech Computer Science",
      school: "CHRIST University",
      date: "2021",
    },
  ],
  projects: {
    heading: "Work",
    index: "Projects",
    labels: { problem: "Problem", decision: "Hardest decision", stack: "Stack" },
    how: "How it works",
    path: "The path of one request through {name}",
    source: "on GitHub",
    chapters: [
      {
        ...fairShot,
        id: "fairshot",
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
        // The id of the heading in components/last-seats.tsx.
        demo: { label: "See the seat demo and its results", href: "#last-seats" },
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
        id: "dialguard",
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
        id: "tapact",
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
      name: "NutriCart AI",
      summary: "Budget meal planner.",
      detail:
        "Chat is only the way in. Plans, stores, basket, meals and nutrition come back as structured sections.",
      stack: ["Next.js", "FastAPI", "Gemini"],
      repo: { label: "nutricart-ai", href: `${github}/nutricart-ai` },
      note: "2nd place at a hackathon.",
    },
  },
};
