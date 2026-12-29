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

/** What each theme's tokens have been read as. A theme's tokens are set once, in app/globals.css, so each is read once. */
const colours: Record<Theme, Map<string, [number, number, number]>> = { dark: new Map(), light: new Map() };

/**
 * Colour tokens from app/globals.css as red, green and blue from 0 to 1, for either theme, in the
 * order they are asked for. Tokens sit on [data-theme], so a hidden element carrying that theme
 * resolves them. Those not read before are all read together: the page works its styles out once
 * for the lot, not once for each.
 */
export function readColors(theme: Theme, tokens: string[]): [number, number, number][] {
  const known = colours[theme];
  const missing = tokens.filter((token) => !known.has(token));
  if (missing.length > 0) {
    const holder = document.createElement("i");
    holder.dataset.theme = theme;
    holder.style.cssText = "position:absolute;visibility:hidden";
    const probes = missing.map((token) => {
      const probe = document.createElement("i");
      probe.style.color = `var(${token})`;
      holder.append(probe);
      return probe;
    });
    document.body.append(holder);
    missing.forEach((token, index) => {
      const channels = getComputedStyle(probes[index]).color.match(/[\d.]+/g) ?? [];
      const [r = 0, g = 0, b = 0] = channels.map(Number);
      known.set(token, [r / 255, g / 255, b / 255]);
    });
    holder.remove();
  }
  return tokens.map((token) => [...(known.get(token) ?? [0, 0, 0])] as [number, number, number]);
}

/** One colour token, as readColors gives it. */
export function readColor(theme: Theme, token: string): [number, number, number] {
  return readColors(theme, [token])[0];
}
