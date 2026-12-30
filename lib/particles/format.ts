/** Reads the point files written by scripts/build_particles.py. The layout is described in particles.json. */

export type PointCloud = {
  count: number;
  /** Size of the photo the points came from, in pixels. */
  width: number;
  height: number;
  /** Largest dot diameter on the dark theme, as a share of the image height. */
  sizeMax: number;
  /** The same on the light theme, where every dot has a size of its own. */
  inkSizeMax: number;
  x: Uint16Array;
  y: Uint16Array;
  size: Uint8Array;
  brightness: Uint8Array;
  ink: Uint8Array;
  depth: Int8Array;
  group: Uint8Array;
  inkSize: Uint8Array;
};

/** The bytes "NRKP", read as one little-endian number. */
const MAGIC = 0x504b524e;
const VERSION = 2;
/** Bytes per point: x and y take two each, the other six attributes one each. */
const BYTES_PER_POINT = 10;

export function parsePointCloud(buffer: ArrayBuffer): PointCloud {
  const view = new DataView(buffer);
  if (buffer.byteLength < 32 || view.getUint32(0, true) !== MAGIC) {
    throw new Error("Not a particle file");
  }
  if (view.getUint16(4, true) !== VERSION) {
    throw new Error("Unknown particle file version");
  }
  const start = view.getUint16(6, true);
  const count = view.getUint32(8, true);
  if (buffer.byteLength < start + count * BYTES_PER_POINT) {
    throw new Error("Particle file is cut short");
  }

  // One whole array per attribute, in this order.
  const x = new Uint16Array(count);
  const y = new Uint16Array(count);
  for (let i = 0; i < count; i++) {
    x[i] = view.getUint16(start + i * 2, true);
    y[i] = view.getUint16(start + (count + i) * 2, true);
  }
  const bytes = start + count * 4;

  return {
    count,
    width: view.getUint16(12, true),
    height: view.getUint16(14, true),
    sizeMax: view.getFloat32(16, true),
    inkSizeMax: view.getFloat32(24, true),
    x,
    y,
    size: new Uint8Array(buffer, bytes, count),
    brightness: new Uint8Array(buffer, bytes + count, count),
    ink: new Uint8Array(buffer, bytes + count * 2, count),
    depth: new Int8Array(buffer, bytes + count * 3, count),
    group: new Uint8Array(buffer, bytes + count * 4, count),
    inkSize: new Uint8Array(buffer, bytes + count * 5, count),
  };
}

export async function loadPointCloud(url: string, signal?: AbortSignal): Promise<PointCloud> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Could not load ${url}: ${response.status}`);
  }
  return parsePointCloud(await response.arrayBuffer());
}
