"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { Arrow } from "@/components/arrow";
import { CommandMenu } from "@/components/command-menu";
import { SiteLink } from "@/components/site-link";
import { ThemeCord } from "@/components/theme-cord";
import type { BarLink, Link, NavCopy } from "@/content/site";
import { motionOK } from "@/lib/motion";
import type { CharmPicture } from "@/lib/nav/charm";
import { currentSection } from "@/lib/nav/current";
import { hrefOn } from "@/lib/nav/href";
import type { MenuGroup } from "@/lib/nav/menu";
import { inPage, restart, travelled, type BarState } from "@/lib/nav/travel";

/**
 * A link in the bar. Without a kind it is a section of the home page. "page" is a page or a file,
 * set a little apart from the sections, and "back" the way home from another page.
 */
export type BarItem = Link & { room?: BarLink["room"]; kind?: "page" | "back"; current?: boolean; out?: boolean };

type Props = {
  /** The page the bar is shown on. */
  page: string;
  /** Names the bar. */
  label: string;
  /** His name, which leads to the top of the home page. */
  top: Link;
  /** His name in three letters, for the bar when it is small. */
  monogram: string;
  /** Every link is given in full, page and place. */
  links: BarItem[];
  menu: NavCopy["menu"];
  /** What the theme switch is called on each theme. */
  theme: NavCopy["theme"];
  /** The charm on the theme's pull cord: its files, and its sizes for the stylesheet. */
  charm: CharmPicture;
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
/** From this width up the links stand in the bar. Below it they are in the list the menu button opens. */
const WIDE = "(min-width: 1000px)";
/** A link has been followed: the bar keeps its shape for at least this long, in ms, and then for as long as the page goes on moving. */
const JUMP = 900;
/**
 * The change of shape takes 550ms, as the reference's video has it, where the reference's page took
 * 480: --morph-time in app/globals.css. The wait below is that page's, stretched as much.
 */
const STRETCH = 550 / 480;
/** The same after the Menu button has opened the bar out. */
const OPENED = Math.round(650 * STRETCH);
/** The page counts as still moving to where a link sent it while scroll events are no further apart than this, in ms. */
const GLIDE_GAP = 160;
/**
 * Once the bar has opened out far enough for its links to begin to show, in ms, the keyboard's place
 * moves on to them. The stylesheet lets them be reached from 300ms and starts their fade at 360ms.
 */
const FOCUS_AFTER = 380;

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

/** Whether a click on this link moves the page to a place on it, and does not load anything. */
function staysOnPage(link: HTMLAnchorElement): boolean {
  if (link.target && link.target !== "_self") return false;
  try {
    const to = new URL(link.href, window.location.href);
    return to.origin === window.location.origin && to.pathname === window.location.pathname && to.hash !== "";
  } catch {
    return false;
  }
}

/**
 * The bar and the two menus. One glass surface, fixed to the top of the screen, with two shapes.
 * Opened out it is as wide as the screen: his name, the sections, the projects page, the resume.
 * Drawn in it is a small capsule in the middle: his name in three letters and a Menu button. The
 * theme's pull cord hangs from its right in both, with a keychain charm on its end.
 *
 * The scroll decides the shape. Far enough down in one go and it opens out, far enough up and it
 * draws in, and anything less leaves it as it is: lib/nav/travel.ts. It keeps its shape while a
 * link is taking the page somewhere, while the pointer or the keyboard is inside it, while the
 * cord is held, and while the list of links is open. Changing shape only changes attributes: the
 * bar, the cord and what they hold are never built again, and the look of each shape is in
 * app/globals.css under "Navigation".
 *
 * On the home page it stays out of the way until the hero has gone, and marks the section being
 * read with a red line that slides from one link to the next. On any other page it is there from
 * the start, opened out, and marks that page.
 *
 * Below 1000px the links do not fit, and the menu button opens the same links as a list under the
 * bar. The search menu opens with Cmd+K or Ctrl+K from anywhere on the page, and the same keys
 * close it.
 */
export function SiteBar({ page, label, top, monogram, links, menu, theme, charm, email, groups }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  // The places on this page that the bar lists, in page order.
  const places = links.map((link) => hrefOn(page, link.href)).filter((href) => href.startsWith("#")).map((href) => href.slice(1));
  // Only the home page has a hero to wait for.
  const always = !links.some((link) => !link.kind && hrefOn(page, link.href).startsWith("#"));
  const [stand, setStand] = useState<Stand>({ shown: always, current: -1 });
  // A page that shows the bar from the start was reached by a link, and shows it opened out.
  const [state, setState] = useState<BarState>(always ? "expanded" : "compact");
  const mac = useSyncExternalStore(never, onMac, () => false);
  const reading = stand.current >= 0 ? places[stand.current] : undefined;
  // The list of links a narrow screen opens from the menu button.
  const [listed, setListed] = useState(false);
  const header = useRef<HTMLElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const progress = useRef<HTMLSpanElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const sheetId = useId();
  const key = places.join(" ");

  /*
   * What the scroll needs between one frame and the next. None of it is drawn, so none of it is
   * React state: the page can scroll without React hearing of it.
   */
  const live = useRef({
    state,
    /** The pointer is over the bar. */
    over: false,
    /** The keyboard's place is in the bar. */
    keyed: false,
    /** The cord is held. */
    held: false,
    listed: false,
    /** A link is taking the page somewhere until this time, and for as long after it as the page keeps moving. */
    jumpUntil: 0,
    /** The scroll, as far as it has been followed. Set once the page has been read. */
    travel: restart(0),
    /** Reads the page's place again, so the count starts from here. */
    recount: () => {},
  });

  /** Gives the bar a shape. Asking for the one it has does nothing. */
  const become = (next: BarState) => {
    if (live.current.state === next) return;
    live.current.state = next;
    setState(next);
  };

  useEffect(() => {
    live.current.listed = listed;
  }, [listed]);

  useEffect(() => {
    return watchPage(key ? key.split(" ") : [], (next) =>
      setStand((was) => (was.shown === next.shown && was.current === next.current ? was : next)),
    );
  }, [key]);

  // The scroll: the line that shows how far down the page is, and the bar's shape.
  useEffect(() => {
    const now = live.current;
    let frame = 0;
    let limit = 0;
    const measure = () => {
      limit = document.documentElement.scrollHeight - window.innerHeight;
    };
    const place = () => inPage(window.scrollY, limit);
    now.recount = () => {
      now.travel = restart(place());
    };

    const follow = () => {
      frame = 0;
      const y = place();
      if (progress.current) progress.current.style.scale = `${limit > 0 ? (y / limit).toFixed(4) : 0} 1`;
      const time = performance.now();
      if (now.jumpUntil) {
        if (time < now.jumpUntil) {
          // Still on its way: each movement keeps the bar as it is a little longer.
          now.jumpUntil = Math.max(now.jumpUntil, time + GLIDE_GAP);
          now.travel = restart(y);
          return;
        }
        now.jumpUntil = 0;
      }
      if (now.over || now.keyed || now.held || now.listed) {
        now.travel = restart(y);
        return;
      }
      const next = travelled(now.travel, y);
      now.travel = next.travel;
      if (next.to && next.to !== now.state) {
        now.state = next.to;
        setState(next.to);
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(follow);
    };
    const onSize = () => {
      measure();
      onScroll();
    };
    /** The visitor has taken the scroll back from a link that was moving the page. */
    const takeOver = () => {
      now.jumpUntil = 0;
    };
    const onKey = (event: KeyboardEvent) => {
      if (/^(Arrow(Up|Down)|Page(Up|Down)|Home|End| )$/.test(event.key)) takeOver();
    };

    measure();
    now.recount();
    follow();
    const sized = new ResizeObserver(onSize);
    sized.observe(document.body);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onSize);
    window.addEventListener("wheel", takeOver, { passive: true });
    window.addEventListener("touchstart", takeOver, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      sized.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onSize);
      window.removeEventListener("wheel", takeOver);
      window.removeEventListener("touchstart", takeOver);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  // A link to a place on this page, anywhere on it: the bar opens out and stays so until the page has got there.
  useEffect(() => {
    const now = live.current;
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || !staysOnPage(link)) return;
      now.jumpUntil = performance.now() + JUMP;
      now.recount();
      if (now.state !== "expanded") {
        now.state = "expanded";
        setState("expanded");
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // The red line stands under the link being read, as wide as its words, and slides there from the last one.
  useEffect(() => {
    const line = mark.current;
    const within = row.current;
    if (!line || !within) return;
    const lay = () => {
      const words = within.querySelector<HTMLElement>("[aria-current] > span");
      const box = words?.getBoundingClientRect();
      if (!box || box.width === 0) {
        line.dataset.on = "false";
        return;
      }
      // Where there was no line before, it appears in its place and does not slide in from the edge.
      const fresh = line.dataset.on !== "true";
      if (fresh) line.style.transition = "none";
      line.style.width = `${box.width.toFixed(2)}px`;
      line.style.translate = `${(box.left - within.getBoundingClientRect().left).toFixed(2)}px 0`;
      if (fresh) {
        void line.offsetWidth;
        line.style.transition = "";
      }
      line.dataset.on = "true";
    };
    lay();
    const sized = new ResizeObserver(lay);
    sized.observe(within);
    document.fonts?.ready.then(lay);
    return () => sized.disconnect();
  }, [reading, page]);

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

  /**
   * The Menu button of the small bar. It opens the bar out, and on a narrow screen the list of
   * links with it. The button itself is then out of reach, so the keyboard's place moves on: to
   * the link being read, or to the button that closes the list.
   */
  const openOut = () => {
    live.current.jumpUntil = performance.now() + OPENED;
    live.current.recount();
    become("expanded");
    if (window.matchMedia(WIDE).matches) {
      const wait = window.matchMedia(motionOK).matches ? FOCUS_AFTER : 0;
      window.setTimeout(() => {
        const within = row.current;
        const next = within?.querySelector<HTMLElement>("[aria-current]") ?? within?.querySelector<HTMLElement>("a");
        next?.focus({ preventScroll: true });
      }, wait);
    } else {
      setListed(true);
      window.setTimeout(() => toggle.current?.focus({ preventScroll: true }), 0);
    }
  };

  const hide = () => dialog.current?.close();
  /** One link, as the row and the list both show it. */
  const item = (link: BarItem, className: string) => (
    <li key={`${link.kind} ${link.href}`} data-kind={link.kind} data-out={link.out}>
      <SiteLink
        href={link.href}
        page={page}
        className={className}
        aria-current={link.current ? "page" : hrefOn(page, link.href) === `#${reading}` ? "location" : undefined}
      >
        {link.kind === "back" && <Arrow className="rotate-90 text-action" />}
        <span>{link.label}</span>
        {link.out && <Arrow className="-rotate-135" />}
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

  /** Whether the keyboard's place is in the bar. Read when focus moves, not while the page scrolls. */
  const readFocus = () => {
    live.current.keyed = header.current?.querySelector(":focus-visible") != null;
  };
  const small = state === "compact";

  return (
    <>
      <header
        ref={header}
        className="site-bar"
        data-shown={always || stand.shown}
        data-state={state}
        data-listed={listed}
        // The charm's sizes, which the row's end and the cord's place are worked out from.
        style={charm.style as CSSProperties}
        onPointerEnter={() => (live.current.over = true)}
        onPointerLeave={() => (live.current.over = false)}
        onFocus={readFocus}
        onBlur={() => window.setTimeout(readFocus, 0)}
      >
        <div className="site-bar-glass">
          <nav className="site-bar-clip" aria-label={label}>
            {/* Opened out: laid out across the whole screen whatever the glass is doing, so nothing in it moves or wraps while the glass changes shape. */}
            <div className="site-bar-mid">
              <div ref={row} className="site-bar-row" inert={small}>
                <SiteLink href={top.href} page={page} className="site-bar-name">
                  {top.label}
                </SiteLink>
                <ul className="site-bar-links">{links.filter((link) => link.kind !== "page").map((link) => item(link, "site-bar-link"))}</ul>
                <div className="site-bar-tools">
                  <ul className="site-bar-pages">{links.filter((link) => link.kind === "page").map((link) => item(link, "site-bar-link"))}</ul>
                  <button
                    ref={toggle}
                    type="button"
                    className="site-bar-burger"
                    aria-label={menu.open}
                    aria-expanded={listed}
                    aria-controls={sheetId}
                    aria-keyshortcuts="Meta+K Control+K"
                    title={mac ? menu.keys.mac : menu.keys.other}
                    onClick={() => setListed((was) => !was)}
                  >
                    <span className="site-bar-burger-mark" aria-hidden="true" />
                  </button>
                </div>
                <span ref={mark} className="site-bar-mark" data-on="false" aria-hidden="true" />
              </div>
            </div>
            {/* Drawn in. */}
            <div className="site-bar-mini" inert={!small}>
              <SiteLink href={top.href} page={page} className="site-bar-monogram" aria-label={top.label}>
                {monogram}
              </SiteLink>
              <button type="button" className="site-bar-open" onClick={openOut}>
                <span className="site-bar-open-mark" aria-hidden="true" />
                {menu.open}
              </button>
            </div>
            <span ref={progress} className="site-bar-progress" aria-hidden="true" />
          </nav>
          <div className="site-bar-seat">
            <ThemeCord labels={theme} charm={charm} shape={state} onHold={(held) => (live.current.held = held)} />
          </div>
        </div>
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
