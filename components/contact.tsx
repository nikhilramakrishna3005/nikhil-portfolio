import { Arrow } from "@/components/arrow";
import { ContactPicture } from "@/components/contact-picture";
import { CopyEmail } from "@/components/copy-email";
import { Eyebrow } from "@/components/eyebrow";
import { ids, site } from "@/content/site";

/**
 * Contact, where the page ends: two words, the address with a button that copies it, three links,
 * and beside them an envelope opening on his portrait. Then a line of his own, in a serif, and
 * under a rule, where he is and whose page this is. Sizes and positions are set in app/globals.css
 * under "Contact".
 */
export function Contact() {
  const { eyebrow, heading, picture, links, profiles, quote, place, open, rights, ...copy } = site.contact;
  const { email, resume } = site;

  return (
    <section id={ids.contact} className="contact" aria-labelledby="contact-heading" data-stop>
      <div className="contact-sheet">
        <Eyebrow text={eyebrow} gold />
        <ContactPicture label={picture} />

        <div className="contact-text">
          <h2 id="contact-heading" className="contact-heading">
            <span className="font-display">{heading.lead}</span> <em className="font-serif">{heading.accent}</em>
          </h2>

          <div className="contact-reach">
            <a href={email.href} className="contact-email">
              {email.label}
            </a>
            <CopyEmail email={email.label} {...copy} />
          </div>

          <ul className="contact-links" aria-label={links}>
            {[...profiles, resume].map((link) => (
              <li key={link.href}>
                <a href={link.href}>
                  {link.label}
                  <Arrow className="-rotate-135" />
                </a>
              </li>
            ))}
          </ul>
        </div>

        {/* The quote stands over the rule of the last line, and is placed from it. */}
        <div className="contact-end">
          <blockquote className="contact-quote">
            <p>
              {quote.lead} <i>{quote.accent}</i>
            </p>
          </blockquote>
          <footer className="contact-foot">
            <p>
              {place} <span aria-hidden="true">·</span> {open}
            </p>
            <p>{rights}</p>
          </footer>
        </div>
      </div>
    </section>
  );
}
