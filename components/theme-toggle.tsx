"use client";

import { useSyncExternalStore } from "react";
import { defaultTheme, otherTheme, readTheme, subscribeToTheme, switchTheme } from "@/lib/theme";

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeToTheme, readTheme, () => defaultTheme);
  const next = otherTheme(theme);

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
