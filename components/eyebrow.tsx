type Props = {
  /** As content/site.ts has it: a number, a slash and a name, as in "02 / FEATURED PROJECT". */
  text: string;
  /** In gold where the design marks it so. Otherwise in red. */
  gold?: boolean;
  className?: string;
};

/**
 * The small label over a section's heading, in the display face. The slash is spaced wide and is not
 * read out. Its look is set in app/globals.css on .eyebrow.
 */
export function Eyebrow({ text, gold, className }: Props) {
  const parts = text.split(" / ");
  return (
    <p className={`eyebrow font-label ${className ?? ""}`} data-gold={gold || undefined}>
      {parts.map((part, index) => (
        <span key={part}>
          {index > 0 && <span aria-hidden="true">/</span>}
          {part}
        </span>
      ))}
    </p>
  );
}
