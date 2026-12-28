/**
 * The order the seat demo loops through: first come on a crowd, its result held, the draw on the
 * same crowd, both results held, then the same on the next crowd, for ever.
 *
 * This file only says what comes next and for how long a result is held. lib/seats/loop.ts plays
 * it. Like simulate.ts it has no imports and only type syntax that can be stripped, so Node can
 * run its tests as is.
 */

/** The rules in the order a crowd is shown them. The same names as Mode in simulate.ts. */
export type Rule = "first-come" | "draw";

/** How long a finished run's result is held before the next run, in ms: first come's alone, then both side by side. */
export const HOLD: Record<Rule, number> = { "first-come": 2500, draw: 3000 };

/**
 * The crowds the demo plays, in turn, from the page's own seed (33) on. Each one is typical: for
 * both rules, the seats people get with the default bots are the median over 500 seeds to within a
 * seat, as for the page's seed. So none of them is a flattering crowd. See the tests.
 */
export const CROWDS = [33, 87, 2, 124, 113, 36, 77, 3] as const;

/** One step of the demo: a rule running on a crowd, or its result held. */
export type Step = { crowd: number; rule: Rule; held: boolean };

export const first: Step = { crowd: 0, rule: "first-come", held: false };

/** The step after this one. After the last crowd comes the first again. */
export function next({ crowd, rule, held }: Step): Step {
  if (!held) return { crowd, rule, held: true };
  if (rule === "first-come") return { crowd, rule: "draw", held: false };
  return { crowd: (crowd + 1) % CROWDS.length, rule: "first-come", held: false };
}

/** The seed of a step's crowd. */
export const seedOf = (step: Step) => CROWDS[step.crowd % CROWDS.length];
