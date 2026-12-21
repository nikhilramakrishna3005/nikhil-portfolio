"use client";

import { useSyncExternalStore } from "react";
import { defaultTheme, readTheme, setTheme, subscribeToTheme } from "@/lib/theme";

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeToTheme, readTheme, () => defaultTheme);
  const next = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      className="min-h-11 cursor-pointer font-semibold underline decoration-action decoration-2 underline-offset-6"
    >
      Switch to {next}
    </button>
  );
}
