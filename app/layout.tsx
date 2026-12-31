import type { CSSProperties } from "react";
import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, JetBrains_Mono, Playfair_Display } from "next/font/google";
import localFont from "next/font/local";
import { SmoothScroll } from "@/components/smooth-scroll";
import { site } from "@/content/site";
import { charmPicture } from "@/lib/nav/charm";
import { fieldScript } from "@/lib/particles/support";
import { defaultTheme, fluteScript, grounds, themeScript } from "@/lib/theme";
import charmFiles from "@/public/keychain/charm.json";
import "./globals.css";

/*
 * NRK Angular, the display face: the name, the headings, the labels, the bar and the buttons, all
 * in capitals. It is the site's own, completed and written to app/fonts by scripts/build_font.py.
 * The WOFF2 is the one a page loads, ahead of its first paint. The WOFF beside it is the same
 * font for what cannot read a WOFF2: the picture a shared link shows is drawn from it.
 */
const angular = localFont({
  src: "./fonts/NRKAngular.woff2",
  weight: "400",
  style: "normal",
  display: "swap",
  preload: true,
  variable: "--font-angular",
});

const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--font-hanken",
});

/** Counts and readouts in the sections under the hero, and the words on his monitor. */
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
});

/** One word, the last of the page: "talk." It is only fetched when that word is about to be shown. */
const playfair = Playfair_Display({
  subsets: ["latin"],
  style: "italic",
  weight: ["400", "500"],
  variable: "--font-playfair",
  preload: false,
});

/*
 * What every page starts from. Each page gives its own title, description and address with
 * pageMeta, in lib/meta.ts. A page that gives none, like the one for an address that is not
 * there, has the site's title and no address of its own.
 */
export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: site.title,
  description: site.description,
  openGraph: { type: "website", siteName: site.name, title: site.title, description: site.description, locale: "en_US" },
  twitter: { card: "summary_large_image", title: site.title, description: site.description },
};

/*
 * The colour of the browser's own bars is the page's ground. The page opens on the dark theme
 * unless the visitor has chosen the light one, and then themeScript says so before first paint.
 */
export const viewport: Viewport = {
  colorScheme: "dark light",
  themeColor: grounds[defaultTheme],
};

/*
 * The sizes of the charm on the bar's pull cord, for the stylesheet. They are set on the page and
 * not on the bar, because the sections read them too: the words under the bar drawn in start below
 * where the charm hangs.
 */
const charmSizes = charmPicture(site.nav.charm, charmFiles).style as CSSProperties;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme={defaultTheme}
      style={charmSizes}
      className={`${angular.variable} ${hanken.variable} ${jetbrains.variable} ${playfair.variable} antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: `${themeScript};${fluteScript};${fieldScript()}` }} />
      </head>
      <body>
        <a
          href="#main"
          className="fixed top-4 left-4 z-50 -translate-y-24 bg-action-fill px-5 py-3 font-semibold text-on-action focus:translate-y-0"
        >
          Skip to content
        </a>
        <SmoothScroll />
        {children}
      </body>
    </html>
  );
}
