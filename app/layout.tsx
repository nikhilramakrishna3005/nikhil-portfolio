import type { CSSProperties } from "react";
import type { Metadata, Viewport } from "next";
import { Archivo, Hanken_Grotesk, JetBrains_Mono, Playfair_Display } from "next/font/google";
import { SmoothScroll } from "@/components/smooth-scroll";
import { site } from "@/content/site";
import { charmPicture } from "@/lib/nav/charm";
import { fieldScript } from "@/lib/particles/support";
import { defaultTheme, grounds, themeScript } from "@/lib/theme";
import charmFiles from "@/public/keychain/charm.json";
import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
});

const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--font-hanken",
});

/** Small labels and counts in the sections under the hero. */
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
      className={`${archivo.variable} ${hanken.variable} ${jetbrains.variable} ${playfair.variable} antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: `${themeScript};${fieldScript()}` }} />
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
