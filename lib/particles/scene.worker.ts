import { parsePointCloud } from "./format";
import { pairSquares, type Pairing, type Squares } from "./pairing";
import { deskLevels, sceneLife } from "./scene";
import { buildShape, type ParticleRules, type Shape } from "./shape";

/*
 * The desk scene, worked out off the page's own thread: the point file is fetched and read, every
 * point is given its look and its life, and each square of the portrait is paired with the point
 * it becomes. It is all arithmetic, and the same arithmetic start.ts does where a worker cannot
 * be had. Done here, none of it takes a frame from the page.
 */

/** What the page asks for: where the point file is, how the scene is drawn, and the portrait's squares. */
export type SceneRequest = { points: string; rules: ParticleRules; squares: Squares };
/** What it gets back: the scene and the pairing, or why there is none. */
export type SceneAnswer = { scene: Shape; pairing: Pairing } | { error: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<SceneRequest>) => void) | null;
  postMessage(answer: SceneAnswer, transfer?: Transferable[]): void;
};

scope.onmessage = async ({ data }) => {
  try {
    const response = await fetch(data.points);
    if (!response.ok) throw new Error(`Could not load ${data.points}: ${response.status}`);
    const cloud = parsePointCloud(await response.arrayBuffer());
    const scene = buildShape(cloud, data.rules, deskLevels);
    scene.life = sceneLife(scene, data.rules.groups);
    const pairing = pairSquares(data.squares, scene, data.rules.groups, data.rules.lightFill);
    // The arrays are handed over, not copied. Each buffer is named once.
    const arrays = [scene.position, scene.look, scene.kind, scene.group, scene.life, pairing.source, pairing.carries, pairing.becomes, pairing.stage];
    const buffers = new Set<Transferable>();
    for (const array of arrays) if (array) buffers.add(array.buffer);
    scope.postMessage({ scene, pairing }, [...buffers]);
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
