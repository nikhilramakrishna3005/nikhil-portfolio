import Link from "next/link";
import type { ComponentProps } from "react";
import { hrefOn, isPage } from "@/lib/nav/href";

type Props = Omit<ComponentProps<"a">, "href"> & {
  /** As content/site.ts gives it: page and place in full for a link inside the site. */
  href: string;
  /** The page this link is shown on. */
  page: string;
};

/**
 * A link that may lead to a place on this page, to another page of the site, to a file or to
 * another site. A place on this page is a plain link, which the smooth scrolling takes over.
 * Another page is loaded by Next without leaving the site. Anything else is a plain link too.
 */
export function SiteLink({ href, page, ...rest }: Props) {
  const to = hrefOn(page, href);
  return isPage(to) ? <Link href={to} {...rest} /> : <a href={to} {...rest} />;
}
