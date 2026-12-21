import type { Metadata, Viewport } from "next";
import { Archivo, Hanken_Grotesk } from "next/font/google";
import { SmoothScroll } from "@/components/smooth-scroll";
import { site } from "@/content/site";
import { portraitFiles } from "@/lib/particles/manifest";
import { fieldScript } from "@/lib/particles/support";
import { defaultTheme, themeScript } from "@/lib/theme";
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

const title = `${site.name}, ${site.role}`;
const description = `${site.role} in ${site.location}. ${site.intro} ${site.availability}.`;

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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme={defaultTheme}
      className={`${archivo.variable} ${hanken.variable} antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: `${themeScript};${fieldScript(portraitFiles.stills)}` }} />
      </head>
      <body>
        <a
          href="#main"
          className="fixed top-4 left-4 z-50 -translate-y-24 bg-action px-5 py-3 font-semibold text-on-action focus:translate-y-0"
        >
          Skip to content
        </a>
        <SmoothScroll />
        {children}
      </body>
    </html>
  );
}
