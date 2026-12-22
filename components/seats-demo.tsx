"use client";

import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import type { SeatsCopy } from "@/content/site";
import { motionOK } from "@/lib/motion";
import { SeatsPicture, type Marks, type Phase } from "@/lib/seats/picture";
import { defaults, simulate, type Mode, type Outcome, type Tally } from "@/lib/seats/simulate";
import { fill } from "@/lib/text";
import { subscribeToTheme } from "@/lib/theme";

type Props = { copy: SeatsCopy };

/** A run that is playing: which one, how far it has got and the seats taken so far. */
type Run = { turn: number; phase: Phase; tally: Tally };

const modes: Mode[] = ["first-come", "draw"];
const zones = ["crowd", "queue", "gate", "seats"] as const;
/** The stops of the bots control. People stay the larger part of the crowd at every one. */
const BOTS = { min: 10, max: 80, step: 10 };
/** The canvas is drawn at the screen's own pixel ratio, up to this. Past it the dots gain nothing. */
const MAX_RATIO = 2;
/** While a run plays, the seat counts are read out at most this often, in ms. */
const SAY_EVERY = 1000;
const nobody: Tally = { people: 0, bots: 0 };

function Glyph({ replay }: { replay: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-[0.8em]">
      {replay ? (
        <path d="M13.25 8a5.25 5.25 0 1 1-1.54-3.71M13.25 1.75v3.5h-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
      ) : (
        <path d="M4.5 2.5v11l9.5-5.5z" fill="currentColor" />
      )}
    </svg>
  );
}

/**
 * The picture and, beside it, the controls and the two results. The simulation in
 * lib/seats/simulate.ts works out who gets a seat, and SeatsPicture draws it. This holds what the
 * visitor chose and what has run.
 *
 * Both rules run on the same crowd, so their results can stand side by side. Changing the number of
 * bots changes the crowd, and clears them.
 */
export function SeatsDemo({ copy }: Props) {
  const [mode, setMode] = useState<Mode>("first-come");
  const [bots, setBots] = useState(defaults.bots);
  const [run, setRun] = useState<Run | null>(null);
  const [results, setResults] = useState<Partial<Record<Mode, Tally>>>({});
  const [said, setSaid] = useState("");
  /** Where the picture's labels stand. The picture says so once it has laid itself out. */
  const [marks, setMarks] = useState<Marks | null>(null);

  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const picture = useRef<SeatsPicture | null>(null);
  const starter = useRef<HTMLButtonElement>(null);
  const turns = useRef(0);
  const saidAt = useRef(0);
  const botsId = useId();

  const outcome = useMemo(() => simulate({ ...defaults, bots }, mode), [bots, mode]);
  const { contenders, seats } = defaults;
  const numbers = {
    contenders,
    seats,
    bots,
    people: contenders - bots,
    seconds: defaults.window / 1000,
    left: Math.max(contenders - seats, 0),
  };
  const result = results[mode];
  const done = result !== undefined;
  const turn = run?.turn ?? 0;

  /** Screen readers only read a live region when its text changes, so a repeat is made to differ. */
  const say = (text: string) => setSaid((before) => (before === text ? `${text}\u00a0` : text));
  const outcomeText = (tally: Tally) => fill(copy.status.done, { seats, ...tally });

  const onPhase = useEffectEvent((phase: Phase) => {
    saidAt.current = performance.now();
    // A run's first step was read out together with its start.
    if (phase === run?.phase) return;
    setRun((current) => current && { ...current, phase });
    say(copy.status[phase]);
  });
  const onTally = useEffectEvent((tally: Tally) => {
    setRun((current) => current && { ...current, tally });
    const now = performance.now();
    if (now - saidAt.current < SAY_EVERY) return;
    saidAt.current = now;
    say(fill(copy.spoken.tally, tally));
  });
  const onEnd = useEffectEvent((ended: Outcome) => {
    const compared = modes.every((each) => each === ended.mode || results[each]);
    setResults((before) => ({ ...before, [ended.mode]: ended.taken }));
    setRun(null);
    say(compared ? `${outcomeText(ended.taken)} ${copy.summary}` : outcomeText(ended.taken));
  });

  // The picture lives as long as the canvas does. It draws when asked, and while a run plays on screen.
  useEffect(() => {
    const host = stage.current;
    const element = canvas.current;
    if (!host || !element) return;

    let drawing: SeatsPicture;
    try {
      drawing = new SeatsPicture(element, {
        onPhase: (phase) => onPhase(phase),
        onTally: (tally) => onTally(tally),
        onEnd: (ended) => onEnd(ended),
        onMarks: setMarks,
      });
    } catch {
      // No canvas: Start still works and gives the result in the counters.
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
    let onScreen = true;
    const sync = () => drawing.setSeen(onScreen && !document.hidden);
    const sized = new ResizeObserver(size);
    const seen = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      sync();
    });
    const stopTheme = subscribeToTheme(colour);

    colour();
    size();
    sized.observe(host);
    seen.observe(host);
    document.addEventListener("visibilitychange", sync);

    return () => {
      sized.disconnect();
      seen.disconnect();
      stopTheme();
      document.removeEventListener("visibilitychange", sync);
      drawing.dispose();
      picture.current = null;
    };
  }, []);

  // What the picture shows follows from what was chosen and what has run.
  useEffect(() => {
    if (turn) picture.current?.play(outcome);
    else picture.current?.show(outcome, done ? "end" : "start");
  }, [outcome, turn, done]);

  /** Stops a run that is playing, so nothing more comes back from it. */
  const stop = () => {
    picture.current?.halt();
    setRun(null);
  };

  const choose = (next: Mode) => {
    if (next === mode) return;
    stop();
    setMode(next);
  };

  const changeBots = (value: number) => {
    stop();
    setResults({});
    setBots(value);
  };

  /** Runs a rule on the crowd as it stands. Where motion is not welcome, and where there is no canvas, the result is given at once. */
  const begin = (rule: Mode) => {
    stop();
    setMode(rule);
    if (!picture.current || !window.matchMedia(motionOK).matches) {
      const taken = rule === mode ? outcome.taken : simulate({ ...defaults, bots }, rule).taken;
      const compared = modes.every((each) => each === rule || results[each]);
      setResults((before) => ({ ...before, [rule]: taken }));
      say(compared ? `${outcomeText(taken)} ${copy.summary}` : outcomeText(taken));
      return;
    }
    turns.current += 1;
    const phase: Phase = rule === "draw" ? "window" : "open";
    setRun({ turn: turns.current, phase, tally: nobody });
    say(`${fill(copy.spoken.started, { rule: copy.modes[rule].name })} ${copy.status[phase]}`);
  };

  /** From the results: runs the rule that has not run yet. Its button goes, so focus moves to the one that replays it. */
  const runOther = (rule: Mode) => {
    if (run) return;
    begin(rule);
    starter.current?.focus({ preventScroll: true });
    // On a phone the picture is above the results, and a run only plays in view. So bring it there.
    const host = stage.current;
    if (!host || !picture.current || !window.matchMedia(motionOK).matches) return;
    const box = host.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight) host.parentElement?.scrollIntoView({ block: "nearest" });
  };

  const resettable = run !== null || modes.some((each) => results[each]);
  const reset = () => {
    if (!resettable) return;
    stop();
    setResults({});
    say(copy.spoken.reset);
  };

  const status = run ? copy.status[run.phase] : result ? copy.status.sold : fill(copy.status.ready, numbers);
  // Once the seats are gone the crowd is those left without one, and its label says so.
  const soldOut = run ? run.phase === "sold" : done;
  const zoneName = (zone: (typeof zones)[number]) =>
    zone === "crowd" && soldOut && numbers.left > 0 ? fill(copy.zones.left, numbers) : copy.zones[zone];
  const compared = modes.every((each) => results[each]);
  const share = (bots - BOTS.min) / (BOTS.max - BOTS.min);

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
        <div className="seats-controls">
          <fieldset className="seats-modes">
            <legend className="seats-label">{copy.rule}</legend>
            <div className="seats-choices">
              {modes.map((each) => (
                <label key={each} className="seats-mode">
                  <input type="radio" name="seats-rule" value={each} checked={each === mode} onChange={() => choose(each)} />
                  <span>{copy.modes[each].name}</span>
                </label>
              ))}
            </div>
            <p className="seats-rule">{fill(copy.modes[mode].rule, numbers)}</p>
          </fieldset>

          <div className="seats-bots">
            <label htmlFor={botsId} className="seats-label">
              {copy.bots.label}
            </label>
            <input
              id={botsId}
              type="range"
              className="seats-range"
              min={BOTS.min}
              max={BOTS.max}
              step={BOTS.step}
              value={bots}
              aria-valuetext={fill(copy.bots.spoken, numbers)}
              style={{ "--at": share } as CSSProperties}
              onChange={(event) => changeBots(Number(event.target.value))}
            />
            <output htmlFor={botsId}>{fill(copy.bots.value, numbers)}</output>
          </div>

          <div className="seats-actions">
            <button ref={starter} type="button" className="action" onClick={() => begin(mode)}>
              <span>{run || done ? copy.replay : copy.start}</span>
              <span className="action-end">
                <Glyph replay={run !== null || done} />
              </span>
            </button>
            <button type="button" className="quiet-link" aria-disabled={!resettable} onClick={reset}>
              {copy.reset}
            </button>
          </div>
        </div>

        <div className="seats-results">
          {/* Nothing has run: no scoreboard yet, only the line below. */}
          {resettable && (
            <div className="seats-board">
              {modes.map((each) => {
                const tally = each === mode && run ? run.tally : results[each];
                return (
                  <section key={each} className="seats-result" data-on={each === mode} aria-label={copy.modes[each].name}>
                    <h3>{copy.modes[each].name}</h3>
                    {tally ? (
                      <>
                        <dl>
                          {(["people", "bots"] as const).map((kind) => (
                            <div key={kind} data-kind={kind}>
                              <dt>{copy.kinds[kind]}</dt>
                              <dd>{tally[kind]}</dd>
                            </div>
                          ))}
                        </dl>
                        {/* The same count as dots: people first, then bots, then seats still empty. */}
                        <div className="seats-strip" aria-hidden="true">
                          {Array.from({ length: seats }, (_, index) => (
                            <i
                              key={index}
                              data-kind={index < tally.people ? "people" : index < tally.people + tally.bots ? "bots" : undefined}
                            />
                          ))}
                        </div>
                      </>
                    ) : (
                      <button type="button" className="quiet-link seats-other" aria-disabled={run !== null} onClick={() => runOther(each)}>
                        <Glyph replay={false} />
                        {copy.modes[each].run}
                      </button>
                    )}
                  </section>
                );
              })}
            </div>
          )}
          {/* The result in words, for the rule on show. Then what the two results show together. */}
          {result && !run && <p className="seats-outcome">{outcomeText(result)}</p>}
          {(compared || !resettable) && (
            <p className="seats-summary" data-ready={compared}>
              {compared ? copy.summary : copy.compare}
            </p>
          )}

          <p role="status" className="sr-only">
            {said}
          </p>
        </div>
      </div>
    </>
  );
}
