"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CommandMenu } from "@/components/command-menu";
import type { Link, NavCopy } from "@/content/site";
import { currentSection } from "@/lib/nav/current";
import type { MenuGroup } from "@/lib/nav/menu";

type Props = {
  bar: Omit<NavCopy, "menu">;
  menu: NavCopy["menu"];
  resume: Link;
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

/** Where the page stands, as "shown:current": whether the hero has gone, and which listed section is being read. */
function readPage(sections: Link[]): string {
  const hero = document.querySelector(HERO);
  const shown = hero ? hero.getBoundingClientRect().bottom <= 0 : true;
  const tops = sections.map(
    (section) => document.getElementById(section.href.slice(1))?.getBoundingClientRect().top ?? Infinity,
  );
  const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - END;
  return `${shown ? 1 : 0}:${currentSection(tops, LINE * window.innerHeight, atEnd)}`;
}

const never = () => () => {};
const onMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/**
 * The bar and the menu. The bar is fixed to the top of the screen and stays out of the way until
 * the hero has gone. It marks the section being read. The menu opens from its button, or with
 * Cmd+K or Ctrl+K from anywhere on the page, and the same keys close it.
 */
export function SiteBar({ bar, menu, resume, email, groups }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const page = useSyncExternalStore(
    subscribeToScroll,
    () => readPage(bar.sections),
    () => "0:-1",
  );
  const mac = useSyncExternalStore(never, onMac, () => false);
  const [shown, current] = page.split(":").map(Number);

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
      <header className="site-bar" data-shown={shown === 1}>
        <nav className="site-bar-row" aria-label={bar.label}>
          <a href={bar.top.href} className="site-bar-name">
            {bar.top.label}
          </a>
          <ul className="site-bar-links">
            {bar.sections.map((section, index) => (
              <li key={section.href}>
                <a href={section.href} className="site-bar-link" aria-current={index === current ? "location" : undefined}>
                  {section.label}
                </a>
              </li>
            ))}
            <li>
              <a href={resume.href} className="site-bar-link">
                {resume.label}
              </a>
            </li>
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
        {open && <CommandMenu groups={groups} copy={menu} email={email} onDone={hide} />}
      </dialog>
    </>
  );
}
