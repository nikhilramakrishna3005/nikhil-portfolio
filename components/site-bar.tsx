"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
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
/** From this width up the links stand in the bar. Below it they are in the list the Menu button opens. */
const WIDE = "(min-width: 900px)";

type Stand = { shown: boolean; current: number };

/**
 * Where the page stands: whether the hero has gone, and which of the places on this page that the
 * bar lists is being read. A page with no hero shows the bar from the start.
 */
function readPage(places: string[]): Stand {
  const hero = document.querySelector(HERO);
  const shown = hero ? hero.getBoundingClientRect().bottom <= 0 : true;
  const tops = places.map((place) => document.getElementById(place)?.getBoundingClientRect().top ?? Infinity);
  const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - END;
  return { shown, current: currentSection(tops, LINE * window.innerHeight, atEnd) };
}

/**
 * Follows the page with IntersectionObserver, not with the scroll: it reports when the hero leaves
 * or comes back, and each time a listed section's edge crosses the line it is read from. So the
 * bar works the same under the smooth scrolling and without it, and nothing runs while the page
 * moves inside one section.
 */
function watchPage(places: string[], onChange: (stand: Stand) => void): () => void {
  const report = () => onChange(readPage(places));
  const line = `-${LINE * 100}% 0px -${(1 - LINE) * 100}% 0px`;
  const sections = new IntersectionObserver(report, { rootMargin: line });
  const hero = new IntersectionObserver(report, { threshold: 0 });
  const end = new IntersectionObserver(report, { threshold: 0 });
  for (const place of places) {
    const element = document.getElementById(place);
    if (element) sections.observe(element);
  }
  const first = document.querySelector(HERO);
  if (first) hero.observe(first);
  // The foot of the page coming on screen is where the last section becomes the one being read.
  const last = document.body.lastElementChild;
  if (last) end.observe(last);
  window.addEventListener("resize", report);
  report();
  return () => {
    sections.disconnect();
    hero.disconnect();
    end.disconnect();
    window.removeEventListener("resize", report);
  };
}

const never = () => () => {};
const onMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/**
 * The bar and the two menus. The bar is fixed to the top of the screen: his name, which leads to
 * the top, then the sections, the projects page and the resume. On the home page it stays out of
 * the way until the hero has gone, and marks the section being read with a red line. On any other
 * page it is there from the start, and marks that page.
 *
 * Below 900px the links do not fit, and a Menu button opens the same links as a list under the
 * bar. The search menu opens with Cmd+K or Ctrl+K from anywhere on the page, and the same keys
 * close it.
 */
export function SiteBar({ page, label, top, links, menu, email, groups }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  // The places on this page that the bar lists, in page order.
  const places = links.map((link) => hrefOn(page, link.href)).filter((href) => href.startsWith("#")).map((href) => href.slice(1));
  // Only the home page has a hero to wait for.
  const always = !links.some((link) => !link.kind && hrefOn(page, link.href).startsWith("#"));
  const [stand, setStand] = useState<Stand>({ shown: always, current: -1 });
  const mac = useSyncExternalStore(never, onMac, () => false);
  const reading = stand.current >= 0 ? places[stand.current] : undefined;
  // The list of links a narrow screen opens from the Menu button.
  const [listed, setListed] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const sheetId = useId();
  const key = places.join(" ");

  useEffect(() => {
    return watchPage(key ? key.split(" ") : [], (next) =>
      setStand((was) => (was.shown === next.shown && was.current === next.current ? was : next)),
    );
  }, [key]);

  // The list closes on Escape, on a press anywhere else, and where the screen grows wide enough for the bar's own links.
  useEffect(() => {
    if (!listed) return;
    const close = () => setListed(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      toggle.current?.focus();
    };
    const onPress = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!sheet.current?.contains(target) && !toggle.current?.contains(target)) close();
    };
    const wide = window.matchMedia(WIDE);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPress);
    wide.addEventListener("change", close);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPress);
      wide.removeEventListener("change", close);
    };
  }, [listed]);

  const hide = () => dialog.current?.close();
  /** One link, as the row and the list both show it. */
  const item = (link: BarItem, className: string) => (
    <li key={`${link.kind} ${link.href}`} data-kind={link.kind}>
      <SiteLink
        href={link.href}
        page={page}
        className={className}
        aria-current={link.current ? "page" : hrefOn(page, link.href) === `#${reading}` ? "location" : undefined}
      >
        {link.kind === "back" && <Arrow className="rotate-90 text-action" />}
        <span>{link.label}</span>
      </SiteLink>
    </li>
  );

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
      <header className="site-bar" data-shown={always || stand.shown} data-listed={listed}>
        <nav className="site-bar-row" aria-label={label}>
          <SiteLink href={top.href} page={page} className="site-bar-name">
            {top.label}
          </SiteLink>
          <ul className="site-bar-links">{links.map((link) => item(link, "site-bar-link"))}</ul>
          <button
            ref={toggle}
            type="button"
            className="site-bar-menu"
            aria-expanded={listed}
            aria-controls={sheetId}
            aria-keyshortcuts="Meta+K Control+K"
            title={mac ? menu.keys.mac : menu.keys.other}
            onClick={() => setListed((was) => !was)}
          >
            {menu.open}
            <span className="site-bar-menu-mark" aria-hidden="true" />
          </button>
        </nav>
        {/* The same links, one under another, for a screen too narrow for the row. */}
        <div ref={sheet} id={sheetId} className="site-bar-sheet" hidden={!listed}>
          <ul onClick={() => setListed(false)}>{links.map((link) => item(link, "site-bar-sheet-link"))}</ul>
        </div>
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
