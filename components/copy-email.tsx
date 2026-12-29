"use client";

import { useEffect, useState } from "react";
import { copyText } from "@/lib/clipboard";

type Props = {
  /** The address to copy. */
  email: string;
  /** The button's name, its name once it has worked, and what is said where it cannot. */
  copy: string;
  copied: string;
  failed: string;
};

/** The button says it has worked for this long, in ms, and then offers to copy again. */
const SHOWN_FOR = 1800;

function Glyph({ done }: { done: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      {/* A tick, or one sheet over another. */}
      {done ? <path d="m2.5 8.5 3.75 3.75 7.25-8.5" /> : <path d="M10.75 5.25v-3h-8.5v8.5h3M5.25 5.25h8.5v8.5h-8.5z" />}
    </svg>
  );
}

/**
 * Copies the address. If the clipboard cannot be written to, the address is shown in a box of the
 * browser's own to copy from by hand. The button keeps its width when its name changes, so nothing
 * beside it moves, and the outcome is read out as well as shown.
 */
export function CopyEmail({ email, copy, copied, failed }: Props) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), SHOWN_FOR);
    return () => window.clearTimeout(timer);
  }, [state]);

  const run = async () => {
    if (await copyText(email)) return setState("done");
    window.prompt(copy, email);
    setState("failed");
  };

  const done = state === "done";

  return (
    <>
      <button type="button" className="copy-email" onClick={run}>
        {/* Both names share one cell, so the button is as wide as the longer. */}
        <span className="copy-email-names">
          <span data-on={!done}>{copy}</span>
          <span data-on={done} aria-hidden="true">
            {copied}
          </span>
        </span>
        <Glyph done={done} />
      </button>
      <p role="status" className="sr-only">
        {done ? copied : state === "failed" ? failed : ""}
      </p>
    </>
  );
}
