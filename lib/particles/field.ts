import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  DynamicDrawUsage,
  NormalBlending,
  Points,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
} from "three";
import type { MainSquares } from "../portrait/main-picture";
import { FACE, REST, type Pairing } from "./pairing";
import { fragmentShader, vertexShader } from "./shaders";
import { hash, KIND, LENS, type Frame, type Shape } from "./shape";

export type RGB = [number, number, number];

/**
 * Colours as 0..1 sRGB. `peak` is what the strongest dots reach on the dark theme. `lensInk` is the
 * light theme's ink, which lens dots shade toward on that theme. `screen` is the light of a monitor,
 * and `screenFirst` that light while the first of the two panels beside the scene is the one on.
 */
export type Palette = { ink: RGB; peak: RGB; lensInk: RGB; violet: RGB; screen: RGB; screenFirst: RGB };

/**
 * The colours of the picture's squares on one theme: levels 1 and 2 at rest, then the two under
 * the pointer. Then the same four for the squares inside the picture's outline.
 */
export type Tones = [RGB, RGB, RGB, RGB, RGB, RGB, RGB, RGB];

/** What the field needs to know of the picture's squares, each list in the file's order. */
export type SquareFacts = {
  /** The level of each square, 1 or 2. */
  level: Uint8Array;
  /** For each square, 1 if it lies inside the picture's outline. */
  inside: Uint8Array;
  /** When in the hero's intro each starts to appear, 0..1. */
  order: Float32Array;
  /** Which part of the picture each belongs to. See pairing.ts. */
  parts: Uint8Array;
};

export type FieldOptions = {
  /** Called once if the GPU context is lost or the shader cannot be built. */
  onFail: () => void;
  /** Called when the light of the monitor's screen changes: how strong it is now, 0..1. */
  onLight?: (level: number) => void;
};

/** Shift of the nearest points when the pointer is at the edge of the image, as a share of its height. */
const PARALLAX = 0.011;
const PARALLAX_EASE = 0.16;
/** Dots are drawn this much larger than stored, all by the same factor, so the face reads as dots and not as grain. */
const DOT_SCALE = 1.25;
/** Reach of the pointer in CSS pixels. Dots inside it are pushed away from the pointer. */
const PUSH_RADIUS = 110;
/** How far a dot right under the pointer is pushed, in CSS pixels. The clear middle is twice this wide. */
const PUSH_OUT = 8;
/** Lens dots are pushed by this share of that, so an eye right under the pointer can still be read. */
const PUSH_LENS = 0.5;
/** Dots this near the pointer, in CSS pixels, are drawn a little brighter, most of all at the middle. */
const PUSH_GLOW = 48;
/**
 * The two springs of the push, as rates per second. Both are critically damped, so nothing overshoots
 * or wobbles. The ring opens at the first rate, in about 0.2 seconds. A dot the pointer has let go of
 * heads home at the second, and is back in about 0.8 seconds.
 */
const PUSH_OPEN = 22;
const PUSH_RETURN = 7;
/** A dot this close to where it belongs, in CSS pixels, and this slow, in CSS pixels per second, is put there. */
const PUSH_REST = 0.03;
const PUSH_REST_SPEED = 0.5;
/** With the scene all but formed the pointer has its full effect on it. Before that it has none. */
const PUSH_SETTLED = 0.03;
/** A smaller picture of him is pushed less, by the square root of how much smaller, and never by less than this. */
const PUSH_LEAST = 0.5;
/**
 * The monitor's light. It never falls below the first of these and is 1 at most: a gentle pulse
 * around 0.86, which is the level the still images are drawn at and the page's own glow rests at.
 * Part of what is left is a slow swell, this strong and this many seconds long.
 */
const PULSE_LOW = 0.72;
const PULSE_SWELL = 0.06;
const PULSE_SECONDS = 7;
/**
 * The rest is what is on the screen: a level that holds for this many seconds, then passes to the
 * next over the last share of them, as when a page changes.
 */
const PULSE_STEP = 1.7;
const PULSE_CHANGE = 0.3;
/** The page hears of the light when it has changed by this much. */
const LIGHT_STEP = 0.004;
const GLINT_SECONDS = 0.9;
const GLINT_WIDTH = 0.16;
const GLINT_EVERY = [6500, 12000];

const seconds = () => performance.now() / 1000;
const between = ([low, high]: number[]) => low + Math.random() * (high - low);

/**
 * One set of points drawn with three.js: the points of the desk scene. At `progress` 0 they are the
 * squares of the hero's portrait, drawn as that draws them, and at 1 they are the scene. It only
 * draws while something is changing.
 */
export class ParticleField {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new Camera();
  private geometry = new BufferGeometry();
  private material: ShaderMaterial;
  private points: Points;

  /** Where the scene sits in the canvas, and the head in it: centre x and y, then height, 0..1 of the scene. */
  private frame: Frame = { x: 0, y: 0, width: 1, height: 1 };
  private head: Shape["head"] = [0.5, 0.5, 1];
  /** Whether the scene has light or movement of its own, so it has to be drawn all the time. */
  private alive = false;
  /** Where each point belongs in the scene: x, y, depth. And what kind of dot it is. */
  private home: Float32Array = new Float32Array(0);
  private kind: Float32Array = new Float32Array(0);
  /** For each point, the square of the picture it starts from, and what is known of the squares. */
  private source: Uint32Array = new Uint32Array(0);
  private carries: Uint8Array = new Uint8Array(0);
  private facts: SquareFacts | null = null;
  /** Where each point's square is at home, and how it is drawn just now. See the shader. */
  private from = new BufferAttribute(new Float32Array(0), 4);
  private square = new BufferAttribute(new Float32Array(0), 3);
  /** His head in the picture, in CSS pixels of the canvas: its centre, then its height. Null until the squares are placed. */
  private pictureHead: [number, number, number] | null = null;
  /** How far the pointer has pushed each point of the scene: x, y in CSS pixels, then how much brighter it is drawn, 0..1. */
  private push = new BufferAttribute(new Float32Array(0), 3);
  /** How fast each pushed point is moving: x, y in CSS pixels per second. */
  private pushSpeed = new Float32Array(0);
  private parallax = { x: 0, y: 0 };
  private parallaxGoal = { x: 0, y: 0 };
  /** Where the pointer was last seen, in CSS pixels from the canvas's top left. */
  private pointer = { x: 0, y: 0 };
  /** Whether a pointer is over the page now, and how far its ring has opened, 0..1, with the speed of that. */
  private pointing = false;
  private ring = 0;
  private ringSpeed = 0;

  private then = 0;
  private raf = 0;
  private running = false;
  /** Something changed since the last frame was drawn. */
  private stale = false;
  /** The last frame left something on the move, so the next one differs even if nobody asks. */
  private moving = false;
  private glintTimer = 0;
  private glintStart = -1;
  /** The light of the screen as the page last heard it. */
  private told = -1;
  /** How far the monitor's screen has come on, 0..1. */
  private on = 1;
  /** The monitor's light while the first panel is on, and while the second is. */
  private screens: [RGB, RGB] = [
    [1, 1, 1],
    [1, 1, 1],
  ];
  /** Which panel is on, 0..1. */
  private shown = 0;
  private failed = false;
  private disposed = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private options: FieldOptions,
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      premultipliedAlpha: true,
      // Dots carry their own soft edge, and nothing here needs depth.
      antialias: false,
      depth: false,
      stencil: false,
      // A software renderer would be slower than the still image is useful.
      failIfMajorPerformanceCaveat: true,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.debug.onShaderError = () => this.fail();
    canvas.addEventListener("webglcontextlost", this.fail);

    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      premultipliedAlpha: true,
      blending: NormalBlending,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uView: { value: [1, 1] },
        uRatio: { value: 1 },
        uFrame: { value: [0, 0, 1, 1] },
        uProgress: { value: 0 },
        uMini: { value: [0, 0, 1] },
        uSpan: { value: [0, 1, 0, 1] },
        uCut: { value: [2, 3] },
        uTime: { value: 0 },
        uScreen: { value: [1, 1, 1] },
        uPulse: { value: 0 },
        uLight: { value: 0 },
        uDotScale: { value: DOT_SCALE },
        uParallax: { value: [0, 0] },
        uInk: { value: [1, 1, 1] },
        uPeak: { value: [1, 1, 1] },
        uLensInk: { value: [0, 0, 0] },
        uViolet: { value: [1, 1, 1] },
        uLenses: { value: [0.5, 0.5, 0.5, 0.5] },
        uGlint: { value: [0, GLINT_WIDTH, 0] },
        uSquare: { value: [1, 1, 1] },
        uFace: { value: [0, 0, 1] },
        uTone: { value: new Float32Array(24).fill(1) },
        uParted: { value: 0 },
      },
    });
    this.points = new Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
  }

  /**
   * Load the scene, and for each of its points the square of the picture it starts from. Where the
   * squares are on the canvas comes later, from placeSquares.
   */
  setScene(scene: Shape, pairing: Pairing, facts: SquareFacts) {
    const { count } = scene;
    // Four fixed random numbers per point, tied to its place in the file.
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 4; k++) seed[i * 4 + k] = hash(i, k);
    }

    this.geometry.dispose();
    this.geometry = new BufferGeometry();
    this.geometry.setAttribute("position", new BufferAttribute(scene.position, 3));
    this.geometry.setAttribute("aLook", new BufferAttribute(scene.look, 4));
    this.geometry.setAttribute("aKind", new BufferAttribute(scene.kind, KIND));
    this.geometry.setAttribute("aSeed", new BufferAttribute(seed, 4));
    this.geometry.setAttribute("aStage", new BufferAttribute(pairing.stage, 2));
    this.geometry.setAttribute("aLife", new BufferAttribute(scene.life ?? new Float32Array(count * 4), 4));
    this.alive = Boolean(scene.life);
    this.home = scene.position;
    this.kind = scene.kind;
    this.source = pairing.source;
    this.carries = pairing.carries;
    this.facts = facts;
    this.from = new BufferAttribute(new Float32Array(count * 4), 4);
    this.square = new BufferAttribute(new Float32Array(count * 3), 3);
    this.square.setUsage(DynamicDrawUsage);
    this.geometry.setAttribute("aFrom", this.from);
    this.geometry.setAttribute("aSquare", this.square);
    // A new set of points starts with nothing pushed.
    this.push = new BufferAttribute(new Float32Array(count * 3), 3);
    this.push.setUsage(DynamicDrawUsage);
    this.pushSpeed = new Float32Array(count * 2);
    this.geometry.setAttribute("aPush", this.push);
    this.points.geometry = this.geometry;

    this.head = scene.head;
    this.material.uniforms.uLenses.value = scene.lenses;
    this.pictureHead = null;
    this.placeMini();
    this.invalidate();
  }

  /**
   * Where the picture's squares are at home: `squares` as the hero's portrait has laid them out, on
   * a canvas whose top left is at `x`, `y` on this one, in CSS pixels. From here on the points at
   * progress 0 are those squares.
   */
  placeSquares(squares: MainSquares, x: number, y: number) {
    const facts = this.facts;
    if (!facts) return;
    const { ratio, size, cell, homeX, homeY } = squares;
    const middle = (home: number) => (home + size / 2) / ratio;
    const from = this.from.array as Float32Array;
    for (let i = 0; i < this.source.length; i++) {
      const square = this.source[i];
      from[i * 4] = x + middle(homeX[square]);
      from[i * 4 + 1] = y + middle(homeY[square]);
      // Its level, 2 more inside the picture's outline, and below 0 for a point that only starts where the square is.
      from[i * 4 + 2] = (facts.level[square] + 2 * facts.inside[square]) * (this.carries[i] ? 1 : -1);
      from[i * 4 + 3] = facts.order[square];
    }
    this.from.needsUpdate = true;

    // His head in the picture, and the middle of his face with the square farthest from it.
    const head = [Infinity, Infinity, -Infinity, -Infinity];
    const face = [Infinity, Infinity, -Infinity, -Infinity];
    const grow = (box: number[], square: number) => {
      box[0] = Math.min(box[0], x + homeX[square] / ratio);
      box[1] = Math.min(box[1], y + homeY[square] / ratio);
      box[2] = Math.max(box[2], x + (homeX[square] + size) / ratio);
      box[3] = Math.max(box[3], y + (homeY[square] + size) / ratio);
    };
    for (let square = 0; square < facts.parts.length; square++) {
      if (facts.parts[square] !== REST) grow(head, square);
      if (facts.parts[square] === FACE) grow(face, square);
    }
    const centre = face[2] > face[0] ? face : head;
    const faceX = (centre[0] + centre[2]) / 2;
    const faceY = (centre[1] + centre[3]) / 2;
    let far = 1;
    for (let square = 0; square < facts.parts.length; square++) {
      far = Math.max(far, Math.hypot(x + middle(homeX[square]) - faceX, y + middle(homeY[square]) - faceY));
    }
    this.pictureHead = [(head[0] + head[2]) / 2, (head[1] + head[3]) / 2, Math.max(head[3] - head[1], 1)];
    this.material.uniforms.uFace.value = [faceX, faceY, far];
    this.material.uniforms.uSquare.value = [size / ratio, cell, squares.intro];
    this.placeMini();
    this.showSquares(squares);
  }

  /** How the squares are drawn just now: where the pointer has each, in which colour, and how far through the intro they are. */
  showSquares(squares: MainSquares) {
    const { ratio, homeX, homeY, x, y, lifted } = squares;
    const square = this.square.array as Float32Array;
    for (let i = 0; i < this.source.length; i++) {
      const index = this.source[i];
      square[i * 3] = (x[index] - homeX[index]) / ratio;
      square[i * 3 + 1] = (y[index] - homeY[index]) / ratio;
      square[i * 3 + 2] = lifted[index];
    }
    this.square.needsUpdate = true;
    this.material.uniforms.uSquare.value[2] = squares.intro;
    this.invalidate();
  }

  /** The number of points being drawn. */
  get count(): number {
    return this.geometry.getAttribute("position")?.count ?? 0;
  }

  /** Canvas size in CSS pixels and in device pixels. */
  setView(width: number, height: number, deviceWidth: number, deviceHeight: number) {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(deviceWidth, deviceHeight, false);
    this.material.uniforms.uView.value = [width, height];
    this.material.uniforms.uRatio.value = deviceWidth / width;
    this.invalidate();
  }

  /** Where the scene sits in the canvas, in CSS pixels. */
  setFrame(frame: Frame) {
    this.frame = frame;
    this.material.uniforms.uFrame.value = [frame.x, frame.y, frame.width, frame.height];
    this.placeMini();
    this.invalidate();
  }

  /** The scene fades out between these two heights, 0..1 down it. */
  setCut(from: number, to: number) {
    this.material.uniforms.uCut.value = [from, to];
    this.invalidate();
  }

  /**
   * How the change from the picture to the scene is spread over the progress. The picture shrinks
   * onto the head of the scene while the progress runs from 0 to `shrunk`, and the scene forms out of
   * it from `forming` to 1.
   */
  setPace(shrunk: number, forming: number) {
    this.material.uniforms.uSpan.value = [0, shrunk, forming, 1];
    this.invalidate();
  }

  setTheme(palette: Palette, tones: Tones, light: boolean) {
    const { uniforms } = this.material;
    uniforms.uInk.value = palette.ink;
    uniforms.uPeak.value = palette.peak;
    uniforms.uLensInk.value = palette.lensInk;
    uniforms.uViolet.value = palette.violet;
    this.screens = [palette.screenFirst, palette.screen];
    this.tintScreen();
    uniforms.uTone.value = Float32Array.from(tones.flat());
    uniforms.uLight.value = light ? 1 : 0;
    this.invalidate();
  }

  /** 0 shows the picture, 1 the scene. */
  get progress(): number {
    return this.material.uniforms.uProgress.value;
  }

  set progress(value: number) {
    this.material.uniforms.uProgress.value = Math.min(Math.max(value, 0), 1);
    this.invalidate();
  }

  /**
   * How far what the hero has behind the picture has faded as the page starts to scroll, 0..1.
   * The squares inside the picture's outline give up the colour they had on it by as much.
   */
  set parted(value: number) {
    const parted = Math.min(Math.max(value, 0), 1);
    if (parted === this.material.uniforms.uParted.value) return;
    this.material.uniforms.uParted.value = parted;
    this.invalidate();
  }

  /**
   * Which of the two panels beside the scene is on: 0 the first, 1 the second, and everything
   * between as they change over. The monitor's light is the colour of the panel that is on.
   */
  set panel(value: number) {
    const panel = Math.min(Math.max(value, 0), 1);
    if (panel === this.shown) return;
    this.shown = panel;
    this.tintScreen();
    this.invalidate();
  }

  /** The light's colour just now, written into the array the shader already holds. */
  private tintScreen() {
    const [first, second] = this.screens;
    const colour = this.material.uniforms.uScreen.value as number[];
    for (let i = 0; i < 3; i++) colour[i] = first[i] + (second[i] - first[i]) * this.shown;
  }

  /**
   * How far the monitor's screen has come on, 0..1. The page says, as it says for its own glow, so
   * the light does not fall on him before there is a monitor to throw it.
   */
  set screenOn(value: number) {
    this.on = Math.min(Math.max(value, 0), 1);
    this.invalidate();
  }

  /**
   * A pointer or a finger, in CSS pixels from the canvas's top left. The dots of the scene around it
   * are pushed out into a ring. With `lean` the scene also turns a little toward it.
   */
  pointerAt(x: number, y: number, lean = true) {
    if (lean) {
      const frame = this.frame;
      this.parallaxGoal.x = this.lean((x - (frame.x + frame.width / 2)) / frame.height) * frame.height;
      this.parallaxGoal.y = this.lean((y - (frame.y + frame.height * 0.45)) / frame.height) * frame.height;
    }
    this.pointer.x = x;
    this.pointer.y = y;
    this.pointing = true;
    this.invalidate();
  }

  /** The pointer has left the page, or the finger has lifted. The dots it pushed go home. */
  pointerAway() {
    this.pointing = false;
    this.ring = 0;
    this.ringSpeed = 0;
    this.parallaxGoal.x = 0;
    this.parallaxGoal.y = 0;
    this.invalidate();
  }

  /** Stop drawing while the canvas cannot be seen, and pick up again after. */
  setRunning(running: boolean) {
    if (running === this.running) return;
    this.running = running;
    if (running) {
      this.then = seconds();
      this.invalidate();
      this.armGlint(between(GLINT_EVERY));
    } else {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      window.clearTimeout(this.glintTimer);
    }
  }

  /** Build the shader ahead of the first frame, so the first scroll does not start with a stall. */
  async prepare() {
    await this.renderer.compileAsync(this.scene, this.camera);
  }

  /** Draw now, without waiting for the next frame. For changes that must land with a layout or theme change. */
  draw() {
    if (this.disposed || this.failed) return;
    this.render(seconds());
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.glintTimer);
    this.canvas.removeEventListener("webglcontextlost", this.fail);
    this.geometry.dispose();
    this.material.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private lean(offset: number): number {
    return Math.min(Math.max(offset, -1), 1) * PARALLAX;
  }

  /**
   * Where the picture ends up when it has shrunk onto the scene: the two heads match in place and
   * height. The shader is told where the middle of his face lands, and how small the picture is there.
   */
  private placeMini() {
    const here = this.pictureHead;
    if (!here) return;
    const { frame, head } = this;
    const [faceX, faceY] = this.material.uniforms.uFace.value;
    const scale = (frame.height * head[2]) / here[2];
    this.material.uniforms.uMini.value = [
      frame.x + head[0] * frame.width + (faceX - here[0]) * scale,
      frame.y + head[1] * frame.height + (faceY - here[1]) * scale,
      scale,
    ];
  }

  /** The monitor's light now, 0..1: a slow swell, and on top of it what is on the screen, the same on every visit. */
  private pulse(now: number): number {
    const swell = 0.5 + 0.5 * Math.sin((now / PULSE_SECONDS) * 2 * Math.PI);
    const step = now / PULSE_STEP;
    const part = Math.max((step - Math.floor(step) - (1 - PULSE_CHANGE)) / PULSE_CHANGE, 0);
    const blend = part * part * (3 - 2 * part);
    const shown = hash(Math.floor(step), 3) * (1 - blend) + hash(Math.floor(step) + 1, 3) * blend;
    return PULSE_LOW + PULSE_SWELL * swell + (1 - PULSE_LOW - PULSE_SWELL) * shown;
  }

  /**
   * Moves the pushed dots on by one frame. True while any of them is still on its way.
   *
   * With the pointer at distance r from where a dot belongs, the dot is moved straight away from it by
   * out (1 - r²/reach²)². So the dots under the pointer all move by nearly the same amount: the picture
   * there opens around a small clear middle and keeps its shape, and at distance R from the pointer
   * about (R - out) / R of the dots are left. They thin toward the middle and none is lost.
   * The push is solid: a dot is never left nearer to the pointer than that. What a dot carries beyond
   * it relaxes on a spring, so dots behind a moving pointer, or under one that has gone, glide home.
   */
  private stepPush(elapsed: number): boolean {
    const count = this.push.count;
    if (count === 0) return false;

    // The ring opens on a spring of its own when a pointer arrives, so dots glide out of its way.
    let opening = false;
    if (this.pointing && this.ring < 1) {
      const gap = this.ring - 1;
      const pull = (this.ringSpeed + PUSH_OPEN * gap) * elapsed;
      const fade = Math.exp(-PUSH_OPEN * elapsed);
      this.ringSpeed = (this.ringSpeed - PUSH_OPEN * pull) * fade;
      this.ring = 1 + (gap + pull) * fade;
      opening = this.ring < 0.998;
      if (!opening) {
        this.ring = 1;
        this.ringSpeed = 0;
      }
    }

    const { home, kind, frame } = this;
    const out = this.push.array as Float32Array;
    const speed = this.pushSpeed;
    const { x: pointerX, y: pointerY } = this.pointer;
    const { x: leanX, y: leanY } = this.parallax;
    // Until the scene has formed its points are not where it says, so the pointer has no hold on them.
    // The squares of the picture answer the pointer on their own canvas.
    const settled = Math.max(1 - (1 - this.progress) / PUSH_SETTLED, 0);
    // His face is much smaller at the desk than in the picture. The full push there would open a hole the size of an eye.
    const smaller = Math.min(Math.max(Math.sqrt(this.material.uniforms.uMini.value[2]), PUSH_LEAST), 1);
    const lift = PUSH_OUT * this.ring * settled * smaller;
    const reach2 = PUSH_RADIUS * PUSH_RADIUS;
    const glow2 = PUSH_GLOW * PUSH_GLOW;
    const fade = Math.exp(-PUSH_RETURN * elapsed);
    let busy = false;
    let changed = false;

    for (let i = 0; i < count; i++) {
      const k = i * 3;
      let x = out[k];
      let y = out[k + 1];

      // With no pointer, only the dots still on their way home are of interest.
      if (lift === 0 && x === 0 && y === 0) continue;

      // Where the pointer wants this dot: `want` pixels from home along the unit vector ux, uy.
      // `share` is that against the most any dot is pushed, and `near` is 1 at the pointer, 0 beyond its glow.
      let want = 0;
      let share = 0;
      let near = 0;
      let ux = 1;
      let uy = 0;
      const dx = frame.x + home[k] * frame.width + leanX * home[k + 2] - pointerX;
      const dy = frame.y + home[k + 1] * frame.height + leanY * home[k + 2] - pointerY;
      const r2 = dx * dx + dy * dy;
      if (r2 < reach2) {
        const inside = 1 - r2 / reach2;
        share = inside * inside * (kind[i * KIND] === LENS ? PUSH_LENS : 1);
        want = lift * share;
        near = Math.max(1 - r2 / glow2, 0);
        const r = Math.sqrt(r2);
        if (r > 0.001) {
          ux = dx / r;
          uy = dy / r;
        }
      }
      if (want === 0 && x === 0 && y === 0) continue;

      // A critically damped spring toward that place, solved exactly for the step, so it runs the
      // same at any frame rate and can never overshoot.
      const j = i * 2;
      const goalX = ux * want;
      const goalY = uy * want;
      const offX = x - goalX;
      const offY = y - goalY;
      const pullX = (speed[j] + PUSH_RETURN * offX) * elapsed;
      const pullY = (speed[j + 1] + PUSH_RETURN * offY) * elapsed;
      let vx = (speed[j] - PUSH_RETURN * pullX) * fade;
      let vy = (speed[j + 1] - PUSH_RETURN * pullY) * fade;
      x = goalX + (offX + pullX) * fade;
      y = goalY + (offY + pullY) * fade;

      // The ring pushes at once, like a solid edge, and takes away any speed back toward the pointer.
      const short = want - (x * ux + y * uy);
      if (short > 0) {
        x += ux * short;
        y += uy * short;
        const inward = vx * ux + vy * uy;
        if (inward < 0) {
          vx -= ux * inward;
          vy -= uy * inward;
        }
      }

      const left = Math.hypot(x - goalX, y - goalY);
      if (left < PUSH_REST && Math.hypot(vx, vy) < PUSH_REST_SPEED) {
        x = goalX;
        y = goalY;
        vx = 0;
        vy = 0;
      } else {
        busy = true;
      }
      out[k] = x;
      out[k + 1] = y;
      // Brighter the nearer the pointer, and only as far as the dot is out of its place, so the
      // light comes and goes with the push.
      out[k + 2] = share > 0 ? near * near * Math.min(Math.hypot(x, y) / (PUSH_OUT * share), 1) : 0;
      speed[j] = vx;
      speed[j + 1] = vy;
      changed = true;
    }

    if (changed) this.push.needsUpdate = true;
    return busy || opening;
  }

  private armGlint(delay: number) {
    window.clearTimeout(this.glintTimer);
    if (!this.running || this.disposed) return;
    this.glintTimer = window.setTimeout(() => {
      this.glintStart = seconds();
      this.invalidate();
      this.armGlint(between(GLINT_EVERY));
    }, delay);
  }

  private fail = () => {
    if (this.failed || this.disposed) return;
    this.failed = true;
    this.options.onFail();
  };

  /** Ask for a new frame. Any number of changes in one frame cost one draw. */
  private invalidate() {
    this.stale = true;
    this.schedule();
  }

  private schedule() {
    if (this.raf || !this.running || this.disposed || this.failed) return;
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = () => {
    this.raf = 0;
    // Nothing asked for this frame and nothing is on the move: stop until the next change.
    if (!this.stale && !this.moving) return;
    this.stale = false;

    const now = seconds();
    const elapsed = Math.min(now - this.then, 0.1);
    this.then = now;

    const ease = 1 - Math.exp(-elapsed / PARALLAX_EASE);
    this.parallax.x += (this.parallaxGoal.x - this.parallax.x) * ease;
    this.parallax.y += (this.parallaxGoal.y - this.parallax.y) * ease;
    const drifting =
      Math.abs(this.parallaxGoal.x - this.parallax.x) + Math.abs(this.parallaxGoal.y - this.parallax.y) > 0.02;
    if (!drifting) {
      this.parallax.x = this.parallaxGoal.x;
      this.parallax.y = this.parallaxGoal.y;
    }

    // After a pause the first frame would count the whole pause as one step, so steps are kept short.
    const pushing = this.stepPush(Math.min(elapsed, 1 / 30));
    if (this.glintStart >= 0 && now - this.glintStart > GLINT_SECONDS) this.glintStart = -1;

    this.render(now);
    // The scene has a light that comes and goes and hands that move, so while any of it shows
    // there is always a next frame.
    this.moving = drifting || pushing || this.glintStart >= 0 || (this.alive && this.progress > 0);
    // Always look once more. An animation on another clock, such as the intro or a scroll, sets its
    // next value before this runs again; stopping here would leave every second one of them undrawn.
    this.schedule();
  };

  private render(now: number) {
    const { uniforms } = this.material;
    uniforms.uParallax.value = [this.parallax.x, this.parallax.y];
    // Kept small so the shader's sines stay exact. It starts over once an hour.
    uniforms.uTime.value = now % 3600;
    const light = this.pulse(now);
    uniforms.uPulse.value = light * this.on;
    if (Math.abs(light - this.told) >= LIGHT_STEP) {
      this.told = light;
      this.options.onLight?.(light);
    }

    if (this.glintStart >= 0 && this.progress === 1) {
      const t = (now - this.glintStart) / GLINT_SECONDS;
      // The band enters from one side and leaves by the other, brightest in the middle.
      uniforms.uGlint.value = [-1.7 + 3.4 * t, GLINT_WIDTH, Math.sin(Math.PI * Math.min(t, 1))];
    } else {
      uniforms.uGlint.value = [0, GLINT_WIDTH, 0];
    }

    this.renderer.render(this.scene, this.camera);
  }
}
