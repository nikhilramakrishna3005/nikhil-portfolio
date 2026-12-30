import type { MetadataRoute } from "next";
import { site } from "@/content/site";

/** Every page may be read, and the sitemap lists them. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${site.url}/sitemap.xml`,
  };
}
