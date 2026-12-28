import type { CSSProperties } from "react";
import { drawings, pictureGrid, type DrawingName } from "@/lib/portrait/picture";
import { stillPaths } from "@/lib/portrait/pixels";

type Props = {
  /** Read out in place of the picture. Without one it is hidden from screen readers: the page says it in words. */
  label?: string;
  /** What is drawn, as PixelPortrait draws it. */
  picture?: DrawingName;
};

/** The squares of each drawing as paths, worked out once for every place that shows them. */
const stills = Object.fromEntries(
  Object.entries(drawings).map(([name, pixels]) => [name, stillPaths(pixels)]),
) as Record<DrawingName, ReturnType<typeof stillPaths>>;

/**
 * How many cells the grid has, as the custom properties the stylesheet sizes the SVG by. They go
 * on the element PixelPortrait and PixelStill sit in.
 */
export const pixelGrid = { "--cols": pictureGrid.cols, "--rows": pictureGrid.rows } as CSSProperties;

/**
 * The pixel portrait for a browser that runs no script: the same squares as an SVG, where
 * PixelPortrait's canvas would be. The stylesheet sizes it as the canvas sizes itself.
 */
export function PixelStill({ label, picture = "portrait" }: Props) {
  const still = stills[picture];
  return (
    <noscript>
      <svg
        viewBox={`0 0 ${still.width} ${still.height}`}
        {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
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
