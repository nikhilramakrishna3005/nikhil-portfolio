/**
 * Links inside the site are written in full, page and place: "/#skills", "/projects#tapact". These
 * turn one into what a given page should use. Nothing here touches the page.
 */

/** The page and the place of a link inside the site. A link that leads elsewhere has neither. */
function parts(href: string): { page: string; place: string } | null {
  if (!href.startsWith("/") || href.startsWith("//")) return null;
  const at = href.indexOf("#");
  return at < 0 ? { page: href, place: "" } : { page: href.slice(0, at) || "/", place: href.slice(at + 1) };
}

/**
 * The link as the page at `page` should write it. A place on the same page becomes "#place", so
 * the page scrolls there and does not load again, and the page itself becomes "#top". Anything
 * else is left as it is.
 */
export function hrefOn(page: string, href: string): string {
  const to = parts(href);
  if (!to || to.page !== page) return href;
  return `#${to.place || "top"}`;
}

/** Whether the link leads to a page of the site, and not to a place on this one, a file or another site. */
export function isPage(href: string): boolean {
  const to = parts(href);
  return to !== null && !/\.[a-z0-9]+$/i.test(to.page);
}
