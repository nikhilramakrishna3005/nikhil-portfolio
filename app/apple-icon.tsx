import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { ImageResponse } from "next/og";

/** The icon a phone's home screen shows: app/icon.svg, drawn at 180 pixels when the site is built. */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** The icon as a PNG file's bytes. It is drawn once and kept. */
async function draw(): Promise<ArrayBuffer> {
  "use cache";
  cacheLife("max");
  const mark = await readFile(join(process.cwd(), "app/icon.svg"));
  const src = `data:image/svg+xml;base64,${mark.toString("base64")}`;
  const drawn = new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%" }}>
        <img src={src} width={size.width} height={size.height} alt="" />
      </div>
    ),
    size,
  );
  return drawn.arrayBuffer();
}

export default async function Icon() {
  return new Response(await draw(), { headers: { "Content-Type": contentType } });
}
