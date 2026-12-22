import Image from "next/image";
import type { CSSProperties } from "react";
import { Arrow } from "@/components/arrow";
import { ContactField } from "@/components/contact-field";
import { CopyEmail } from "@/components/copy-email";
import { ids, site } from "@/content/site";
import { particleRules, portraitFiles } from "@/lib/particles/manifest";
import type { Theme } from "@/lib/theme";

const themes: Theme[] = ["dark", "light"];

/**
 * Contact, where the page ends: the question, the address with a button that copies it, three
 * links, and the portrait once more, smaller. Sizes and positions are set in app/globals.css
 * under "Contact".
 *
 * The live portrait is drawn by ContactField into the place of .contact-frame, out of the hero's
 * points. The still images here show where it cannot run. They are only fetched near the screen.
 */
export function Contact() {
  const { heading, links, profiles, ...copy } = site.contact;
  const { email, resume } = site;
  const style = { "--portrait-top": portraitFiles.top } as CSSProperties;

  return (
    <section id={ids.contact} className="contact" style={style} aria-labelledby="contact-heading">
      <ContactField points={portraitFiles.points} rules={particleRules} label={site.portrait} />

      <div className="contact-portrait">
        <div className="contact-frame">
          {themes.map((theme) => (
            // Served as built. Resizing would soften the dots.
            <Image
              key={theme}
              src={portraitFiles.stills[theme]}
              alt={site.portrait}
              width={portraitFiles.width}
              height={portraitFiles.height}
              unoptimized
              loading="lazy"
              data-for={theme}
              className="contact-still"
            />
          ))}
        </div>
      </div>

      <div className="contact-text">
        <h2 id="contact-heading" className="contact-heading font-wide">
          {heading.map((line) => (
            <span key={line}>{line} </span>
          ))}
        </h2>

        <div className="contact-reach">
          <a href={email.href} className="contact-email font-wide">
            {email.label}
          </a>
          <CopyEmail email={email.label} {...copy} />
        </div>

        <ul className="contact-links" aria-label={links}>
          {profiles.map((profile) => (
            <li key={profile.href}>
              <a href={profile.href} className="text-link">
                {profile.label}
                <Arrow className="-rotate-135" />
              </a>
            </li>
          ))}
          <li>
            <a href={resume.href} className="text-link">
              {resume.label} <span className="text-[0.7em] font-medium tracking-wider text-muted">{resume.format}</span>
            </a>
          </li>
        </ul>
      </div>
    </section>
  );
}
