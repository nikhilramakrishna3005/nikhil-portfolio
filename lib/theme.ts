export type Theme = "dark" | "light";

export const defaultTheme: Theme = "dark";
export const themeStorageKey = "theme";

/**
 * The page's ground on each theme, as app/globals.css has it in --matte, the flat of its fluting:
 * the colour the browser gives its own bars around the page, which is told before any stylesheet
 * has been read.
 */
export const grounds: Record<Theme, string> = { dark: "#080808", light: "#f2ebdc" };

/** One flute of the page's ground, in CSS pixels, as app/globals.css has it in --flute-w. */
export const FLUTE = 18;

/**
 * Runs in <head> before first paint, and again whenever the screen's pixel ratio changes, as it
 * does when the page is zoomed or moved to another screen. It makes one flute a whole number of
 * the screen's own pixels across, the nearest to ${FLUTE} CSS pixels, by setting --flute-w on the
 * page. So every flute is drawn from the same pixels as the one beside it, and no slow pattern
 * shows across them where a CSS pixel is not a whole number of the screen's: at 125% or 175%,
 * and on phones at 2.625 or 2.75. At 1, 2 and 3 it changes nothing. Without it a flute is ${FLUTE}
 * pixels, which the stylesheet sets.
 */
export const fluteScript = `(function(){try{var d=document.documentElement,f=function(){var r=window.devicePixelRatio||1;d.style.setProperty("--flute-w",Math.round(${FLUTE}*r)/r+"px")},w=function(){matchMedia("(resolution:"+(window.devicePixelRatio||1)+"dppx)").addEventListener("change",function(){f();w()},{once:true})};f();w()}catch(e){}})()`;

/** Marks the one element that tells the browser the ground of a theme the page was not sent in. */
const CHROME = "data-ground";

/**
 * Runs in <head> before first paint, so a saved light theme never flashes dark. The page is sent
 * with the dark theme's ground as its theme-color. For the light theme an element of this
 * script's own goes before it, which the browser reads first.
 */
export const themeScript = `(function(){try{if(localStorage.getItem("${themeStorageKey}")==="light"){document.documentElement.setAttribute("data-theme","light");var m=document.createElement("meta");m.name="theme-color";m.content="${grounds.light}";m.setAttribute("${CHROME}","");document.head.prepend(m)}}catch(e){}})()`;

/** Tells the browser the ground of the theme the page is on now. */
function paintChrome(theme: Theme) {
  let own = document.head.querySelector<HTMLMetaElement>(`meta[${CHROME}]`);
  if (theme === defaultTheme) {
    own?.remove();
    return;
  }
  if (!own) {
    own = document.createElement("meta");
    own.name = "theme-color";
    own.setAttribute(CHROME, "");
    document.head.prepend(own);
  }
  own.content = grounds[theme];
}

export function readTheme(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  paintChrome(theme);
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
