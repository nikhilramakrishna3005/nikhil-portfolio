"use client";

import { useSyncExternalStore } from "react";
import type { CallsDemo, CartDemo, DemoCopy, DuelDemo } from "@/content/site";
import { usePicture } from "@/lib/canvas/use-picture";
import { cart, duel, guard, pauseAll } from "@/lib/more/boards";

/**
 * The small demo under a project in "More work": its picture, the few words set in it, and one
 * button that changes it. The picture is a canvas, drawn by lib/more/boards.ts. The words are the
 * page's own text, laid over the picture where the design has them.
 * Sizes and positions are set in app/globals.css under "More work".
 */
export function WorkDemo({ demo }: { demo: DemoCopy }) {
  if (demo.kind === "calls") return <Calls copy={demo} />;
  if (demo.kind === "duel") return <DuelRings copy={demo} />;
  return <Basket copy={demo} />;
}

function Calls({ copy }: { copy: CallsDemo }) {
  const ui = useSyncExternalStore(guard.subscribe, guard.snapshot, guard.snapshot);
  const canvas = usePicture(guard);
  const sides = [-1, 1] as const;

  return (
    <div className="demo" data-kind={copy.kind}>
      <div className="demo-picture">
        <canvas ref={canvas} role="img" aria-label={copy.alt} />
        <p className="demo-attempts font-mono" data-done={ui.done}>
          {ui.done ? copy.none : copy.left}
        </p>
        {sides.map((side, index) => {
          const state = !ui.done ? undefined : side === ui.winner ? "allowed" : "blocked";
          return (
            <p key={side} className="demo-call" data-side={index} data-state={state}>
              {state ? copy[state] : copy.calls[index]}
            </p>
          );
        })}
      </div>
      <button type="button" className="demo-action" onClick={() => guard.again()}>
        {copy.action}
      </button>
    </div>
  );
}

function DuelRings({ copy }: { copy: DuelDemo }) {
  const ui = useSyncExternalStore(duel.subscribe, duel.snapshot, duel.snapshot);
  const canvas = usePicture(duel);

  return (
    <div className="demo" data-kind={copy.kind}>
      <div className="demo-picture">
        <canvas ref={canvas} role="img" aria-label={copy.alt} />
        <p className="demo-duel">
          <span className="font-mono">{copy.label}</span>
          <span className="demo-clock">{ui.clock}</span>
          <span>{copy.activity}</span>
        </p>
        <ul className="demo-rivals">
          <li>{copy.you}</li>
          <li>{copy.rival}</li>
        </ul>
      </div>
      <button type="button" className="demo-action" onClick={() => duel.swap()}>
        {copy.action}
      </button>
    </div>
  );
}

function Basket({ copy }: { copy: CartDemo }) {
  const ui = useSyncExternalStore(cart.subscribe, cart.snapshot, cart.snapshot);
  const canvas = usePicture(cart);

  return (
    <div className="demo" data-kind={copy.kind}>
      <div className="demo-picture">
        <canvas ref={canvas} role="img" aria-label={copy.alt} />
        <p className="demo-budget font-mono">{copy.budget}</p>
        <p className="demo-basket">{ui.within ? copy.within : copy.building}</p>
      </div>
      <button type="button" className="demo-action" onClick={() => cart.change()}>
        {copy.action}
      </button>
    </div>
  );
}

/** The one button that stops and starts all three demos. */
export function DemoPause({ pause, play }: { pause: string; play: string }) {
  const paused = useSyncExternalStore(guard.subscribe, guard.snapshot, guard.snapshot).paused;
  return (
    <button type="button" className="demo-pause" data-paused={paused} onClick={() => pauseAll(!paused)}>
      {paused ? play : pause}
    </button>
  );
}
