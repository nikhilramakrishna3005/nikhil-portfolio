/**
 * Which icons stand for a skill. A skill is looked up by the name it has in content/site.ts.
 * SkillIcon in components/ draws a key: a brand's mark from Simple Icons, Java's from Font
 * Awesome, or a line drawing from Lucide for a brand neither carries and for an idea that has no
 * brand.
 */

export const iconKeys = [
  // Brands with a mark in Simple Icons.
  "springboot",
  "postgresql",
  "react",
  "nextjs",
  "typescript",
  "supabase",
  "docker",
  "nginx",
  "vercel",
  "vitest",
  "python",
  "fastapi",
  "junit",
  "k6",
  "pytest",
  // Java's mark, which Simple Icons does not carry, comes from Font Awesome.
  "java",
  // Brands neither carries: drawn as a line.
  "playwright",
  "testcontainers",
  // Ideas.
  "rest",
  "microservices",
  "sql",
  "locks",
  "offline",
  "routes",
  "concurrency",
  "reviews",
  "scrum",
  // Whatever has no icon of its own.
  "skill",
] as const;

export type IconKey = (typeof iconKeys)[number];

/** The icon of a skill that has none of its own. */
export const FALLBACK: IconKey = "skill";

const bySkill: Record<string, IconKey[]> = {
  Java: ["java"],
  "Spring Boot": ["springboot"],
  "REST APIs": ["rest"],
  Microservices: ["microservices"],
  "Next.js API routes": ["routes"],
  "Python and FastAPI": ["python", "fastapi"],
  SQL: ["sql"],
  PostgreSQL: ["postgresql"],
  "Transactions and locks": ["locks"],
  Supabase: ["supabase"],
  React: ["react"],
  "Next.js": ["nextjs"],
  TypeScript: ["typescript"],
  "Offline sync": ["offline"],
  Docker: ["docker"],
  nginx: ["nginx"],
  Vercel: ["vercel"],
  "Code reviews": ["reviews"],
  Scrum: ["scrum"],
  "JUnit and Testcontainers": ["junit", "testcontainers"],
  "Concurrency tests": ["concurrency"],
  Playwright: ["playwright"],
  Vitest: ["vitest"],
  "k6 load tests": ["k6"],
  pytest: ["pytest"],
};

/** The icons of a skill, by its name. One it does not know gets the neutral icon. */
export function iconsFor(name: string): IconKey[] {
  return bySkill[name] ?? [FALLBACK];
}
