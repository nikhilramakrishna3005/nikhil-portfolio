import { Arrow } from "@/components/arrow";
import { CopyEmail } from "@/components/copy-email";
import { PixelPortrait } from "@/components/pixel-portrait";
import { pixelGrid, PixelStill } from "@/components/pixel-still";
import { ids, site } from "@/content/site";

/**
 * Contact, where the page ends: the question, the address with a button that copies it, three
 * links, and the portrait once more, smaller. Sizes and positions are set in app/globals.css
 * under "Contact".
 *
 * The portrait is the hero's: PixelPortrait, drawing the same file in the same squares and
 * colours, in the middle of .contact-frame. Only its size differs. Its squares appear when it first
 * comes on screen, since it is not there when the page loads, and the pointer reaches as many cells
 * into it as into the hero's, so it opens the same share of either. Without script it is the same SVG.
 */
export function Contact() {
  const { heading, links, profiles, ...copy } = site.contact;
  const { email, resume } = site;

  return (
    <section id={ids.contact} className="contact" style={pixelGrid} aria-labelledby="contact-heading">
      <div className="contact-portrait">
        <div className="contact-frame">
          <PixelPortrait label={site.pixelPortrait} intro="seen" pointer="scaled" />
          <PixelStill label={site.pixelPortrait} />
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
              {resume.label} <span className="text-[0.7em] font-medium tracking-wider text-secondary">{resume.format}</span>
            </a>
          </li>
        </ul>
      </div>
    </section>
  );
}
