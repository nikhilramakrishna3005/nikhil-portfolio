/**
 * What a press does in the Skills section, and which groups stand open where they fold. Kept
 * apart from ProofMap in components/, which only asks these questions, so each rule can be tested
 * without a browser.
 */

/** How a chip or a card was pressed, and on what kind of screen. */
export type Press = {
  /** Enter on the keyboard, not a pointer. */
  keyboard: boolean;
  /** A finger or a pen, not a mouse. */
  finger: boolean;
  /** Wide enough for wires: 769px and up. */
  wide: boolean;
};

/** The group that stands open when the page arrives. */
export const FIRST_OPEN: readonly number[] = [0];

/**
 * What a press on a chip does. The keyboard always follows the chip, which is a link. A pointer
 * follows it on a wide screen under a mouse. On a narrow screen, and under a finger on any, the
 * chip only lights what it proves: the link under the row is what opens it.
 */
export function chipPress({ keyboard, finger, wide }: Press): "light" | "follow" {
  if (keyboard) return "follow";
  return finger || !wide ? "light" : "follow";
}

/**
 * Whether a press on a card lights it and keeps it lit. As with the chips: under a finger
 * anywhere, and under any pointer on a narrow screen. Under a mouse on a wide screen pointing at
 * the card is enough, so a press there does nothing.
 */
export function cardPress({ finger, wide }: Pick<Press, "finger" | "wide">): boolean {
  return finger || !wide;
}

/** The open groups once `group` has been pressed: it closes if it was open and opens if it was closed. The others stay. */
export function toggled(open: readonly number[], group: number): number[] {
  return open.includes(group) ? open.filter((each) => each !== group) : [...open, group].sort((a, b) => a - b);
}

/** How many of a group's skills are lit. A closed group shows this number, since its cards cannot. */
export function litIn(skills: readonly { id: string }[], lit: ReadonlySet<string>): number {
  return skills.filter((skill) => lit.has(skill.id)).length;
}
