/** All copy and links for the site. Facts come from AGENTS.md; add nothing that is not there. */

import type { Mode } from "@/lib/seats/simulate";
import type { Phase } from "@/lib/seats/picture";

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
  live?: Link & { note?: string };
  note?: string;
  result?: SimulationResult;
};

/** A project whose research result may be quoted. */
export type Researched = Project & { result: SimulationResult };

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
  projects: Project[];
};

const github = "https://github.com/nikhilramakrishna3005";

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
  email: {
    label: "nikhilrk3005@gmail.com",
    href: "mailto:nikhilrk3005@gmail.com",
  },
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
  projects: [
    fairShot,
    {
      name: "DialGuard",
      summary: "Pre-call policy engine safe under simultaneous requests.",
      stack: ["Next.js", "TypeScript", "Neon PostgreSQL"],
      repo: { label: "DialGuard", href: `${github}/DialGuard` },
      live: {
        label: "dial-guard.vercel.app",
        href: "https://dial-guard.vercel.app",
        note: "Needs an access code.",
      },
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
    },
    {
      name: "NutriCart AI",
      summary: "Budget meal planner.",
      stack: ["Next.js", "FastAPI", "Gemini"],
      repo: { label: "nutricart-ai", href: `${github}/nutricart-ai` },
      note: "2nd place at a hackathon.",
    },
  ],
};
