/*
 * The opening: the hero's portrait coming together as the page loads. For as long as it plays the
 * main thread is kept for it, so that none of its frames waits on anything else. This is where the
 * rest of the page finds out when its own turn comes.
 *
 * - The hero holds the opening from the moment it knows it has one to play, and says when its
 *   clock starts and when it is over: components/pixel-portrait.tsx.
 * - What the hero must have ready before the clock may start says so with settingUp. whenSet
 *   starts the clock: after all of that, after the frame that shows it has been drawn, and once the
 *   thread has nothing else to do.
 * - Everything else waits with afterOpening, or with whenNear until it is also near the screen,
 *   and is then run in idle time, one piece to an idle moment.
 *
 * A page with no hero, or one where motion is not welcome, has no opening. Its work is run in idle
 * time from the start.
 *
 * Nothing here draws or sets a time anyone sees: it only decides when work is done.
 */

/** Idle work is run by this many milliseconds after it was asked for, whether the thread came free or not. */
const IDLE_WITHIN = 400;
/** The clock starts by this long after everything is set, in milliseconds, even on a thread that never comes free. */
const FREE_WITHIN = 250;
/** And by this many frames after the page's first, whatever is still being set up: nothing can keep the portrait away. */
const SET_FRAMES = 45;
/** How near the screen counts as near: within a screen's height of it, above or below. */
const NEAR = "100% 0px";

/** Runs `run` when the thread has nothing else to do. What it returns calls that off. */
export function whenIdle(run: () => void, within = IDLE_WITHIN): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(() => run(), { timeout: within });
    return () => cancelIdleCallback(id);
  }
  // A browser with no idle callbacks: its own task, after whatever is already waiting.
  const id = setTimeout(run, 1);
  return () => clearTimeout(id);
}

/** Resolves when the thread has nothing else to do: a pause between two pieces of work, so neither holds a frame up. */
export function idle(): Promise<void> {
  return new Promise((resolve) => whenIdle(resolve));
}

// Whether the page has come alive: its first render in the browser is done, and every part of it
// has had the chance to say what it is.
let alive = false;
// Openings that are not over yet, and those of them whose clock has not started.
let held = 0;
let waiting = 0;
const watchers = new Set<() => void>();

type Job = { run: () => void; stop: (() => void) | null };
/** Work that waits for the opening to be over. */
const queue = new Set<Job>();

const free = () => alive && held === 0;

/** In an idle moment: runs the job if its turn has come, and puts it back to wait if not. */
function schedule(job: Job) {
  job.stop = whenIdle(() => {
    job.stop = null;
    if (free()) job.run();
    else queue.add(job);
  });
}

/** Everything that was waiting gets an idle moment of its own, if its turn has come. */
function release() {
  if (!free()) return;
  for (const job of [...queue]) {
    queue.delete(job);
    schedule(job);
  }
}

function tell() {
  for (const watcher of [...watchers]) watcher();
}

/**
 * The page says it has come alive. components/smooth-scroll.tsx does, from the root layout, in the
 * same turn as every other part of the page starts: so anything waiting here knows by now whether
 * there is an opening to wait for.
 */
export function pageAlive() {
  if (alive) return;
  alive = true;
  release();
}

/** An opening, for the one that plays it. */
export type Opening = {
  /** Its clock has started. */
  begun(): void;
  /** It is over, or will never play. Safe to say more than once. */
  over(): void;
};

/** The hero says it has an opening to play. Until it says it is over, the rest of the page waits. */
export function holdOpening(): Opening {
  let state: "waiting" | "playing" | "over" = "waiting";
  held++;
  waiting++;
  tell();
  return {
    begun() {
      if (state !== "waiting") return;
      state = "playing";
      waiting--;
      tell();
    },
    over() {
      if (state === "over") return;
      if (state === "waiting") waiting--;
      state = "over";
      held--;
      tell();
      release();
    },
  };
}

/** Whether an opening is held whose clock has not started: what moves with it stays still until it does. */
export function openingWaits(): boolean {
  return waiting > 0;
}

/** Calls `watcher` whenever an opening is held, begins or ends. Returns what stops it. */
export function watchOpening(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
  };
}

/**
 * Runs `run` once the opening is over, in idle time: at the first idle moment on a page that has
 * none. Never in the turn it is asked in. What it returns calls it off.
 */
export function afterOpening(run: () => void): () => void {
  const job: Job = { run, stop: null };
  schedule(job);
  return () => {
    job.stop?.();
    job.stop = null;
    queue.delete(job);
  };
}

/**
 * Runs `run` once the opening is over and `element` is near the screen, in idle time. What it
 * returns calls it off.
 */
export function whenNear(element: Element, run: () => void): () => void {
  let stop = () => {};
  const cancel = afterOpening(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        seen.disconnect();
        stop = whenIdle(run);
      },
      { rootMargin: NEAR },
    );
    seen.observe(element);
    stop = () => seen.disconnect();
  });
  return () => {
    cancel();
    stop();
  };
}

// Parts of the hero that are still being set up.
let setting = 0;
const setWaiters = new Set<() => void>();

/**
 * A part of the hero says it has work to do before the opening may begin. What it returns says the
 * work is done: safe to call more than once.
 */
export function settingUp(): () => void {
  setting++;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--setting === 0) for (const waiter of [...setWaiters]) waiter();
  };
}

/**
 * Calls `begin` when the opening may start its clock:
 *   - a frame after it is asked, so every part of the hero has said what it has to set up;
 *   - once all of that is done, and the frame that shows it has been drawn;
 *   - when the thread has nothing else to do.
 * It never waits on a tab nobody is looking at: frames do not come there, and neither does this.
 * What it returns calls it off.
 */
export function whenSet(begin: () => void): () => void {
  let stopped = false;
  let frame = 0;
  let frames = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopIdle: (() => void) | null = null;

  const set = () => {
    cancelAnimationFrame(frame);
    setWaiters.delete(set);
    // Out of the frame that was just drawn, and then whenever the thread is free.
    timer = setTimeout(() => {
      stopIdle = whenIdle(() => {
        stopIdle = null;
        if (!stopped) begin();
      }, FREE_WITHIN);
    }, 0);
  };
  const look = () => {
    if (setting === 0 || ++frames >= SET_FRAMES) return set();
    frame = requestAnimationFrame(look);
  };
  frame = requestAnimationFrame(() => {
    if (setting === 0) return set();
    setWaiters.add(set);
    frame = requestAnimationFrame(look);
  });

  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    stopIdle?.();
    setWaiters.delete(set);
  };
}
