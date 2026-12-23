import type { CSSProperties } from "react";
import { readPixels, stillPaths } from "@/lib/portrait/pixels";
import file from "@/lib/portrait/portrait-pixels.json";

type Props = {
  /** Read out in place of the picture. */
  label: string;
};

/** The squares of portrait-pixels.json as paths, worked out once for every place that shows them. */
const still = stillPaths(readPixels(file));

/**
 * How many cells the grid has, as the custom properties the stylesheet sizes the SVG by. They go
 * on the element PixelPortrait and PixelStill sit in.
 */
export const pixelGrid = { "--cols": file.cols, "--rows": file.rows } as CSSProperties;

/**
 * The pixel portrait for a browser that runs no script: the same squares as an SVG, where
 * PixelPortrait's canvas would be. The stylesheet sizes it as the canvas sizes itself.
 */
export function PixelStill({ label }: Props) {
  return (
    <noscript>
      <svg
        viewBox={`0 0 ${still.width} ${still.height}`}
        role="img"
        aria-label={label}
        fill="none"
        strokeWidth={still.side}
        strokeDasharray={`${still.side} ${still.gap}`}
        shapeRendering="crispEdges"
      >
        {still.paths.map((path) => (
          <path key={path.colour} stroke={path.colour} d={path.d} />
        ))}
      </svg>
    </noscript>
  );
}
