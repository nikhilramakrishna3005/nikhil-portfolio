"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Arrow } from "@/components/arrow";
import { CommandMenu } from "@/components/command-menu";
import { SiteLink } from "@/components/site-link";
import type { BarLink, Link, NavCopy } from "@/content/site";
import { currentSection } from "@/lib/nav/current";
import { hrefOn } from "@/lib/nav/href";
import type { MenuGroup } from "@/lib/nav/menu";

/**
 * A link in the bar. Without a kind it is a section of the home page. "page" is a page or a file,
 * set a little apart from the sections, and "back" the way home from another page.
 */
export type BarItem = Link & { room?: BarLink["room"]; kind?: "page" | "back"; current?: boolean };

type Props = {
  /** The page the bar is shown on. */
  page: string;
  /** Names the bar. */
  label: string;
  /** His name, which leads to the top of the home page. */
  top: Link;
  /** Every link is given in full, page and place. */
  links: BarItem[];
  menu: NavCopy["menu"];
  /** The address the menu copies. */
  email: string;
  groups: MenuGroup[];
};

/** The bar comes in once this has left the screen. */
const HERO = ".hero";
/** A section is the one being read once its top edge has risen to this share of the screen's height. */
const LINE = 0.4;
/** The page counts as at its end within this many pixels of it. */
const END = 2;

function subscribeToScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  window.addEventListener("resize", onChange);
  return () => {
    window.removeEventListener("scroll", onChange);
    window.removeEventListener("resize", onChange);
  };
}

/**
 * Where the page stands, as "shown:current": whether the hero has gone, and which of the places on
 * this page that the bar lists is being read. A page with no hero shows the bar from the start.
 */
function readPage(places: string[]): string {
  const hero = document.querySelector(HERO);
  const shown = hero ? hero.getBoundingClientRect().bottom <= 0 : true;
  const tops = places.map((place) => document.getElementById(place)?.getBoundingClientRect().top ?? Infinity);
  const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - END;
  return `${shown ? 1 : 0}:${currentSection(tops, LINE * window.innerHeight, atEnd)}`;
}

const never = () => () => {};
const onMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/**
 * The bar and the menu. The bar is fixed to the top of the screen. On the home page it stays out
 * of the way until the hero has gone, and marks the section being read. On any other page it is
 * there from the start, and marks that page. The menu opens from its button, or with Cmd+K or
 * Ctrl+K from anywhere on the page, and the same keys close it.
 */
export function SiteBar({ page, label, top, links, menu, email, groups }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  // The places on this page that the bar lists, in page order.
  const places = links.map((link) => hrefOn(page, link.href)).filter((href) => href.startsWith("#")).map((href) => href.slice(1));
  // Only the home page has a hero to wait for.
  const always = !links.some((link) => !link.kind && hrefOn(page, link.href).startsWith("#"));
  const stand = useSyncExternalStore(
    subscribeToScroll,
    () => readPage(places),
    () => `${always ? 1 : 0}:-1`,
  );
  const mac = useSyncExternalStore(never, onMac, () => false);
  const [shown, current] = stand.split(":").map(Number);
  const reading = current >= 0 ? places[current] : undefined;

  const show = () => {
    const element = dialog.current;
    if (!element || element.open) return;
    element.showModal();
    setOpen(true);
  };
  const hide = () => dialog.current?.close();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      const element = dialog.current;
      if (!element) return;
      // The browser has uses of its own for these keys. Here they belong to the menu.
      event.preventDefault();
      if (element.open) {
        element.close();
      } else {
        element.showModal();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <header className="site-bar" data-shown={always || shown === 1}>
        <nav className="site-bar-row" aria-label={label}>
          <SiteLink href={top.href} page={page} className="site-bar-name">
            {top.label}
          </SiteLink>
          <ul className="site-bar-links">
            {links.map((link) => (
              <li key={`${link.kind} ${link.href}`} data-room={link.room} data-kind={link.kind}>
                <SiteLink
                  href={link.href}
                  page={page}
                  className="site-bar-link"
                  aria-current={link.current ? "page" : hrefOn(page, link.href) === `#${reading}` ? "location" : undefined}
                >
                  {link.kind === "back" && <Arrow className="rotate-90 text-action" />}
                  {link.label}
                </SiteLink>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="site-bar-menu"
            aria-haspopup="dialog"
            aria-keyshortcuts="Meta+K Control+K"
            onClick={show}
          >
            {menu.open}
            <kbd aria-hidden="true">{mac ? menu.keys.mac : menu.keys.other}</kbd>
          </button>
        </nav>
      </header>

      {/* Its content only exists while it is open, so every opening starts with an empty search. */}
      <dialog
        ref={dialog}
        className="menu"
        aria-label={menu.title}
        data-lenis-prevent
        onClose={() => setOpen(false)}
        onClick={(event) => {
          // A click that lands on the dialog itself is one beside the panel, on the dimmed page.
          if (event.target === event.currentTarget) hide();
        }}
      >
        {open && <CommandMenu page={page} groups={groups} copy={menu} email={email} onDone={hide} />}
      </dialog>
    </>
  );
}
