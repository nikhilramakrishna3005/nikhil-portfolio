"use client";

import { useSyncExternalStore } from "react";
import { motionOK } from "@/lib/motion";
import { defaultTheme, readTheme, setTheme, subscribeToTheme, type Theme } from "@/lib/theme";

/** Fades from one theme to the other where the browser can and motion is welcome. Otherwise it just switches. */
function switchTheme(theme: Theme) {
  if (document.startViewTransition && window.matchMedia(motionOK).matches) {
    document.startViewTransition(() => setTheme(theme));
  } else {
    setTheme(theme);
  }
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeToTheme, readTheme, () => defaultTheme);
  const next = theme === "dark" ? "light" : "dark";

  return (
    <button type="button" onClick={() => switchTheme(next)} className="quiet-link cursor-pointer">
      {/* A disc, half filled: one dot that shows both themes. */}
      <svg aria-hidden="true" viewBox="0 0 16 16" className="size-[0.8em]">
        <circle cx="8" cy="8" r="6.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8 1.25a6.75 6.75 0 0 1 0 13.5z" fill="currentColor" />
      </svg>
      Switch to {next}
    </button>
  );
}
