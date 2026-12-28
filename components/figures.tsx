import { Fragment } from "react";
import type { Figures as FigureList } from "@/content/site";
import { splitFigures } from "@/lib/text";

/**
 * A sentence from content/site.ts with its key numbers in red, and the rest as it is. Only the
 * number is coloured, never the words around it. The colour is set in app/globals.css on .key-number.
 */
export function Figures({ text, figures }: { text: string; figures?: FigureList }) {
  return splitFigures(text, figures).map((piece, index) =>
    piece.figure ? (
      <span key={index} className="key-number">
        {piece.text}
      </span>
    ) : (
      <Fragment key={index}>{piece.text}</Fragment>
    ),
  );
}
