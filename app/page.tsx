import type { Metadata } from "next";
import { FoundationStatus } from "@/components/foundation-status";
import { ThemeToggle } from "@/components/theme-toggle";
import { site } from "@/content/site";
import type { Theme } from "@/lib/theme";

/** Temporary page for checking type, color and both themes. Replace it with the real sections. */

export const metadata: Metadata = {
  title: "Foundation check",
  robots: { index: false },
};

const colors = [
  { name: "Ground", use: "Page background", fill: "bg-ground", dark: "#0A0607", light: "#EBE4E4" },
  { name: "Raised", use: "Surfaces above the ground", fill: "bg-raised", dark: "#170C0E", light: "#F8F4F3" },
  { name: "Ink", use: "Headings and text", fill: "bg-ink", dark: "#F3ECE8", light: "#24090D" },
  { name: "Muted", use: "Secondary text", fill: "bg-muted", dark: "#AD9C99", light: "#5F454A" },
  { name: "Line", use: "Rules and dividers", fill: "bg-line", dark: "#3A2427", light: "#CBB9BA" },
  { name: "Action", use: "Buttons and link underlines", fill: "bg-action", dark: "#E5202E", light: "#E5202E" },
  { name: "Violet", use: "Glasses lenses and focus only", fill: "bg-violet", dark: "#B79CFF", light: "#B79CFF" },
];

function ThemePanel({ theme }: { theme: Theme }) {
  return (
    <section
      data-theme={theme}
      aria-labelledby={`${theme}-title`}
      className="bg-ground bg-glow px-5 py-16 text-ink sm:px-10 lg:py-24"
    >
      <h2 id={`${theme}-title`} className="font-wide text-title">
        {theme === "dark" ? "Dark, the default" : "Light, its own design"}
      </h2>
      <p className="mt-6 max-w-[34rem]">
        {site.role} in {site.location}. {site.intro} {site.availability}.
      </p>
      <p className="mt-3 max-w-[34rem] text-muted">
        Secondary text uses the muted color at the same size.
      </p>

      <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-5">
        <a
          href={site.email.href}
          className="inline-flex min-h-12 items-center bg-action px-6 font-semibold text-on-action hover:bg-action-hover"
        >
          Email Nikhil
        </a>
        <a
          href={site.profiles[0].href}
          className="inline-flex min-h-11 items-center font-semibold underline decoration-action decoration-2 underline-offset-6"
        >
          {site.profiles[0].label}
        </a>
      </div>

      <dl className="mt-16 border-t border-line">
        {colors.map((color) => (
          <div
            key={color.name}
            className="grid grid-cols-[3rem_1fr_auto] items-center gap-x-5 border-b border-line py-3"
          >
            <span aria-hidden="true" className={`h-10 border border-line ${color.fill}`} />
            <dt>
              <span className="font-semibold">{color.name}</span>
              <span className="block text-base text-muted">{color.use}</span>
            </dt>
            <dd className="text-base tabular-nums">{color[theme]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function Page() {
  return (
    <main id="main" tabIndex={-1} className="outline-none">
      <div className="bg-glow px-5 pt-6 pb-20 sm:px-10 lg:pb-32">
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2">
          <p className="text-muted">Foundation check. This page is temporary.</p>
          <ThemeToggle />
        </div>
        <h1 className="mt-20 font-wide text-display lg:mt-32">
          Nikhil <br />
          Rama <br />
          Krishna
        </h1>
        <div className="mt-12 grid gap-x-10 gap-y-6 text-muted md:grid-cols-2">
          <p className="max-w-[34rem]">
            Headings are Archivo at its widest setting. Text is Hanken Grotesk.
            Press Tab to see the violet focus ring.
          </p>
          <FoundationStatus />
        </div>
      </div>
      <div className="grid lg:grid-cols-2">
        <ThemePanel theme="dark" />
        <ThemePanel theme="light" />
      </div>
    </main>
  );
}
