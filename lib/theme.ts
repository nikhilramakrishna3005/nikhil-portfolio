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

/** The other theme. */
export function otherTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}

/**
 * Changes the theme as a short cross-fade of the whole page, where the browser can and motion is
 * welcome. Otherwise it just switches. Every control that changes the theme goes through here, so
 * they all change it the same way. Nothing on the page is built again: only the colours change.
 */
export function switchTheme(theme: Theme) {
  if (document.startViewTransition && window.matchMedia("(prefers-reduced-motion: no-preference)").matches) {
    document.startViewTransition(() => setTheme(theme));
  } else {
    setTheme(theme);
  }
}

export function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/**
 * A colour token from app/globals.css as red, green and blue from 0 to 1, for either theme.
 * Tokens sit on [data-theme], so a hidden element carrying that theme resolves them.
 */
export function readColor(theme: Theme, token: string): [number, number, number] {
  const probe = document.createElement("i");
  probe.dataset.theme = theme;
  probe.style.cssText = `position:absolute;visibility:hidden;color:var(${token})`;
  document.body.append(probe);
  const channels = getComputedStyle(probe).color.match(/[\d.]+/g) ?? [];
  probe.remove();
  const [r = 0, g = 0, b = 0] = channels.map(Number);
  return [r / 255, g / 255, b / 255];
}
