import {
  ArrowLeftRight,
  Boxes,
  CloudOff,
  Container,
  Database,
  Drama,
  GitPullRequest,
  IterationCw,
  LockKeyhole,
  Route,
  Shapes,
  Split,
  type LucideIcon,
} from "lucide-react";
import type { IconType } from "react-icons";
import { FaJava } from "react-icons/fa";
import {
  SiDocker,
  SiFastapi,
  SiJunit5,
  SiK6,
  SiNextdotjs,
  SiNginx,
  SiPostgresql,
  SiPytest,
  SiPython,
  SiReact,
  SiSpringboot,
  SiSupabase,
  SiTypescript,
  SiVercel,
  SiVitest,
} from "react-icons/si";
import type { IconKey } from "@/lib/skills/icons";

/** A filled mark, or a drawing in lines. */
type Drawn = { kind: "filled"; Icon: IconType } | { kind: "line"; Icon: LucideIcon };

/**
 * Java's mark is Font Awesome's, since Simple Icons carries none. Neither set has Playwright or
 * Testcontainers, so those two are line drawings of what their names call to mind: the masks and a
 * container.
 */
const drawn: Record<IconKey, Drawn> = {
  springboot: { kind: "filled", Icon: SiSpringboot },
  postgresql: { kind: "filled", Icon: SiPostgresql },
  react: { kind: "filled", Icon: SiReact },
  nextjs: { kind: "filled", Icon: SiNextdotjs },
  typescript: { kind: "filled", Icon: SiTypescript },
  supabase: { kind: "filled", Icon: SiSupabase },
  docker: { kind: "filled", Icon: SiDocker },
  nginx: { kind: "filled", Icon: SiNginx },
  vercel: { kind: "filled", Icon: SiVercel },
  vitest: { kind: "filled", Icon: SiVitest },
  python: { kind: "filled", Icon: SiPython },
  fastapi: { kind: "filled", Icon: SiFastapi },
  junit: { kind: "filled", Icon: SiJunit5 },
  k6: { kind: "filled", Icon: SiK6 },
  pytest: { kind: "filled", Icon: SiPytest },
  java: { kind: "filled", Icon: FaJava },
  playwright: { kind: "line", Icon: Drama },
  testcontainers: { kind: "line", Icon: Container },
  rest: { kind: "line", Icon: ArrowLeftRight },
  microservices: { kind: "line", Icon: Boxes },
  sql: { kind: "line", Icon: Database },
  locks: { kind: "line", Icon: LockKeyhole },
  offline: { kind: "line", Icon: CloudOff },
  routes: { kind: "line", Icon: Route },
  concurrency: { kind: "line", Icon: Split },
  reviews: { kind: "line", Icon: GitPullRequest },
  scrum: { kind: "line", Icon: IterationCw },
  skill: { kind: "line", Icon: Shapes },
};

/**
 * One icon of a skill, in one colour: muted until its card is lit, then the page's red. No brand
 * brings its own colour. data-kind tells ProofMap how the icon comes in: a line drawing draws
 * itself, a filled mark comes into focus. It says nothing to a screen reader: the skill's name is
 * beside it.
 */
export function SkillIcon({ icon }: { icon: IconKey }) {
  const { kind, Icon } = drawn[icon];

  return (
    <span className="skill-icon" data-kind={kind} aria-hidden="true">
      {kind === "line" ? <Icon size="1em" strokeWidth={1.75} /> : <Icon size="1em" />}
    </span>
  );
}
