export type Theme = "dark" | "light";

export const defaultTheme: Theme = "dark";
export const themeStorageKey = "theme";

/** Runs in <head> before first paint, so a saved light theme never flashes dark. */
export const themeScript = `(function(){try{if(localStorage.getItem("${themeStorageKey}")==="light")document.documentElement.setAttribute("data-theme","light")}catch(e){}})()`;

export function readTheme(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(themeStorageKey, theme);
  } catch {
    // Storage can be blocked. The theme still applies to this visit.
  }
}

export function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
