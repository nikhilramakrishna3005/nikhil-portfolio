/**
 * Which of the sections the bar lists is being read: the last one whose top edge has passed `line`.
 * `tops` are those edges in page order and `line` is a height, all in pixels from the top of the
 * screen. A section the bar does not list counts with the listed one before it. At the very end of
 * the page it is the last one, since a short last section may never reach the line.
 *
 * Returns its place in the list, or -1 above the first.
 */
export function currentSection(tops: number[], line: number, atEnd: boolean): number {
  if (atEnd) return tops.length - 1;
  let current = -1;
  tops.forEach((top, index) => {
    if (top <= line) current = index;
  });
  return current;
}
