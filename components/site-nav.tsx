import { SiteBar, type BarItem } from "@/components/site-bar";
import { pages, site } from "@/content/site";
import { charmPicture } from "@/lib/nav/charm";
import type { MenuGroup } from "@/lib/nav/menu";
import charmFiles from "@/public/keychain/charm.json";

/**
 * A page's navigation: the glass bar, with the theme's pull cord, and the Cmd+K menu. On the home
 * page the bar comes in once the hero has gone. On any other page it is there from the start, and
 * begins with the way back home.
 * This gathers what both list from content/site.ts and hands it to SiteBar, which runs in the
 * browser. Sizes and looks are set in app/globals.css under "Navigation". The charm on the cord is
 * the exception: its sizes are in content/site.ts with the rest of it, and its files are listed
 * in public/keychain/charm.json by the script that makes them.
 *
 * Every link is given in full, page and place. SiteBar and the menu shorten the ones that lead to
 * a place on the page they are shown on.
 */
export function SiteNav({ page }: { page: string }) {
  const { menu, sections, home, projects, label, top, monogram, theme, charm } = site.nav;
  const { chapters, more } = site.projects;
  const atHome = page === pages.home;

  // Away from home, the way back stands where the sections about projects do on the home page.
  const links: BarItem[] = [
    ...(atHome ? [] : [{ ...home, kind: "back" as const }]),
    ...sections.filter((section) => atHome || !section.work).map(({ label, href, room }) => ({ label, href, room })),
    { ...projects, kind: "page" as const, current: page === projects.href },
    { label: site.resume.label, href: site.resume.href, kind: "page" as const, room: "some" as const, out: true },
  ];

  const groups: MenuGroup[] = [
    {
      title: menu.groups.sections,
      items: [
        { id: "to-home", label: atHome ? menu.top : menu.home, href: pages.home },
        ...menu.sections.map((section) => ({ id: `to-${section.href.split("#")[1]}`, label: section.label, href: section.href })),
      ],
    },
    {
      title: menu.groups.projects,
      items: [
        { id: "all-projects", label: menu.allProjects, href: projects.href },
        ...[...chapters, more].map((project) => ({
          id: `project-${project.id}`,
          label: project.name,
          hint: project.summary,
          href: `${projects.href}#${project.id}`,
        })),
      ],
    },
    {
      title: menu.groups.actions,
      items: [
        { id: "copy-email", label: menu.copyEmail, hint: site.email.label, action: "copy-email" },
        { id: "open-resume", label: menu.openResume, hint: site.resume.format, href: site.resume.href },
      ],
    },
  ];

  return (
    <SiteBar
      page={page}
      label={label}
      top={top}
      monogram={monogram}
      links={links}
      menu={menu}
      theme={theme}
      charm={charmPicture(charm, charmFiles)}
      email={site.email.label}
      groups={groups}
    />
  );
}
