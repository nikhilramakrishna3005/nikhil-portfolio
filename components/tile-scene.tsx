"use client";

import { useEffect, useEffectEvent, useRef, type RefObject } from "react";
import type { BasketScene, CallsScene, OrbitScene, Tile } from "@/content/site";
import { gsap, motionOK, ScrollTrigger } from "@/lib/motion";

/*
 * The small animation on each tile of "More work", built from the project's own idea. Each is drawn
 * in a box 400 wide and 320 tall, in the page's colours, and scales with its tile. Sizes and
 * colours are set in app/globals.css under "More work".
 *
 * As written here each picture shows how its story ends, and that is what stands where motion is
 * not welcome. Where it is, the story plays from its start while the picture is on screen, and
 * waits while it is not. Only opacity, position and the length of a line are ever animated.
 *
 * Where a dash starts is animated as the SVG attribute, not as a style. The lines here are
 * measured from 0 to 1, and as a style GSAP rounds so small a length away.
 */

/** Where the dash of a line starts, as GSAP is to set it. */
const dashAt = (offset: number) => ({ attr: { "stroke-dashoffset": offset } });

/** The story starts once the picture's top edge has risen this far up the screen. */
const START = "top 88%";

type Select = ReturnType<typeof gsap.utils.selector>;
/** Puts a picture's story on the timeline, finding its parts with `select`. May return what undoes anything GSAP would not. */
type Build = (story: gsap.core.Timeline, select: Select) => void | (() => void);

/** Plays a picture's story while it is on screen. The timeline repeats for as long as it plays. */
function useStory(root: RefObject<SVGSVGElement | null>, build: Build) {
  const onBuild = useEffectEvent(build);

  useEffect(() => {
    const picture = root.current;
    if (!picture) return;
    const media = gsap.matchMedia();

    media.add(motionOK, () => {
      const story = gsap.timeline({ paused: true, repeat: -1 });
      const undo = onBuild(story, gsap.utils.selector(picture));
      // Its first frame is drawn now, so the end of the story is not seen before its start.
      story.progress(0);
      const seen = ScrollTrigger.create({
        trigger: picture,
        start: START,
        end: "bottom top",
        onToggle: (self) => (self.isActive ? story.play() : story.pause()),
      });
      if (seen.isActive) story.play();
      return () => {
        seen.kill();
        undo?.();
      };
    });

    return () => media.revert();
  }, [root]);
}

/** A tick, and a cross, each 12 wide with its top left corner at the given point. */
const tick = (x: number, y: number) => `M${x} ${y + 6.5}l4 4 8-9`;
const cross = (x: number, y: number) => `M${x + 1} ${y + 1}l10 10m0-10-10 10`;

/*
 * DialGuard: two reps press call at the same moment, and one attempt is left. Each press sends a
 * request up its wire to the contact. One gets the attempt. The other is stopped at the contact.
 * Who wins changes from one round to the next, since it is the lock that decides, not the rep.
 */
const CONTACT = { x: 200, y: 66 };
/** The top of the two buttons, and their size. */
const BUTTON = { y: 194, width: 140, height: 52 };
/** Each rep's button by its middle, the wire from it up to the contact, and where a request is stopped on it. */
const REPS = [
  { x: 94, wire: "M94 194C94 130 150 100 182 77", stop: { x: 167, y: 78 } },
  { x: 306, wire: "M306 194C306 130 250 100 218 77", stop: { x: 221, y: 78 } },
];
/** The line the words under the buttons stand on. */
const UNDER = 290;
/** The share of its wire a stopped request is still short of the contact. And the seconds one round takes. */
const STOPPED = 0.1;
const ROUND = 6.2;

/** A button as a rounded bar, by the middle of its width. */
const pill = (x: number) => ({ x: x - BUTTON.width / 2, y: BUTTON.y, width: BUTTON.width, height: BUTTON.height, rx: BUTTON.height / 2 });

function Calls({ scene }: { scene: CallsScene }) {
  const root = useRef<SVGSVGElement>(null);

  useStory(root, (story, select) => {
    const round = (won: number, at: number) => {
      const lost = 1 - won;
      const of = (rep: number, part: string) => select(`[data-rep="${rep}"] ${part}`);
      // Back to the moment before the press.
      story
        .set(select(".calls-way"), { ...dashAt(1), opacity: 1 }, at)
        .set(select(".calls-press, .calls-stop, .calls-verdict, .calls-none"), { opacity: 0 }, at)
        .set(select(".calls-rep"), { opacity: 1 }, at)
        .set(select(".calls-attempt, .calls-left, .calls-name"), { opacity: 1, scale: 1 }, at)
        // Both press at once.
        .to(select(".calls-button"), { scale: 0.93, duration: 0.12, transformOrigin: "50% 50%" }, at + 0.8)
        .to(select(".calls-button"), { scale: 1, duration: 0.3, ease: "back.out(3)" }, at + 0.92)
        // Both requests set off together. One reaches the contact. The other is stopped just short.
        .to(of(won, ".calls-way"), { ...dashAt(0), duration: 0.6, ease: "power1.inOut" }, at + 0.95)
        .to(of(lost, ".calls-way"), { ...dashAt(STOPPED), duration: 0.66, ease: "power1.inOut" }, at + 0.95)
        .to(select(".calls-attempt"), { scale: 0, opacity: 0, duration: 0.22, transformOrigin: "50% 50%" }, at + 1.52)
        .to(select(".calls-left"), { opacity: 0, duration: 0.15 }, at + 1.52)
        .to(select(".calls-none"), { opacity: 1, duration: 0.2 }, at + 1.62)
        .to(of(won, ".calls-press"), { opacity: 1, duration: 0.2 }, at + 1.55)
        .fromTo(
          of(lost, ".calls-stop"),
          { opacity: 0, scale: 0.4, transformOrigin: "50% 50%" },
          { opacity: 1, scale: 1, duration: 0.22, ease: "back.out(2.5)" },
          at + 1.62,
        )
        .to(of(lost, ".calls-way"), { opacity: 0.4, duration: 0.25 }, at + 1.7)
        .to(of(lost, ".calls-rep"), { opacity: 0.5, duration: 0.25 }, at + 1.7)
        .to(select(".calls-name"), { opacity: 0, duration: 0.15 }, at + 1.75)
        .to(of(won, ".calls-yes"), { opacity: 1, duration: 0.25 }, at + 1.85)
        .to(of(lost, ".calls-no"), { opacity: 1, duration: 0.25 }, at + 1.95)
        // Held, then cleared for the next round.
        .to(
          select(".calls-way, .calls-press, .calls-stop, .calls-verdict, .calls-none"),
          { opacity: 0, duration: 0.4 },
          at + ROUND - 0.6,
        )
        .to(select(".calls-rep, .calls-name, .calls-left"), { opacity: 1, duration: 0.4 }, at + ROUND - 0.5)
        .to(select(".calls-attempt"), { opacity: 1, scale: 1, duration: 0.3 }, at + ROUND - 0.4);
    };
    round(0, 0);
    round(1, ROUND);
    story.set({}, {}, 2 * ROUND);
  });

  return (
    <svg ref={root} className="tile-scene" viewBox="0 0 400 320" role="img" aria-label={scene.alt}>
      <g aria-hidden="true">
        {/* The contact: a ring, and in it the one attempt that is left. */}
        <text className="scene-label calls-left" x={CONTACT.x} y="24" textAnchor="middle" opacity="0">
          {scene.left}
        </text>
        <text className="scene-label calls-none" x={CONTACT.x} y="24" textAnchor="middle">
          {scene.none}
        </text>
        <circle className="scene-ring" cx={CONTACT.x} cy={CONTACT.y} r="20" />
        <circle className="scene-ink calls-attempt" cx={CONTACT.x} cy={CONTACT.y} r="8" opacity="0" />

        {REPS.map((rep, index) => {
          // As drawn, the first rep has the attempt and the second was stopped.
          const won = index === 0;
          return (
            <g key={rep.x} data-rep={index}>
              <path className="scene-guide" d={rep.wire} />
              <path className="scene-way calls-way" d={rep.wire} pathLength="1" opacity={won ? 1 : 0.4} strokeDashoffset={won ? 0 : STOPPED} />
              <path className="scene-stop calls-stop" d={cross(rep.stop.x, rep.stop.y)} opacity={won ? 0 : 1} />

              <g className="calls-rep" opacity={won ? 1 : 0.5}>
                <g className="calls-button">
                  <rect className="scene-outline" {...pill(rep.x)} />
                  <text className="scene-word" x={rep.x} y={BUTTON.y + 32} textAnchor="middle">
                    {scene.call}
                  </text>
                  {/* Pressed and through: the same button, filled. */}
                  <g className="calls-press" opacity={won ? 1 : 0}>
                    <rect className="scene-ink" {...pill(rep.x)} />
                    <text className="scene-word scene-on-ink" x={rep.x} y={BUTTON.y + 32} textAnchor="middle">
                      {scene.call}
                    </text>
                  </g>
                </g>
              </g>

              {/* Under each button: who pressed it, and then what came of it. */}
              <text className="scene-label scene-quiet calls-name" x={rep.x} y={UNDER} textAnchor="middle" opacity="0">
                {scene.reps[index]}
              </text>
              <g className="calls-verdict calls-yes" opacity={won ? 1 : 0}>
                <path className="scene-mark" d={tick(rep.x - 41, UNDER - 12)} />
                <text className="scene-label scene-strong" x={rep.x - 22} y={UNDER}>
                  {scene.allowed}
                </text>
              </g>
              <g className="calls-verdict calls-no" opacity={won ? 0 : 1}>
                <path className="scene-stop" d={cross(rep.x - 41, UNDER - 12)} />
                <text className="scene-label scene-strong" x={rep.x - 22} y={UNDER}>
                  {scene.blocked}
                </text>
              </g>
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/*
 * TapAct: the day's orbit. A timer runs at its centre, and its arc grows round the ring as the
 * seconds add up, after the arc of something tracked earlier. The seconds shown are real ones.
 *
 * Every part of the ring is the same circle, measured from 0 to 1 round from its top: an arc is a
 * dash of some length, and the dot at the running arc's end is a dash of none with round ends.
 * So moving them is only ever a change of where a dash starts or how long it is.
 */
const ORBIT = { x: 200, y: 160, r: 136 };
/** Shares of the ring: the earlier arc, the gap after it, and how far the running arc gets. */
const EARLIER = 0.14;
const GAP = 0.04;
const REACHES = 0.7;
/** Seconds the running arc takes, and how far it has got in the picture as drawn. */
const LAP = 12;
const DRAWN = 8;
const DOT = "0.0001 1";

const clock = (seconds: number) => `00:${String(seconds).padStart(2, "0")}`;

function Orbit({ scene }: { scene: OrbitScene }) {
  const root = useRef<SVGSVGElement>(null);
  const from = EARLIER + GAP;
  const drawn = (DRAWN / LAP) * REACHES;

  useStory(root, (story, select) => {
    const [digits] = select(".orbit-digits");
    const arc = select(".orbit-arc");
    const head = select(".orbit-head");
    const lap = { seconds: 0 };
    let shown = -1;
    const tell = () => {
      const seconds = Math.floor(lap.seconds + 0.001);
      if (seconds === shown) return;
      shown = seconds;
      digits.textContent = clock(seconds);
    };
    // The arc, the dot at its end and the seconds share one start, one length and one pace.
    story
      .set([...arc, ...head], { opacity: 1 }, 0)
      .fromTo(arc, { strokeDasharray: "0 1" }, { strokeDasharray: `${REACHES} 1`, duration: LAP, ease: "none" }, 0.4)
      .fromTo(head, dashAt(-from), { ...dashAt(-(from + REACHES)), duration: LAP, ease: "none" }, 0.4)
      .fromTo(lap, { seconds: 0 }, { seconds: LAP, duration: LAP, ease: "none", onUpdate: tell }, 0.4)
      // Held, then cleared for the next lap.
      .to([...arc, ...head], { opacity: 0, duration: 0.45 }, LAP + 1.8)
      .set({}, {}, LAP + 2.4);
    tell();
    return () => void (digits.textContent = clock(DRAWN));
  });

  const ring = { cx: ORBIT.x, cy: ORBIT.y, r: ORBIT.r, pathLength: 1 };

  return (
    <svg ref={root} className="tile-scene" viewBox="0 0 400 320" role="img" aria-label={scene.alt}>
      <g aria-hidden="true">
        <circle className="scene-track" {...ring} />
        {/* Turned so that the circle starts at the top of the ring and runs clockwise. */}
        <g transform={`rotate(-90 ${ORBIT.x} ${ORBIT.y})`}>
          <circle className="scene-arc scene-arc-past" {...ring} strokeDasharray={`${EARLIER} 1`} />
          <circle className="scene-arc orbit-arc" {...ring} strokeDasharray={`${drawn.toFixed(4)} 1`} strokeDashoffset={-from} />
          {/* The dot at the end of the running arc, and under it a little of the page's colour to set it off. */}
          <circle className="scene-head-edge orbit-head" {...ring} strokeDasharray={DOT} strokeDashoffset={-(from + drawn)} />
          <circle className="scene-head orbit-head" {...ring} strokeDasharray={DOT} strokeDashoffset={-(from + drawn)} />
        </g>

        <circle className="scene-ink" cx={ORBIT.x - 32} cy={ORBIT.y - 43} r="3.5" />
        <text className="scene-label" x={ORBIT.x - 22} y={ORBIT.y - 38}>
          {scene.activity}
        </text>
        <text className="scene-digits orbit-digits" x={ORBIT.x} y={ORBIT.y + 28} textAnchor="middle">
          {clock(DRAWN)}
        </text>
      </g>
    </svg>
  );
}

/*
 * NutriCart AI: a basket fills while a budget is spent. Each thing dropped in costs a few of the
 * budget's dots, more for a larger one. The last would cost more than is left, and is left out.
 */
const COINS = 12;
const COIN = { from: 122, to: 372, y: 24 };
/** What goes in the basket, in order: where it comes to rest, its size and what it costs. */
const GOODS = [
  { x: 160, y: 245, r: 31, cost: 3 },
  { x: 236, y: 238, r: 38, cost: 4 },
  { x: 146, y: 186, r: 23, cost: 2 },
  { x: 196, y: 172, r: 25, cost: 2 },
];
/** What does not fit the budget, and where it hangs over the basket while that is found out. */
const EXTRA = { x: 258, y: 84, r: 26 };
const SPENT = GOODS.reduce((sum, good) => sum + good.cost, 0);
/** The height a thing starts its fall from, under the budget's dots, and the seconds from one drop to the next. */
const DROP_FROM = 84;
const EVERY = 0.9;

function Basket({ scene }: { scene: BasketScene }) {
  const root = useRef<SVGSVGElement>(null);
  const coinAt = (index: number) => COIN.from + (index * (COIN.to - COIN.from)) / (COINS - 1);

  useStory(root, (story, select) => {
    const goods = select(".basket-good");
    const coins = select(".basket-coin");
    const extra = select(".basket-extra");
    story
      .set(goods, { y: (index) => DROP_FROM - GOODS[index].y, opacity: 0 }, 0)
      .set(coins, { opacity: 1, scale: 1 }, 0)
      .set(select(".basket-extra, .basket-over, .basket-within"), { opacity: 0, x: 0 }, 0);

    let paid = 0;
    GOODS.forEach((good, index) => {
      const at = 0.5 + index * EVERY;
      story
        .to(goods[index], { opacity: 1, duration: 0.12 }, at)
        .to(goods[index], { y: 0, duration: 0.55, ease: "bounce.out" }, at)
        // It lands, and its price leaves the budget.
        .to(coins.slice(paid, paid + good.cost), { opacity: 0.18, duration: 0.2, stagger: 0.07 }, at + 0.3);
      paid += good.cost;
    });

    const then = 0.5 + GOODS.length * EVERY + 0.2;
    story
      // One more comes, larger than what is left. It is weighed against the last dot, and goes.
      .fromTo(extra, { y: -18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: "power2.out" }, then)
      .to(coins.slice(paid), { scale: 1.45, duration: 0.18, repeat: 1, yoyo: true, transformOrigin: "50% 50%" }, then + 0.35)
      .to(select(".basket-over"), { opacity: 1, duration: 0.2 }, then + 0.4)
      .to(extra, { x: 5, duration: 0.07, repeat: 5, yoyo: true, ease: "sine.inOut" }, then + 0.5)
      .to([...extra, ...select(".basket-over")], { x: 48, opacity: 0, duration: 0.4, ease: "power2.in" }, then + 1.5)
      .to(select(".basket-within"), { opacity: 1, duration: 0.3 }, then + 1.9)
      // Held, then emptied for the next round.
      .to([...goods, ...select(".basket-within")], { opacity: 0, duration: 0.45 }, then + 4.4)
      .to(coins, { opacity: 1, duration: 0.45 }, then + 4.4)
      .set({}, {}, then + 5.2);
  });

  return (
    <svg ref={root} className="tile-scene" viewBox="0 0 400 320" role="img" aria-label={scene.alt}>
      <g aria-hidden="true">
        <text className="scene-label" x="28" y={COIN.y + 5}>
          {scene.budget}
        </text>
        {/* The budget, a dot for each part of it. As drawn, all but one are spent. */}
        {Array.from({ length: COINS }, (_, index) => (
          <circle key={index} className="scene-ink basket-coin" cx={coinAt(index)} cy={COIN.y} r="7" opacity={index < SPENT ? 0.18 : 1} />
        ))}

        {GOODS.map((good) => (
          <circle key={good.x} className="scene-ink basket-good" cx={good.x} cy={good.y} r={good.r} />
        ))}
        {/* The basket: a rim, and under it the body, open at the top. */}
        <path className="scene-outline scene-basket" d="M74 128h252M92 128l24 142q2 10 12 10h144q10 0 12-10l24-142" />

        <circle className="scene-over basket-extra" cx={EXTRA.x} cy={EXTRA.y} r={EXTRA.r} opacity="0" />
        <g className="basket-over" opacity="0">
          <text className="scene-label scene-strong" x={EXTRA.x + EXTRA.r + 12} y={EXTRA.y + 5}>
            {scene.over}
          </text>
        </g>
        <g className="basket-within">
          <path className="scene-mark" d={tick(137, 298)} />
          <text className="scene-label scene-strong" x="156" y="310">
            {scene.within}
          </text>
        </g>
      </g>
    </svg>
  );
}

/** The animation for a tile, by the kind its copy names. */
export function TileScene({ scene }: { scene: Tile["scene"] }) {
  if (scene.kind === "calls") return <Calls scene={scene} />;
  if (scene.kind === "orbit") return <Orbit scene={scene} />;
  return <Basket scene={scene} />;
}
