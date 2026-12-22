import { cacheLife } from "next/cache";
import { site } from "@/content/site";

/** The year changes once a year, so it is read once a day and not on every request. */
async function currentYear() {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}

/** The last line of the page: who, where, and the year. */
export async function SiteFooter() {
  const year = await currentYear();

  return (
    <footer className="site-footer">
      <p className="site-footer-name">{site.name}</p>
      <p>
        {site.location}. {site.availability}.
      </p>
      <p>{year}</p>
    </footer>
  );
}
