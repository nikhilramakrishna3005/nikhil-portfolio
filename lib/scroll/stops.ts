import type Lenis from "lenis";
import Snap from "lenis/snap";
import { drawn, ease, glideTime, HANDED, REACH, still, stopFor, type Hand } from "./rest.ts";

/** A section whose top the page may be drawn to. */
const STOP = "[data-stop]";
/** The theme's pull cord, while it is held. */
const HELD = ".site-bar-cord[data-held]";
/** The keys that scroll the page, or move its place to something that may. */
const KEYS = /^(Arrow(Up|Down)|Page(Up|Down)|Home|End| |Tab)$/;

let drawing = false;

/** Whether the page is being drawn to a stop just now. The bar keeps its shape through that. */
export function beingDrawn(): boolean {
  return drawing;
}

/**
 * Draws the page to the top of a section when a scroll ends near one: lib/scroll/rest.ts says
 * when and where. The stops are the elements marked `data-stop`, and Lenis's own Snap keeps their
 * places and makes the glide.
 *
 * Snap's own timer is not used. It pulls a fixed time after the last wheel or touch, whether or
 * not the page has stopped, and pulls back a scroll that only just left a stop. Here the page is
 * drawn only once it lies still, only after the wheel or a finger, never with the cord held, and
 * anything the visitor does takes the scroll back at once.
 *
 * `everyFrame` runs `watch` on the clock that drives Lenis, and returns what stops it. What this
 * returns ends it all.
 */
export function keepStops(lenis: Lenis, everyFrame: (watch: () => void) => () => void): () => void {
  const snap = new Snap(lenis, {
    easing: ease,
    onSnapStart: () => {
      drawing = true;
    },
    onSnapComplete: () => land(),
  });
  snap.stop();

  let kept: HTMLElement[] = [];
  let forget = () => {};
  /** Where the page last lay still, and where it lay when the scroll now under way began. */
  let rest = lenis.scroll;
  let from = rest;
  let seen = rest;
  let moving = false;
  /** What last scrolled the page and when, and what is moving it now. */
  let hand: Hand = "";
  let handed = -Infinity;
  let by: Hand = "";
  let moved = -Infinity;
  let touched = false;

  /** The stops on this page, from the top down: Snap measures them, and again when the page changes size. */
  const places = () => {
    const found = [...document.querySelectorAll<HTMLElement>(STOP)];
    if (found.length !== kept.length || found.some((element, at) => element !== kept[at])) {
      forget();
      kept = found;
      forget = snap.addElements(found, { align: "start" });
    }
    // In the order and to the pixel Snap itself counts them in.
    return [...snap.elements.values()].map((element) => Math.ceil(element.rect.top)).sort((a, b) => a - b);
  };

  const land = () => {
    drawing = false;
    moving = false;
    rest = seen = lenis.scroll;
  };

  /** The visitor has taken the scroll back: the glide ends where it is. */
  const letGo = () => {
    if (!drawing) return;
    lenis.reset();
    land();
  };

  const onScroll = () => {
    const y = lenis.scroll;
    if (y === seen) return;
    seen = y;
    const time = performance.now();
    moved = time;
    if (drawing) {
      if (lenis.userData?.initiator === "snap") return;
      // Something else is moving the page now.
      drawing = false;
    }
    if (!moving) {
      moving = true;
      from = rest;
      by = "";
    }
    if (time - handed < HANDED) by = hand;
  };

  const watch = () => {
    if (!moving || drawing) return;
    const now = performance.now();
    const smooth = lenis.isScrolling === "smooth";
    if (!still({ now, touched, handed, moved, smooth, speed: lenis.velocity })) return;
    moving = false;
    const y = lenis.scroll;
    const began = from;
    rest = y;
    if (!drawn(by) || lenis.isStopped || document.querySelector(HELD)) return;
    const stops = places();
    const reach = REACH * window.innerHeight;
    const to = stopFor(y, began, stops, reach, lenis.limit);
    if (to === undefined) return;
    snap.options.duration = glideTime(to - y, reach);
    snap.goTo(stops.indexOf(to));
  };

  const scrolled = (how: Hand) => {
    hand = how;
    handed = performance.now();
  };
  const onWheel = (event: WheelEvent) => {
    // A pinch on a trackpad arrives as a wheel with Ctrl held: it zooms, and scrolls nothing.
    if (!event.ctrlKey) scrolled("wheel");
  };
  const onTouchStart = () => {
    touched = true;
    letGo();
  };
  const onTouchMove = () => {
    touched = true;
    scrolled("touch");
  };
  const onTouchEnd = (event: TouchEvent) => {
    touched = event.touches.length > 0;
    if (!touched) handed = performance.now();
  };
  const onKey = (event: KeyboardEvent) => {
    if (!KEYS.test(event.key)) return;
    scrolled("keys");
    letGo();
  };

  const off = lenis.on("scroll", onScroll);
  const unwatch = everyFrame(watch);
  const passive = { passive: true } as const;
  window.addEventListener("wheel", onWheel, passive);
  window.addEventListener("touchstart", onTouchStart, passive);
  window.addEventListener("touchmove", onTouchMove, passive);
  window.addEventListener("touchend", onTouchEnd, passive);
  window.addEventListener("touchcancel", onTouchEnd, passive);
  window.addEventListener("keydown", onKey, true);

  return () => {
    off();
    unwatch();
    window.removeEventListener("wheel", onWheel);
    window.removeEventListener("touchstart", onTouchStart);
    window.removeEventListener("touchmove", onTouchMove);
    window.removeEventListener("touchend", onTouchEnd);
    window.removeEventListener("touchcancel", onTouchEnd);
    window.removeEventListener("keydown", onKey, true);
    drawing = false;
    forget();
    snap.destroy();
  };
}
