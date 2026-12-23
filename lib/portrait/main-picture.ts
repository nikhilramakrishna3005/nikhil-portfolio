/*
 * The page's main picture of him is the hero's portrait. Where the same picture is drawn again,
 * smaller, the pointer pushes its squares in proportion: as far as it pushes the main picture's,
 * measured in cells. So each picture has to know the cell the main one is drawn at just now. This
 * holds it, for components/pixel-portrait.tsx.
 */

let cell = 0;
const watchers = new Set<() => void>();

/** The side of a cell of the main picture, in CSS pixels. 0 while the page has none laid out. */
export function mainCell(): number {
  return cell;
}

/** The main picture says how large its cells are, each time it is laid out, and 0 when it goes. */
export function setMainCell(next: number) {
  if (next === cell) return;
  cell = next;
  for (const watcher of watchers) watcher();
}

/** Calls `watcher` whenever the main picture's cell changes. Returns what stops it. */
export function watchMainCell(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
  };
}
