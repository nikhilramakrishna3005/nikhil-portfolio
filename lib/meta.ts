import type { Metadata } from "next";
import { site } from "@/content/site";
import { cardAlt, cardSize, cardType } from "@/lib/share/card";
import { fill } from "@/lib/text";

/**
 * The picture a shared link shows, the same for every page: app/opengraph-image.tsx and
 * app/twitter-image.tsx, by their addresses. Next adds them itself to the pages beside those
 * files. A page in a folder of its own that says how its link is shown has to name them.
 */
const picture = (address: string) => [{ url: address, alt: cardAlt, type: cardType, ...cardSize }];

/**
 * What a page tells search engines and link previews about itself: its title, its description,
 * its one true address and how a link to it is shown.
 *
 * `title` is the page's own name, which the site's name follows. Without one the page is the home
 * page and carries the site's title. `path` is its address on the site.
 */
export function pageMeta({ title, description, path }: { title?: string; description: string; path: string }): Metadata {
  const full = title ? fill(site.pageTitle, { page: title }) : site.title;
  return {
    title: { absolute: full },
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      url: path,
      siteName: site.name,
      title: full,
      description,
      locale: "en_US",
      images: picture("/opengraph-image"),
    },
    twitter: { card: "summary_large_image", title: full, description, images: picture("/twitter-image") },
  };
}

/** Him, as schema.org's Person, for search engines: JSON-LD, safe to put inside a script element. */
export function personJson(): string {
  const person = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: site.name,
    jobTitle: site.role,
    url: site.url,
    email: site.email.label,
    sameAs: site.sameAs,
  };
  return JSON.stringify(person).replace(/</g, "\\u003c");
}
