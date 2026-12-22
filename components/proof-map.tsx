"use client";

import { ChevronDown } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { Arrow } from "@/components/arrow";
import { SiteLink } from "@/components/site-link";
import { SkillIcon } from "@/components/skill-icon";
import type { SkillsCopy } from "@/content/site";
import { gsap, motionOK, ScrollTrigger } from "@/lib/motion";
import { ARRIVE, cardDelay, chipDelay, headingDelay, ICON, iconDelay, SWEEP, sweepDelay } from "@/lib/skills/entrance";
import { iconsFor } from "@/lib/skills/icons";
import { allSkills, lit, sameFocus, standing, type Focus, type MapProof, type MapSkill, type ProofMap as MapData, type Standing } from "@/lib/skills/map";
import { cardPress, chipPress, FIRST_OPEN, litIn, toggled } from "@/lib/skills/press";
import { tilt, type Tilt } from "@/lib/skills/tilt";
import { wirePath, type Box } from "@/lib/skills/wire";
import { fill } from "@/lib/text";

type Props = {
  map: MapData;
  /** The page the map is shown on. A chip that leads to a place on it scrolls there. */
  page: string;
  copy: SkillsCopy["proofs"];
};

/** A wire as it is drawn: its path in the overlay's own box. */
type Shape = { key: string; d: string };

/**
 * What is in focus and the wires that show it. A focus put there by a tap is pinned: it stays
 * until a tap or the keyboard moves it, whatever the pointer passes over meanwhile. One from a
 * pointer or the keyboard goes when that moves on.
 */
type Active = { focus: Focus; shapes: Shape[]; pinned: boolean };

/** Everything here that moves, as long as motion is welcome. */
type Motion = {
  /** Leans a card toward the pointer, or sets it level again. */
  lean: (skill: string, to: Tilt | null) => void;
  /** Raises the cards a chip has lit, and sets every other down. */
  lift: (skills: ReadonlySet<string>) => void;
  /** Brings the wires on the screen in line with those wanted: draws the new, fades the old. */
  wire: (shapes: Shape[]) => void;
  /** Brings in the cards of a group that has just been opened. */
  reveal: (group: number) => void;
};

/**
 * Wide enough for wires, and for a click on a chip to follow it. Narrower, a press on a chip only
 * lights. The groups fold further up, below 1100px, which is set in globals.css alone.
 */
const WIDE = "(min-width: 769px)";
/** A pointer that leaves a card for its neighbour crosses a gap. The focus waits this long, in ms, before it goes. */
const LINGER = 90;
/** How long a wire takes to draw, and to fade once it is no longer wanted, in seconds. */
const DRAW = 0.4;
const FADE = 0.14;
/** How long a card takes to follow the pointer, in seconds, and how deep the space it leans in is, in px. */
const LEAN = 0.45;
const DEPTH = 700;
/** How far a card rises when a chip lights it, in px, and how long it takes, in seconds. */
const LIFT = -3;
const RAISE = 0.3;
/** How long a chip takes to count up to its number, in seconds. */
const COUNT = 0.9;
/** The entrance starts once the section's top has risen this far up the screen. */
const SEEN = "top 78%";
/** How far a chip, a heading or a card rises as it comes in, in px. */
const RISE = 16;
/**
 * Longer than any one stroke of a 24px line icon. While an icon is being drawn its strokes are a
 * single dash of this length, slid along until all of each stroke shows.
 */
const DASH = 100;

const SVG = "http://www.w3.org/2000/svg";
const none: ReadonlySet<string> = new Set();

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

type CardProps = {
  skill: MapSkill;
  proofs: MapProof[];
  page: string;
  state: Standing;
  /** The chips under its name that are lit with it. */
  litProofs: ReadonlySet<string>;
  register: (node: HTMLLIElement | null) => void;
  onHover: () => void;
  onPoint: () => void;
  onLeave: (wait: number) => void;
  /** The card itself was pressed, and whether by a finger or a pen. */
  onTap: (finger: boolean) => void;
  onFollow: () => void;
  onLean: (to: Tilt | null) => void;
};

/** One skill: its icons, its name and links to what proves it. */
function SkillCard({ skill, proofs, page, state, litProofs, register, onHover, onPoint, onLeave, onTap, onFollow, onLean }: CardProps) {
  /** Whether the pointer last put down on it was a finger or a pen. */
  const touch = useRef(false);

  return (
    <li
      ref={register}
      className="skill"
      data-state={state}
      onPointerEnter={(event: PointerEvent<HTMLLIElement>) => {
        if (event.pointerType === "mouse") onHover();
      }}
      onPointerMove={(event: PointerEvent<HTMLLIElement>) => {
        if (event.pointerType === "mouse") onLean(tilt(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect()));
      }}
      onPointerLeave={(event: PointerEvent<HTMLLIElement>) => {
        onLean(null);
        if (event.pointerType === "mouse") onLeave(LINGER);
      }}
      onPointerDown={(event: PointerEvent<HTMLLIElement>) => {
        touch.current = event.pointerType !== "mouse";
      }}
      // A link under the name has the keyboard's focus: the skill is in focus with it.
      onFocus={onPoint}
      onBlur={(event: FocusEvent<HTMLLIElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onLeave(0);
      }}
      // A link under the name is followed. A press on the card itself may light it or let it go.
      onClick={(event: MouseEvent<HTMLLIElement>) => {
        if ((event.target as Element).closest("a")) onFollow();
        else onTap(touch.current);
      }}
    >
      <div className="skill-card">
        <span className="skill-icons">
          {iconsFor(skill.name).map((icon) => (
            <SkillIcon key={icon} icon={icon} />
          ))}
        </span>
        <p className="skill-name">{skill.name}</p>
        <ul className="skill-proofs">
          {skill.proofs.map((id) => {
            const proof = proofs.find((each) => each.id === id);
            return (
              proof && (
                <li key={id}>
                  <SiteLink href={proof.href} page={page} className="proof-link" data-lit={litProofs.has(id)}>
                    {proof.label}
                  </SiteLink>
                </li>
              )
            );
          })}
        </ul>
      </div>
    </li>
  );
}

/**
 * The proof map of the Skills section: a row of chips for the job and the projects, each with the
 * number of skills it proves, over the skills as cards in their groups.
 *
 * Pointing at a skill, or moving the keyboard into it, lights the chips that prove it and dims the
 * other skills. Pointing at a chip lights the skills it proves. On a wide screen a wire is drawn
 * for each tie, in an SVG laid over the map and measured from where the chips and cards stand.
 *
 * On a phone there are no wires. A tap on a chip or on a card lights what it is tied to and stays
 * on the page, and a link to open the lit chip's project appears under the row.
 *
 * Below 1100px, where the groups stand one under another, they fold: each heading is a button,
 * and only the first group starts open. Wires run to the cards of open groups, and a closed
 * group's heading counts the skills lit inside it. Which group is open is set here; that it
 * matters only below 1100px is set in globals.css, so the page arrives right before any script
 * has run, and with every group open where none can run.
 *
 * All motion is GSAP's, set up in one place and only while motion is welcome. The section comes
 * in once, when it is first scrolled to. Without motion nothing comes in, leans, rises or is
 * drawn: a focus only lights and dims, at once. All of it is plain HTML and SVG.
 */
export function ProofMap({ map, page, copy }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const overlay = useRef<SVGSVGElement>(null);
  const scan = useRef<HTMLElement>(null);
  const chips = useRef(new Map<string, HTMLElement>());
  const cards = useRef(new Map<string, HTMLElement>());
  /** The focus is let go a moment after the pointer leaves, unless it has found another by then. */
  const going = useRef<number | undefined>(undefined);
  /** Whether the pointer last put down on a chip was a finger or a pen. */
  const touched = useRef(false);
  /** The entrance plays once. */
  const played = useRef(false);
  /** The group whose heading was just pressed, and whether that opened it, until the page has caught up. */
  const pressed = useRef<{ group: number; opening: boolean } | null>(null);
  const motion = useRef<Motion | null>(null);

  const moves = useMedia(motionOK);
  const wide = useMedia(WIDE);
  const [active, setActive] = useState<Active | null>(null);
  /** The groups that stand open where they fold, below 1100px. */
  const [open, setOpen] = useState<readonly number[]>(FIRST_OPEN);

  const skills = useMemo(() => allSkills(map), [map]);
  const shown = useMemo(() => lit(map, active?.focus ?? null), [map, active]);
  const focused = active !== null;
  const byChip = active?.focus.kind === "proof";
  /** The chip a tap has lit: the one the link under the row opens. */
  const pinnedChip = active?.pinned && byChip ? map.proofs.find((proof) => proof.id === active.focus.id) : undefined;

  /** The wires of a focus, from where its chips and cards stand now. None where they are not drawn. */
  const measure = (focus: Focus): Shape[] => {
    const svg = overlay.current;
    const groups = grid.current;
    if (!svg || !groups || !wide || !moves) return [];
    const base = svg.getBoundingClientRect();
    const box = (element: Element): Box => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left - base.left, top: rect.top - base.top, width: rect.width, height: rect.height };
    };
    const lane = groups.getBoundingClientRect().top - base.top;
    return lit(map, focus).wires.flatMap((wire) => {
      const chip = chips.current.get(wire.proof);
      const card = cards.current.get(wire.skill);
      // A card in a closed group is nowhere on the page, so no wire runs to it. Its heading counts it.
      if (!chip || !card || card.getClientRects().length === 0) return [];
      return [{ key: `${focus.kind}:${focus.id}:${wire.skill}:${wire.proof}`, d: wirePath(box(chip), box(card), lane, focus.kind) }];
    });
  };

  /** A pointer is over it. What a tap pinned stays, so scrolling the lit cards under a pointer does not lose them. */
  const hover = (focus: Focus) => {
    window.clearTimeout(going.current);
    const shapes = measure(focus);
    setActive((now) => (now?.pinned ? now : { focus, shapes, pinned: false }));
  };

  /** The keyboard is on it. A focus a tap pinned is not replaced by the same one unpinned. */
  const point = (focus: Focus) => {
    window.clearTimeout(going.current);
    setActive((now) => (now?.pinned && sameFocus(now.focus, focus) ? now : { focus, shapes: measure(focus), pinned: false }));
  };

  /** The pointer or the keyboard has moved on. What a tap pinned stays. */
  const letGo = (focus: Focus, wait = 0) => {
    window.clearTimeout(going.current);
    const clear = () => setActive((now) => (now && !now.pinned && sameFocus(now.focus, focus) ? null : now));
    if (wait > 0) going.current = window.setTimeout(clear, wait);
    else clear();
  };

  /** A tap: it lights and stays lit, and a second tap on the same thing lets it go. */
  const tap = (focus: Focus) => {
    window.clearTimeout(going.current);
    setActive(active?.pinned && sameFocus(active.focus, focus) ? null : { focus, shapes: measure(focus), pinned: true });
  };

  /** A link is followed: nothing is still lit when the reader comes back. */
  const follow = () => {
    window.clearTimeout(going.current);
    setActive(null);
  };

  const toggle = (group: number) => {
    pressed.current = { group, opening: !open.includes(group) };
    setOpen(toggled(open, group));
  };

  // The wires follow the chips and cards when the layout changes under a focus. Where nothing
  // has moved, nothing is set, so a scroll under a focus costs no drawing.
  const remeasure = useEffectEvent(() => {
    if (!active) return;
    const shapes = measure(active.focus);
    const moved = shapes.length !== active.shapes.length || shapes.some((shape, index) => shape.d !== active.shapes[index].d);
    if (moved) setActive({ ...active, shapes });
  });
  // A tap anywhere off the map lets go of what a tap pinned.
  const tapAway = useEffectEvent((event: globalThis.PointerEvent) => {
    if (active?.pinned && !root.current?.contains(event.target as Node)) setActive(null);
  });

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    let frame = 0;
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(remeasure);
    };
    const resize = new ResizeObserver(soon);
    resize.observe(node);
    window.addEventListener("scroll", soon, { passive: true });
    window.addEventListener("resize", soon);
    document.addEventListener("pointerdown", tapAway);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(going.current);
      resize.disconnect();
      window.removeEventListener("scroll", soon);
      window.removeEventListener("resize", soon);
      document.removeEventListener("pointerdown", tapAway);
    };
  }, []);

  // Everything that moves.
  useEffect(() => {
    const node = root.current;
    const svg = overlay.current;
    const line = scan.current;
    if (!node || !svg || !line) return;
    const media = gsap.matchMedia();

    media.add(motionOK, () => {
      const select = gsap.utils.selector(node);
      const counts: [HTMLElement, number][] = [];
      let story: gsap.core.Timeline | null = null;

      // Cards lean toward the pointer, each in a little depth of its own, and rise when a chip lights them.
      const faces = select(".skill-card");
      gsap.set(faces, { transformPerspective: DEPTH });
      const moved = new Map<string, { x: gsap.QuickToFunc; y: gsap.QuickToFunc; up: gsap.QuickToFunc }>();
      for (const [id, card] of cards.current) {
        const face = card.querySelector(".skill-card");
        if (!face) continue;
        moved.set(id, {
          x: gsap.quickTo(face, "rotationX", { duration: LEAN, ease: "power3.out" }),
          y: gsap.quickTo(face, "rotationY", { duration: LEAN, ease: "power3.out" }),
          up: gsap.quickTo(face, "y", { duration: RAISE, ease: "power3.out" }),
        });
      }
      /** The cards that stand raised now, so only a card that changes is moved. */
      let raised: ReadonlySet<string> = none;

      // The entrance, once, unless the section is already being looked at.
      if (!played.current) {
        const box = node.getBoundingClientRect();
        if (box.top < window.innerHeight && box.bottom > 0) {
          played.current = true;
        } else {
          const rise = () => ({ opacity: 0, y: RISE, duration: ARRIVE, ease: "power4.out" });
          const risers: Element[] = [];
          const lines: Element[] = [];
          const marks: Element[] = [];
          const built = gsap.timeline({
            paused: true,
            // Nothing of the entrance is left on the page once it is over.
            onComplete: () => {
              gsap.set(risers, { clearProps: "opacity,transform" });
              gsap.set(lines, { clearProps: "strokeDasharray,strokeDashoffset" });
              gsap.set(marks, { clearProps: "opacity,filter" });
              gsap.set(line, { clearProps: "opacity,transform" });
            },
          });
          story = built;

          // The chips lead, each counting up to its number.
          map.proofs.forEach((proof, index) => {
            const chip = chips.current.get(proof.id);
            const number = chip?.querySelector<HTMLElement>(".proof-count");
            if (!chip || !number) return;
            risers.push(chip);
            built.from(chip, rise(), chipDelay(index));
            const tally = { value: 0 };
            counts.push([number, proof.count]);
            number.textContent = "0";
            built.to(
              tally,
              {
                value: proof.count,
                duration: COUNT,
                ease: "power1.out",
                onUpdate: () => {
                  number.textContent = String(Math.round(tally.value));
                },
              },
              chipDelay(index),
            );
          });

          // The headings rise from left to right.
          select(".skill-verb").forEach((heading, index) => {
            risers.push(heading);
            built.from(heading, rise(), headingDelay(index));
          });

          // The cards follow as a wave. A line icon draws itself; a filled mark comes into focus.
          for (const skill of skills) {
            const card = cards.current.get(skill.id);
            if (!card) continue;
            risers.push(card);
            built.from(card, rise(), cardDelay(skill.group, skill.row));
            const at = iconDelay(skill.group, skill.row);
            const drawn = [...card.querySelectorAll('.skill-icon[data-kind="line"]')];
            const filled = [...card.querySelectorAll('.skill-icon[data-kind="filled"]')];
            lines.push(...drawn);
            marks.push(...filled);
            if (drawn.length > 0) {
              built.fromTo(drawn, { strokeDasharray: DASH, strokeDashoffset: DASH }, { strokeDashoffset: 0, duration: ICON, ease: "power1.out" }, at);
            }
            if (filled.length > 0) {
              built.fromTo(filled, { opacity: 0, filter: "blur(6px)" }, { opacity: 1, filter: "blur(0px)", duration: ICON, ease: "power1.out" }, at);
            }
          }

          // Last, one faint line across the grid.
          const sweepAt = sweepDelay(skills.map((skill) => [skill.group, skill.row]));
          built
            .fromTo(line, { xPercent: 0 }, { xPercent: 100, duration: SWEEP, ease: "power1.inOut" }, sweepAt)
            .fromTo(line, { opacity: 0 }, { opacity: 1, duration: SWEEP * 0.12, ease: "none" }, sweepAt)
            .to(line, { opacity: 0, duration: SWEEP * 0.12, ease: "none" }, sweepAt + SWEEP * 0.88);

          ScrollTrigger.create({
            trigger: node,
            start: SEEN,
            once: true,
            onEnter: () => {
              played.current = true;
              built.play();
            },
          });
        }
      }

      motion.current = {
        lean: (skill, to) => {
          const card = moved.get(skill);
          card?.x(to?.rotateX ?? 0);
          card?.y(to?.rotateY ?? 0);
        },

        lift: (skills) => {
          for (const [id, card] of moved) {
            if (skills.has(id) !== raised.has(id)) card.up(skills.has(id) ? LIFT : 0);
          }
          raised = skills;
        },

        wire: (shapes) => {
          const wanted = new Map(shapes.map((shape) => [shape.key, shape]));
          for (const path of svg.querySelectorAll<SVGPathElement>("path:not([data-leaving])")) {
            const shape = wanted.get(path.dataset.key ?? "");
            if (shape) {
              // Still wanted: it only follows its chip and its card.
              path.setAttribute("d", shape.d);
              wanted.delete(shape.key);
            } else {
              path.dataset.leaving = "true";
              gsap.to(path, { opacity: 0, duration: FADE, ease: "none", onComplete: () => path.remove() });
            }
          }
          for (const shape of wanted.values()) {
            const path = document.createElementNS(SVG, "path");
            path.dataset.key = shape.key;
            path.setAttribute("d", shape.d);
            // Measured from 0 to 1 and all of it one dash, which starts a whole length away.
            path.setAttribute("pathLength", "1");
            path.setAttribute("stroke-dasharray", "1");
            path.setAttribute("stroke-dashoffset", "1");
            svg.append(path);
            // As an attribute: as a style GSAP rounds so small a length away.
            gsap.to(path, { attr: { "stroke-dashoffset": 0 }, duration: DRAW, ease: "power2.out" });
          }
        },

        reveal: (group) => {
          // The entrance still has these cards in hand.
          if (story?.isActive() || (story && story.progress() === 0)) return;
          const fresh = skills.filter((skill) => skill.group === group).flatMap((skill) => cards.current.get(skill.id) ?? []);
          gsap.from(fresh, { opacity: 0, y: RISE / 2, duration: 0.3, ease: "power2.out", stagger: 0.03, clearProps: "opacity,transform" });
        },
      };

      return () => {
        motion.current = null;
        // What was made after this was set up goes with it: the wires, and a group's coming in.
        gsap.killTweensOf([...svg.children, ...cards.current.values()]);
        svg.replaceChildren();
        gsap.set([...cards.current.values()], { clearProps: "opacity,transform" });
        for (const [number, count] of counts) number.textContent = String(count);
      };
    });

    return () => media.revert();
  }, [map, skills]);

  // The wires on the screen are those of the focus, and the cards a chip lights stand a little raised.
  useEffect(() => {
    motion.current?.wire(active?.shapes ?? []);
    motion.current?.lift(active?.focus.kind === "proof" ? lit(map, active.focus).skills : none);
  }, [active, map]);

  // A group has been opened or closed. Its cards come in, and since the section has changed
  // height, everything on the page that follows the scroll is measured again, motion or none.
  useEffect(() => {
    const press = pressed.current;
    pressed.current = null;
    if (!press) return;
    if (press.opening) motion.current?.reveal(press.group);
    const frame = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  return (
    <div ref={root} className="proofmap" data-focus={active?.focus.kind} data-pinned={pinnedChip ? "true" : undefined}>
      <ul className="proof-chips" aria-label={copy.label}>
        {map.proofs.map((proof) => {
          const focus: Focus = { kind: "proof", id: proof.id };
          return (
            <li
              key={proof.id}
              ref={(node: HTMLLIElement | null) => {
                if (node) chips.current.set(proof.id, node);
                else chips.current.delete(proof.id);
              }}
              onPointerEnter={(event: PointerEvent<HTMLLIElement>) => {
                if (event.pointerType === "mouse") hover(focus);
              }}
              onPointerLeave={(event: PointerEvent<HTMLLIElement>) => {
                if (event.pointerType === "mouse") letGo(focus, LINGER);
              }}
              onPointerDown={(event: PointerEvent<HTMLLIElement>) => {
                touched.current = event.pointerType !== "mouse";
              }}
              onFocus={() => point(focus)}
              onBlur={() => letGo(focus)}
            >
              <SiteLink
                href={proof.href}
                page={page}
                className="proof-chip"
                data-state={standing(shown.proofs, proof.id, focused)}
                onClick={(event) => {
                  // On a narrow screen, and under a finger on any, a chip only lights: the link under the
                  // row is what opens it. The keyboard follows the chip itself, as a click on a wide screen does.
                  // A click the keyboard makes counts no presses.
                  const finger = touched.current;
                  touched.current = false;
                  if (chipPress({ keyboard: event.detail === 0, finger, wide }) === "light") {
                    event.preventDefault();
                    tap(focus);
                  } else {
                    follow();
                  }
                }}
              >
                <span>{proof.label}</span>
                <span className="proof-dot" aria-hidden="true">
                  ·
                </span>
                {/* As wide as its last value from the start, so the chips after it never move as it counts up. */}
                <span className="proof-count" aria-hidden="true" style={{ minWidth: `${String(proof.count).length}ch` }}>
                  {proof.count}
                </span>
                <span className="sr-only">{fill(copy.counted, { count: proof.count })}</span>
              </SiteLink>
            </li>
          );
        })}
      </ul>

      {/* On a narrow screen, and where there is no pointer to hover with: what a tap does, then the way to what it lit. */}
      <p className="proof-open" aria-live="polite">
        {pinnedChip ? (
          <SiteLink href={pinnedChip.href} page={page} className="proof-open-link" onClick={follow}>
            {fill(copy.open, { name: pinnedChip.label })}
            <Arrow className="-rotate-90" />
          </SiteLink>
        ) : (
          copy.hint
        )}
      </p>

      <div ref={grid} className="skill-groups">
        {map.groups.map((group, index) => {
          const isOpen = open.includes(index);
          const litHere = litIn(group.skills, shown.skills);
          return (
            <section key={group.title} className="skill-group" data-open={isOpen} aria-labelledby={`skills-${index}`}>
              {/* A plain heading from 1100px up, a button that folds the group below that. Only one of the two is shown. */}
              <h3 id={`skills-${index}`} className="skill-verb font-wide">
                <span className="skill-verb-text">{group.title}</span>
                <button
                  type="button"
                  className="skill-toggle"
                  aria-expanded={isOpen}
                  aria-controls={`skills-${index}-list`}
                  onClick={() => toggle(index)}
                >
                  <span>{group.title}</span>
                  {/* How many of its skills are lit, which a folded group could not show otherwise. */}
                  {litHere > 0 && (
                    <span className="skill-lit" aria-hidden="true">
                      {litHere}
                    </span>
                  )}
                  <ChevronDown className="skill-chevron" size="1em" strokeWidth={2.25} aria-hidden="true" />
                </button>
              </h3>
              <ul id={`skills-${index}-list`} className="skill-list">
                {group.skills.map((skill) => {
                  const focus: Focus = { kind: "skill", id: skill.id };
                  const state = standing(shown.skills, skill.id, focused);
                  return (
                    <SkillCard
                      key={skill.id}
                      skill={skill}
                      proofs={map.proofs}
                      page={page}
                      state={state}
                      litProofs={state === "lit" ? shown.proofs : none}
                      register={(node) => {
                        if (node) cards.current.set(skill.id, node);
                        else cards.current.delete(skill.id);
                      }}
                      onHover={() => hover(focus)}
                      onPoint={() => point(focus)}
                      onLeave={(wait) => letGo(focus, wait)}
                      // Under a finger anywhere, and under any pointer on a narrow screen, as with the chips.
                      onTap={(finger) => {
                        if (cardPress({ finger, wide })) tap(focus);
                      }}
                      onFollow={follow}
                      onLean={(to) => motion.current?.lean(skill.id, wide ? to : null)}
                    />
                  );
                })}
              </ul>
            </section>
          );
        })}

        {/* The line that crosses the grid once, as the entrance ends. */}
        <div className="skills-scan" aria-hidden="true">
          <i ref={scan} />
        </div>
      </div>

      {/* The wires. ProofMap's motion puts a path here for each tie of the focus. */}
      <svg ref={overlay} className="proof-wires" aria-hidden="true" focusable="false" />
    </div>
  );
}
