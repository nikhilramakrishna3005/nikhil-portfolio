"use client";

import { useSyncExternalStore } from "react";
import { motionOK } from "@/lib/motion";
import { supportsWebGL } from "@/lib/particles/support";

const noop = () => () => {};

function subscribeToMotion(onChange: () => void) {
  const query = window.matchMedia(motionOK);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Temporary. Delete with the foundation check page. */
export function FoundationStatus() {
  const webgl = useSyncExternalStore(
    noop,
    () => (supportsWebGL() ? "available" : "not available"),
    () => "checking",
  );
  const motion = useSyncExternalStore(
    subscribeToMotion,
    () => (window.matchMedia(motionOK).matches ? "full" : "reduced"),
    () => "checking",
  );

  return (
    <p>
      In this browser, WebGL is {webgl} and motion is {motion}.
    </p>
  );
}
