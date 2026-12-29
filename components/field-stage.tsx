"use client";

import { useEffect, useRef } from "react";
import { SignalLayer } from "@/components/signal-layer";
import { gsap, motionOK } from "@/lib/motion";
import { afterOpening } from "@/lib/opening";
import type { ParticleRules } from "@/lib/particles/shape";
import { expectField } from "@/lib/particles/support";

type Props = {
  /** Address of the point file of the desk scene, which the hero's portrait turns into. */
  points: string;
  /** How the scene is drawn. */
  rules: ParticleRules;
  /** Read out in place of the scene. */
  label: string;
  /** What his monitor's screen says while each panel beside the scene is on. */
  screens: string[];
};

/**
 * The live particles, laid over the hero and the section after it. As the page scrolls the squares
 * of the hero's portrait become round dots and flow into him at his desk. At the top of the page the
 * hero draws its own squares and this draws nothing. Where motion is not welcome or WebGL is missing
 * it never draws: the hero keeps its squares, and the next section shows its still image.
 *
 * The field itself is lib/particles/start.ts. It is asked for once the hero's opening is over, so
 * its code, three.js and the scene's points are all fetched after the portrait has come together.
 */
export function FieldStage({ points, rules, label, screens }: Props) {
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const media = gsap.matchMedia();

    media.add(motionOK, () => {
      const abort = new AbortController();
      let stop: (() => void) | undefined;
      const fallBack = () => {
        stop?.();
        stop = undefined;
        expectField(false);
      };

      const place = stage.current;
      let cancel = () => {};
      if (place) {
        expectField(true);
        // Nothing of the field is fetched or run while the hero's portrait comes together. Once it
        // has, the field is made ready behind the hero, in idle time.
        cancel = afterOpening(() => {
          import("@/lib/particles/start")
            .then(({ startField }) => startField(place, { points, rules, label }, abort.signal, fallBack))
            .then(
              (started) => {
                if (abort.signal.aborted) started();
                else stop = started;
              },
              () => {
                if (!abort.signal.aborted) expectField(false);
              },
            );
        });
      }

      return () => {
        cancel();
        abort.abort();
        fallBack();
      };
    });

    return () => media.revert();
  }, [points, rules, label]);

  return (
    <div className="field-rail">
      <div ref={stage} className="field-stage">
        <SignalLayer screens={screens} />
      </div>
    </div>
  );
}
