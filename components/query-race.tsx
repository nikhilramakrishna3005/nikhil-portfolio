"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import type { Duration, ExperienceCopy } from "@/content/site";
import { gsap, motionOK } from "@/lib/motion";

type Props = { query: ExperienceCopy["main"]["query"] };

/** Seconds a dot takes to light. Each stands for a minute, and both rows count at this one pace. */
const MINUTE = 0.12;
/** Seconds a dot takes to come up, and a figure to come forward once its row has finished. */
const LIGHT = 0.3;
const FINISH = 0.35;
/** The comparison plays when its top edge has risen this far up the screen. */
const START = "top 78%";

const span = ({ minutes }: Duration) => (typeof minutes === "number" ? [minutes, minutes] : minutes);

/**
 * One query, before and after, as two rows of dots on one scale of minutes. A lit dot is a minute
 * the query takes, and a half lit one a minute it may take. The time is said in words beside each
 * row, so the dots add nothing a reader needs.
 *
 * Where motion is welcome, both rows count up together as the picture comes into view, at the same
 * pace, so the shorter one is done while the longer is still counting. Scrolling back above it sets
 * it up to play again. Otherwise the rows simply stand lit.
 */
export function QueryRace({ query }: Props) {
  const root = useRef<HTMLElement>(null);
  const rows = [
    { side: "before", ...query.before },
    { side: "after", ...query.after },
  ];
  const scale = Math.max(...rows.map((row) => span(row)[1]));

  useEffect(() => {
    const figure = root.current;
    if (!figure) return;
    const media = gsap.matchMedia();

    media.add(motionOK, () => {
      const timeline = gsap.timeline({
        scrollTrigger: { trigger: figure, start: START, toggleActions: "restart none none reset" },
      });
      for (const row of figure.querySelectorAll<HTMLElement>(".query-row")) {
        const lit = row.querySelectorAll("[data-lit]");
        timeline
          .from(lit, { opacity: 0.14, scale: 0.6, duration: LIGHT, ease: "power2.out", stagger: MINUTE }, 0)
          .from(row.querySelector(".query-value"), { opacity: 0.4, duration: FINISH, ease: "power1.out" }, lit.length * MINUTE);
      }
    });

    return () => media.revert();
  }, []);

  return (
    <figure ref={root} className="query">
      <figcaption className="work-label">{query.label}</figcaption>
      {rows.map((row) => {
        const [sure, most] = span(row);
        return (
          <div key={row.side} className="query-row" data-side={row.side}>
            <p className="query-time">
              <span className="work-label">{row.label}</span> <strong className="query-value font-wide">{row.value}</strong>
            </p>
            <div className="query-dots" aria-hidden="true" style={{ "--minutes": scale } as CSSProperties}>
              {Array.from({ length: scale }, (_, minute) => (
                <i key={minute} data-lit={minute < sure ? "full" : minute < most ? "part" : undefined} />
              ))}
            </div>
          </div>
        );
      })}
      <p className="query-scale">{query.scale}</p>
    </figure>
  );
}
