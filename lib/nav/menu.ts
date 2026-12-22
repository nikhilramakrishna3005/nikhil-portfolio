/** What the Cmd+K menu lists, and how typing narrows it. Nothing here touches the page. */

/** One line of the menu. It leads somewhere, or it does something. */
export type MenuItem = {
  /** Unique in the menu. */
  id: string;
  label: string;
  /** Shown beside the label: what a project is, or the address that will be copied. */
  hint?: string;
  /** More words that find it, which are not shown. */
  also?: string;
} & ({ href: string } | { action: "copy-email" });

export type MenuGroup = { title: string; items: MenuItem[] };

const lower = (text: string) => text.toLowerCase().trim();

/**
 * How well an item answers what was typed: 0 where every word typed starts a word of the item,
 * 1 where every word typed is found somewhere in it, and -1 where one is missing.
 */
export function rank(item: MenuItem, query: string): number {
  const terms = lower(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return 0;
  const text = lower(`${item.label} ${item.hint ?? ""} ${item.also ?? ""}`);
  const words = text.split(/[^\p{L}\p{N}]+/u);
  if (!terms.every((term) => text.includes(term))) return -1;
  return terms.every((term) => words.some((word) => word.startsWith(term))) ? 0 : 1;
}

/**
 * The groups with only the items that answer what was typed. Inside a group the better answers
 * come first and otherwise the order stays. A group left with nothing is dropped.
 */
export function narrow(groups: MenuGroup[], query: string): MenuGroup[] {
  return groups
    .map((group) => {
      const ranked = group.items
        .map((item) => ({ item, rank: rank(item, query) }))
        .filter((each) => each.rank >= 0)
        .sort((a, b) => a.rank - b.rank);
      return { title: group.title, items: ranked.map((each) => each.item) };
    })
    .filter((group) => group.items.length > 0);
}

/** The place `step` lines on from `index` in a list of `count`, going round at either end. */
export function stepped(index: number, step: number, count: number): number {
  if (count === 0) return -1;
  return (((index + step) % count) + count) % count;
}
