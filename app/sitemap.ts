import type { MetadataRoute } from "next";
import { pages, site } from "@/content/site";

/** Every page of the site, for search engines. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${site.url}${pages.home}`, changeFrequency: "monthly", priority: 1 },
    { url: `${site.url}${pages.projects}`, changeFrequency: "monthly", priority: 0.8 },
  ];
}
