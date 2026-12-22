import { SiteBar } from "@/components/site-bar";
import { site } from "@/content/site";
import type { MenuGroup } from "@/lib/nav/menu";

/**
 * The page's navigation: a slim bar that comes in once the hero has gone, and the Cmd+K menu.
 * This gathers what both list from content/site.ts and hands it to SiteBar, which runs in the
 * browser. Sizes and looks are set in app/globals.css under "Navigation".
 */
export function SiteNav() {
  const { menu, ...bar } = site.nav;
  const { chapters, more } = site.projects;

  const groups: MenuGroup[] = [
    {
      title: menu.groups.sections,
      items: menu.sections.map((section) => ({ id: `to-${section.href.slice(1)}`, label: section.label, href: section.href })),
    },
    {
      title: menu.groups.projects,
      items: [...chapters, more].map((project) => ({
        id: `project-${project.id}`,
        label: project.name,
        hint: project.summary,
        href: `#${project.id}`,
      })),
    },
    {
      title: menu.groups.actions,
      items: [
        { id: "copy-email", label: menu.copyEmail, hint: site.email.label, action: "copy-email" },
        { id: "open-resume", label: menu.openResume, hint: site.resume.format, href: site.resume.href },
      ],
    },
  ];

  return <SiteBar bar={bar} menu={menu} resume={site.resume} email={site.email.label} groups={groups} />;
}
