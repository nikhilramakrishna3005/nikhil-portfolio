"use client";

import { useEffect, useEffectEvent, useId, useRef, useState, useSyncExternalStore } from "react";
import type { SeatsCopy } from "@/content/site";
import { motionOK } from "@/lib/motion";
import { first, seedOf, type Step } from "@/lib/seats/autoplay";
import { SeatsLoop } from "@/lib/seats/loop";
import { SeatsPicture, type Marks, type Phase } from "@/lib/seats/picture";
import { defaults, simulate, type Mode, type Outcome, type Tally } from "@/lib/seats/simulate";
import { fill } from "@/lib/text";
import { subscribeToTheme } from "@/lib/theme";

type Props = { copy: SeatsCopy };

/** The rule on show, and its outcome on the crowd on show. */
type Show = { rule: Mode; outcome: Outcome };
/** Where the run that is playing has got to. */
type Live = { phase: Phase; tally: Tally };
type Results = Partial<Record<Mode, Tally>>;

const modes: Mode[] = ["first-come", "draw"];
const zones = ["crowd", "queue", "gate", "seats"] as const;
/** The canvas is drawn at the screen's own pixel ratio, up to this. Past it the dots gain nothing. */
const MAX_RATIO = 2;
const nobody: Tally = { people: 0, bots: 0 };

/** Whether this browser can draw on a canvas. Asked once. */
let drawable: boolean | undefined;
const canDraw = () => (drawable ??= document.createElement("canvas").getContext("2d") !== null);

/** Where motion is not welcome, or nothing can be drawn, the demo stands still. */
const subscribeToMotion = (change: () => void) => {
  const query = window.matchMedia(motionOK);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
};
const standsStill = () => !window.matchMedia(motionOK).matches || !canDraw();

/** What the demo shows standing still: both results on the first crowd, the draw's in the picture. */
let comparison: { show: Show; results: Results } | undefined;
const compared = () => {
  if (comparison) return comparison;
  const setup = { ...defaults, seed: seedOf(first) };
  const byFirstCome = simulate(setup, "first-come");
  const byDraw = simulate(setup, "draw");
  return (comparison = { show: { rule: "draw", outcome: byDraw }, results: { "first-come": byFirstCome.taken, draw: byDraw.taken } });
};

/**
 * The picture and, beside it, the two rules and their results. It is an animation to watch, with
 * nothing to press. lib/seats/loop.ts plays it for ever from the first time it is on screen: first
 * come, its result held, the draw on the same crowd, both results held, then a new crowd. The
 * simulation in lib/seats/simulate.ts works out who gets a seat, and SeatsPicture draws it.
 *
 * Frames never reach React: the loop tells this component where a run has got to a few times a
 * second, and when it ends. Every line that changes keeps its room, so nothing moves around it.
 * Where motion is not welcome both results stand from the start.
 */
export function SeatsDemo({ copy }: Props) {
  const still = useSyncExternalStore(subscribeToMotion, standsStill, () => false);
  const [show, setShow] = useState<Show>(() => ({ rule: first.rule, outcome: simulate(defaults, first.rule) }));
  const [live, setLive] = useState<Live | null>(null);
  const [results, setResults] = useState<Results>({});
  const [said, setSaid] = useState("");
  /** Where the picture's labels stand. The picture says so once it has laid itself out. */
  const [marks, setMarks] = useState<Marks | null>(null);

  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const picture = useRef<SeatsPicture | null>(null);
  const loop = useRef<SeatsLoop | null>(null);
  /** On screen in a seen tab. */
  const seen = useRef(false);
  const ruleId = useId();

  const view = still ? compared() : { show, results };
  const { rule, outcome } = view.show;
  const running = still ? null : live;
  const result = view.results[rule];
  const { contenders, seats, bots } = defaults;
  const numbers = {
    contenders,
    seats,
    bots,
    people: contenders - bots,
    seconds: defaults.window / 1000,
    left: Math.max(contenders - seats, 0),
  };

  /** Screen readers only read a live region when its text changes, so a repeat is made to differ. */
  const say = (text: string) => setSaid((before) => (before === text ? `${text}\u00a0` : text));
  const outcomeText = (tally: Tally) => fill(copy.status.done, { seats, ...tally });

  const onRun = useEffectEvent((step: Step, next: Outcome) => {
    setShow({ rule: step.rule, outcome: next });
    setLive({ phase: step.rule === "draw" ? "window" : "open", tally: nobody });
    // A new crowd: the last one's results go.
    if (step.rule === first.rule) setResults({});
  });
  const onProgress = useEffectEvent((phase: Phase, tally: Tally) => setLive({ phase, tally }));
  // A run's result is all a screen reader hears of it, with what the two show once both have run.
  const onEnd = useEffectEvent((ended: Outcome) => {
    const both = modes.every((each) => each === ended.mode || results[each]);
    setResults((before) => ({ ...before, [ended.mode]: ended.taken }));
    setLive(null);
    say(both ? `${outcomeText(ended.taken)} ${copy.summary}` : outcomeText(ended.taken));
  });

  // The picture lives as long as the canvas does, and hears whether it is on screen in a seen tab.
  useEffect(() => {
    const host = stage.current;
    const element = canvas.current;
    if (!host || !element) return;

    let drawing: SeatsPicture;
    try {
      drawing = new SeatsPicture(element, defaults, setMarks);
    } catch {
      // No canvas: the results still stand beside where the picture would be.
      return;
    }
    picture.current = drawing;

    const colour = () => {
      const style = getComputedStyle(host);
      drawing.setColours({ people: style.getPropertyValue("--ink").trim(), bots: style.getPropertyValue("--action").trim() });
    };
    const size = () => {
      const box = host.getBoundingClientRect();
      drawing.resize(box.width, box.height, Math.min(window.devicePixelRatio || 1, MAX_RATIO));
    };
    let onScreen = false;
    const sync = () => {
      seen.current = onScreen && !document.hidden;
      loop.current?.setSeen(seen.current);
    };
    const sized = new ResizeObserver(size);
    const where = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      sync();
    });
    const stopTheme = subscribeToTheme(colour);

    colour();
    size();
    sized.observe(host);
    where.observe(host);
    document.addEventListener("visibilitychange", sync);

    return () => {
      sized.disconnect();
      where.disconnect();
      stopTheme();
      document.removeEventListener("visibilitychange", sync);
      picture.current = null;
    };
  }, []);

  // In motion, the loop plays. Standing still, the picture shows the draw's result.
  useEffect(() => {
    const drawing = picture.current;
    if (!drawing) return;
    if (still) {
      drawing.draw({ outcome: compared().show.outcome, at: Infinity });
      return;
    }
    const playing = new SeatsLoop(drawing, defaults, {
      onRun: (step, next) => onRun(step, next),
      onProgress: (phase, tally) => onProgress(phase, tally),
      onEnd: (ended) => onEnd(ended),
    });
    loop.current = playing;
    playing.setSeen(seen.current);
    return () => {
      playing.dispose();
      loop.current = null;
    };
  }, [still]);

  const status = running ? copy.status[running.phase] : result ? copy.status.sold : fill(copy.status.ready, numbers);
  // Once the seats are gone the crowd is those left without one, and its label says so.
  const soldOut = running ? running.phase === "sold" : result !== undefined;
  const zoneName = (zone: (typeof zones)[number]) =>
    zone === "crowd" && soldOut && numbers.left > 0 ? fill(copy.zones.left, numbers) : copy.zones[zone];
  const both = modes.every((each) => view.results[each]);

  return (
    <>
      <div className="seats-main">
        <div className="seats-top">
          <p className="seats-live">
            <strong>{copy.label}</strong> <span>{copy.note}</span>
          </p>
          {/* Which dots are which. The picture's own description says the same to those who cannot see it. */}
          <ul className="seats-key" aria-hidden="true">
            {(["people", "bots"] as const).map((kind) => (
              <li key={kind} data-kind={kind}>
                {copy.kinds[kind]}
              </li>
            ))}
          </ul>
        </div>
        {/* Both states share one cell and the width of the longer, so the name after them never moves. */}
        <p className="seats-now">
          <span className="seats-state">
            <span data-shown={running !== null}>{copy.now.running}:</span>
            <span data-shown={running === null}>{copy.now.showing}:</span>
          </span>{" "}
          <strong>{copy.modes[rule].name}</strong>
        </p>
        <div ref={stage} className="seats-stage" role="img" aria-label={copy.picture} data-flow={marks?.flow}>
          <canvas ref={canvas} aria-hidden="true" />
          {marks &&
            zones.map((zone) => (
              <span
                key={zone}
                className="seats-zone"
                data-zone={zone}
                aria-hidden="true"
                style={{ left: marks[zone].x, top: marks[zone].y }}
              >
                {zoneName(zone)}
              </span>
            ))}
        </div>
        <p className="seats-status">{status}</p>
      </div>

      <div className="seats-side">
        {/* The two rules, the one on show marked. A mark, not a choice: the demo plays by itself. */}
        <div className="seats-modes">
          <p id={ruleId} className="seats-label">
            {copy.rule}
          </p>
          <ul className="seats-choices" aria-labelledby={ruleId}>
            {modes.map((each) => (
              <li key={each} className="seats-mode" aria-current={each === rule ? "true" : undefined}>
                {copy.modes[each].name}
              </li>
            ))}
          </ul>
          <p className="seats-rule">{fill(copy.modes[rule].rule, numbers)}</p>
        </div>

        <div className="seats-results">
          <div className="seats-board">
            {modes.map((each) => {
              const tally = each === rule && running ? running.tally : view.results[each];
              return (
                <section key={each} className="seats-result" data-on={each === rule} aria-label={copy.modes[each].name}>
                  <h3>{copy.modes[each].name}</h3>
                  {/* Until a rule has run on this crowd, "Up next" stands where its counts will be, in the same room. */}
                  <div className="seats-counts" data-waiting={!tally}>
                    <dl>
                      {(["people", "bots"] as const).map((kind) => (
                        <div key={kind} data-kind={kind}>
                          <dt>{copy.kinds[kind]}</dt>
                          <dd>{tally?.[kind] ?? 0}</dd>
                        </div>
                      ))}
                    </dl>
                    {/* The same count as dots: people first, then bots, then seats still empty. */}
                    <div className="seats-strip" aria-hidden="true">
                      {Array.from({ length: seats }, (_, index) => (
                        <i
                          key={index}
                          data-kind={
                            !tally ? undefined : index < tally.people ? "people" : index < tally.people + tally.bots ? "bots" : undefined
                          }
                        />
                      ))}
                    </div>
                    {!tally && <p className="seats-next">{copy.next}</p>}
                  </div>
                </section>
              );
            })}
          </div>
          {/* The result in words, for the rule on show, then what the two show together. Each keeps its room while hidden. */}
          <p className="seats-outcome" data-shown={!running && result !== undefined}>
            {outcomeText(result ?? outcome.taken)}
          </p>
          <p className="seats-summary" data-shown={!running && both}>
            {copy.summary}
          </p>

          <p role="status" className="sr-only">
            {said}
          </p>
        </div>
      </div>
    </>
  );
}
