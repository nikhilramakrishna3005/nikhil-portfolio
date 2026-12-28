"use client";

import { useSyncExternalStore } from "react";
import type { IconType } from "react-icons";
import { FaGithub, FaLinkedinIn } from "react-icons/fa6";
import { site } from "@/content/site";

/** The icons come in once this has left the screen. */
const HERO = ".hero";

function subscribeToScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  window.addEventListener("resize", onChange);
  return () => {
    window.removeEventListener("scroll", onChange);
    window.removeEventListener("resize", onChange);
  };
}

function heroGone(): boolean {
  const hero = document.querySelector(HERO);
  return hero ? hero.getBoundingClientRect().bottom <= 0 : true;
}

/** The icon for each profile, by the site it is on. */
function iconFor(href: string): IconType | undefined {
  if (href.includes("github.com")) return FaGithub;
  if (href.includes("linkedin.com")) return FaLinkedinIn;
  return undefined;
}

/**
 * GitHub over LinkedIn, fixed at the foot of the screen on the left, in the space the sections
 * below the hero leave free for them (--rail in app/globals.css). They come in once the hero has
 * gone, where its own links are, and are only there on screens wide enough for that space.
 */
export function SideLinks() {
  const shown = useSyncExternalStore(subscribeToScroll, heroGone, () => false);

  return (
    <nav className="side-links" aria-label={site.sideLinks} data-shown={shown}>
      <ul>
        {site.profiles.map((profile) => {
          const Icon = iconFor(profile.href);
          if (!Icon) return null;
          return (
            <li key={profile.href}>
              <a href={profile.href} target="_blank" rel="noopener noreferrer" aria-label={profile.label} className="side-link">
                <Icon aria-hidden="true" focusable="false" />
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
