import type { CSSProperties } from "react";
import type { Metadata, Viewport } from "next";
import { Archivo, Hanken_Grotesk, JetBrains_Mono, Playfair_Display } from "next/font/google";
import { SmoothScroll } from "@/components/smooth-scroll";
import { site } from "@/content/site";
import { charmPicture } from "@/lib/nav/charm";
import { fieldScript } from "@/lib/particles/support";
import { defaultTheme, themeScript } from "@/lib/theme";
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

const title = `${site.name}, ${site.role}`;
const description = site.description;

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title,
  description,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: site.name,
    title,
    description,
    locale: "en_US",
  },
  twitter: { card: "summary", title, description },
};

export const viewport: Viewport = {
  colorScheme: "dark light",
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
