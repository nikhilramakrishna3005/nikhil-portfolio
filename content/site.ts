/** All copy and links for the site. Facts come from AGENTS.md; add nothing that is not there. */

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
  nowBuilding: NowBuilding;
  experience: Role[];
  education: Degree[];
  projects: Project[];
};

const github = "https://github.com/nikhilramakrishna3005";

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
    {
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
