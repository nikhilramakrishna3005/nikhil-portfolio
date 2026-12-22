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
import { fragmentShader, vertexShader } from "./shaders";
import { hash, LENS, noErosion, type Erosion, type Frame, type Shape } from "./shape";

export type RGB = [number, number, number];

/**
 * Colours as 0..1 sRGB. `peak` is what the strongest dots reach on the dark theme. `lensInk` is the
 * light theme's ink, which lens dots shade toward on that theme. `screen` is the light of a monitor.
 */
export type Palette = { ink: RGB; peak: RGB; lensInk: RGB; violet: RGB; accent: RGB; screen: RGB };

export type FieldOptions = {
  /** Called once if the GPU context is lost or the shader cannot be built. */
  onFail: () => void;
  /** Called when the depth shift changes, with the shift of the nearest points in CSS pixels. */
  onLean?: (x: number, y: number) => void;
  /** How far the pointer pushes dots, against the full push. Less than 1 for a picture drawn small. */
  push?: number;
};

/** Shift of the nearest points when the pointer is at the edge of the image, as a share of its height. */
const PARALLAX = 0.011;
const PARALLAX_EASE = 0.16;
/** Dots are drawn this much larger than stored, all by the same factor, so the face reads as dots and not as grain. */
const DOT_SCALE = 1.25;
/** Where an image breaks into loose dots, about as many fall as would from an image of this many points. */
const LOOSE_COUNT = 10000;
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
/** With the first image all but gone or the second all but formed, the pointer has its full effect. In between it has none. */
const PUSH_SETTLED = 0.03;
/** A smaller picture of him is pushed less, by the square root of how much smaller, and never by less than this. */
const PUSH_LEAST = 0.5;
/** The monitor's light: how strong it is at its dimmest, and the seconds one slow swell takes. */
const PULSE_LOW = 0.4;
const PULSE_SECONDS = 5.2;
/** Its small quick changes, as if the page on the screen changed: how much, and seconds between them. */
const PULSE_FLICKER = 0.22;
const PULSE_STEP = 0.85;
const GLINT_SECONDS = 0.9;
const GLINT_WIDTH = 0.16;
const GLINT_FIRST = [700, 1300];
const GLINT_EVERY = [6500, 12000];

const seconds = () => performance.now() / 1000;
const between = ([low, high]: number[]) => low + Math.random() * (high - low);

/**
 * One set of points drawn with three.js. It holds two images and moves every point from the
 * first to the second as `progress` goes from 0 to 1. It only draws while something is changing.
 */
export class ParticleField {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new Camera();
  private geometry = new BufferGeometry();
  private material: ShaderMaterial;
  private points: Points;

  private frames: [Frame, Frame] = [
    { x: 0, y: 0, width: 1, height: 1 },
    { x: 0, y: 0, width: 1, height: 1 },
  ];
  private lensBoxes: [Shape["lenses"], Shape["lenses"]] = [
    [0.5, 0.5, 0.5, 0.5],
    [0.5, 0.5, 0.5, 0.5],
  ];
  private heads: [Shape["head"], Shape["head"]] = [
    [0.5, 0.5, 1],
    [0.5, 0.5, 1],
  ];
  /** Whether the second image has light or movement of its own, so it has to be drawn all the time. */
  private alive = false;
  /** Where each drawn point belongs in its image, for both images: x, y, depth. */
  private homes: [Float32Array, Float32Array] = [new Float32Array(0), new Float32Array(0)];
  /** What kind of dot each drawn point is, for both images. */
  private kinds: [Float32Array, Float32Array] = [new Float32Array(0), new Float32Array(0)];
  /** How far the pointer has pushed each point: x, y in CSS pixels, then how much brighter it is drawn, 0..1. */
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
        uFrame: { value: new Float32Array(8) },
        uErode: { value: new Float32Array(8) },
        uProgress: { value: 0 },
        uMini: { value: [0, 0, 1] },
        uSpan: { value: [0, 1, 0, 1] },
        uCut: { value: [2, 3, 2, 3] },
        uGone: { value: [0, 0] },
        uTime: { value: 0 },
        uScreen: { value: [1, 1, 1] },
        uPulse: { value: 0 },
        uAssemble: { value: 0 },
        uLight: { value: 0 },
        uDotScale: { value: DOT_SCALE },
        uLoose: { value: 1 },
        uParallax: { value: [0, 0] },
        uFocus: { value: [0.5, 0.5] },
        uInk: { value: [1, 1, 1] },
        uPeak: { value: [1, 1, 1] },
        uLensInk: { value: [0, 0, 0] },
        uViolet: { value: [1, 1, 1] },
        uAccent: { value: [1, 1, 1] },
        uLenses: { value: [0.5, 0.5, 0.5, 0.5] },
        uGlint: { value: [0, GLINT_WIDTH, 0] },
      },
    });
    this.points = new Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this.setErosion(0, noErosion);
    this.setErosion(1, noErosion);
  }

  /**
   * Load one or two images. Both must hold the same number of points, since each point moves from
   * its place in the first to its place in the second. `pick` keeps only the listed points.
   */
  setShapes(from: Shape, to: Shape | null = null, pick?: Uint32Array) {
    if (to && to.count !== from.count) {
      throw new Error("Both images need the same number of points");
    }
    const count = pick ? pick.length : from.count;
    const take = (source: Float32Array, width: number) => {
      if (!pick) return new BufferAttribute(source, width);
      const out = new Float32Array(count * width);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < width; k++) out[i * width + k] = source[pick[i] * width + k];
      }
      return new BufferAttribute(out, width);
    };
    // Four fixed random numbers per point, tied to its place in the file so they survive a new pick.
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const index = pick ? pick[i] : i;
      for (let k = 0; k < 4; k++) seed[i * 4 + k] = hash(index, k);
    }

    const position = take(from.position, 3);
    const look = take(from.look, 4);
    const kind = take(from.kind, 3);

    this.geometry.dispose();
    this.geometry = new BufferGeometry();
    this.geometry.setAttribute("position", position);
    this.geometry.setAttribute("aLook", look);
    this.geometry.setAttribute("aKind", kind);
    // With one image, the second is the first again.
    this.geometry.setAttribute("aPositionTo", to ? take(to.position, 3) : position);
    this.geometry.setAttribute("aLookTo", to ? take(to.look, 4) : look);
    this.geometry.setAttribute("aKindTo", to ? take(to.kind, 3) : kind);
    this.geometry.setAttribute("aSeed", new BufferAttribute(seed, 4));
    this.geometry.setAttribute("aStage", to?.stage ? take(to.stage, 3) : new BufferAttribute(new Float32Array(count * 3), 3));
    this.geometry.setAttribute("aLife", to?.life ? take(to.life, 3) : new BufferAttribute(new Float32Array(count * 3), 3));
    this.alive = Boolean(to?.life);
    // A new set of points starts with nothing pushed.
    this.homes = [position.array as Float32Array, this.geometry.getAttribute("aPositionTo").array as Float32Array];
    this.kinds = [kind.array as Float32Array, this.geometry.getAttribute("aKindTo").array as Float32Array];
    this.push = new BufferAttribute(new Float32Array(count * 3), 3);
    this.push.setUsage(DynamicDrawUsage);
    this.pushSpeed = new Float32Array(count * 2);
    this.geometry.setAttribute("aPush", this.push);
    this.points.geometry = this.geometry;

    this.lensBoxes = [from.lenses, (to ?? from).lenses];
    this.heads = [from.head, (to ?? from).head];
    this.material.uniforms.uFocus.value = from.focus;
    this.material.uniforms.uLoose.value = Math.min(LOOSE_COUNT / from.count, 1);
    this.placeMini();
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

  /** Where the first (0) or second (1) image sits in the canvas, in CSS pixels. */
  setFrame(which: 0 | 1, frame: Frame) {
    this.frames[which] = frame;
    this.material.uniforms.uFrame.value.set([frame.x, frame.y, frame.width, frame.height], which * 4);
    this.placeMini();
    this.invalidate();
  }

  /** The first (0) or second (1) image fades out between these two heights, 0..1 down it. */
  setCut(which: 0 | 1, from: number, to: number) {
    this.material.uniforms.uCut.value.splice(which * 2, 2, from, to);
    this.invalidate();
  }

  /**
   * How the change from the first image to the second is spread over the progress. The first shrinks
   * onto the head of the second while the progress runs from 0 to `shrunk`, and the second forms out of
   * it from `forming` to 1.
   */
  setPace(shrunk: number, forming: number) {
    this.material.uniforms.uSpan.value = [0, shrunk, forming, 1];
    this.invalidate();
  }

  /**
   * How the first (0) or second (1) image breaks into loose dots. With `hideGone`, points that have
   * broken away completely are not drawn in that image, so it ends in a thin scatter and no more.
   */
  setErosion(which: 0 | 1, erosion: Erosion, hideGone = false) {
    this.material.uniforms.uErode.value.set(
      [erosion.from, erosion.to, erosion.bowl, erosion.drift],
      which * 4,
    );
    this.material.uniforms.uGone.value[which] = hideGone ? 1 : 0;
    this.invalidate();
  }

  setTheme(palette: Palette, light: boolean) {
    const { uniforms } = this.material;
    uniforms.uInk.value = palette.ink;
    uniforms.uPeak.value = palette.peak;
    uniforms.uLensInk.value = palette.lensInk;
    uniforms.uViolet.value = palette.violet;
    uniforms.uAccent.value = palette.accent;
    uniforms.uScreen.value = palette.screen;
    uniforms.uLight.value = light ? 1 : 0;
    this.invalidate();
  }

  /** 0 shows the first image, 1 the second. */
  get progress(): number {
    return this.material.uniforms.uProgress.value;
  }

  set progress(value: number) {
    this.material.uniforms.uProgress.value = Math.min(Math.max(value, 0), 1);
    this.invalidate();
  }

  /** 0 is scattered, 1 is settled. */
  get assemble(): number {
    return this.material.uniforms.uAssemble.value;
  }

  set assemble(value: number) {
    const settled = this.assemble >= 1;
    this.material.uniforms.uAssemble.value = Math.min(Math.max(value, 0), 1);
    this.invalidate();
    if (!settled && value >= 1) this.armGlint(between(GLINT_FIRST));
  }

  /**
   * A pointer or a finger, in CSS pixels from the canvas's top left. The dots around it are pushed out
   * into a ring. With `lean` the picture also turns a little toward it.
   */
  pointerAt(x: number, y: number, lean = true) {
    if (lean) {
      const frame = this.shown;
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
      if (this.assemble >= 1) this.armGlint(between(GLINT_EVERY));
    } else {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      window.clearTimeout(this.glintTimer);
    }
  }

  /** Build the shader ahead of the first frame, so the intro does not start with a stall. */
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

  private get shown(): Frame {
    return this.frames[this.progress < 0.5 ? 0 : 1];
  }

  private lean(offset: number): number {
    return Math.min(Math.max(offset, -1), 1) * PARALLAX;
  }

  /** Where the first image ends up when it has shrunk onto the second: the two heads match in place and height. */
  private placeMini() {
    const [first, second] = this.frames;
    const [here, there] = this.heads;
    const scale = (second.height * there[2]) / (first.height * here[2]);
    this.material.uniforms.uMini.value = [
      second.x + there[0] * second.width - here[0] * first.width * scale,
      second.y + there[1] * second.height - here[1] * first.height * scale,
      scale,
    ];
  }

  /** The monitor's light now, 0..1: one slow swell with small quick changes on top, the same on every visit. */
  private pulse(now: number): number {
    const swell = 0.5 + 0.5 * Math.sin((now / PULSE_SECONDS) * 2 * Math.PI);
    const step = now / PULSE_STEP;
    const part = step - Math.floor(step);
    const blend = part * part * (3 - 2 * part);
    const flicker = hash(Math.floor(step), 3) * (1 - blend) + hash(Math.floor(step) + 1, 3) * blend;
    return PULSE_LOW + (1 - PULSE_LOW - PULSE_FLICKER) * swell + PULSE_FLICKER * flicker;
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

    const second = this.progress >= 0.5;
    const home = this.homes[second ? 1 : 0];
    const kind = this.kinds[second ? 1 : 0];
    const frame = this.frames[second ? 1 : 0];
    const out = this.push.array as Float32Array;
    const speed = this.pushSpeed;
    const { x: pointerX, y: pointerY } = this.pointer;
    const { x: leanX, y: leanY } = this.parallax;
    // Between the two images the points are not where either says, so the pointer lets go of them.
    const settled = Math.max(1 - this.progress / PUSH_SETTLED, 1 - (1 - this.progress) / PUSH_SETTLED, 0);
    // His face is much smaller at the desk. The full push there would open a hole the size of an eye.
    const smaller = second ? Math.min(Math.max(Math.sqrt(this.material.uniforms.uMini.value[2]), PUSH_LEAST), 1) : 1;
    const lift = PUSH_OUT * this.ring * settled * smaller * (this.options.push ?? 1);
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
        share = inside * inside * (kind[k] === LENS ? PUSH_LENS : 1);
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
    const leaning = drifting || this.parallax.x !== this.parallaxGoal.x || this.parallax.y !== this.parallaxGoal.y;
    if (!drifting) {
      this.parallax.x = this.parallaxGoal.x;
      this.parallax.y = this.parallaxGoal.y;
    }
    if (leaning) this.options.onLean?.(this.parallax.x, this.parallax.y);

    // After a pause the first frame would count the whole pause as one step, so steps are kept short.
    const pushing = this.stepPush(Math.min(elapsed, 1 / 30));
    if (this.glintStart >= 0 && now - this.glintStart > GLINT_SECONDS) this.glintStart = -1;

    this.render(now);
    // The second image has a light that comes and goes and hands that move, so while any of it shows
    // there is always a next frame.
    this.moving = drifting || pushing || this.glintStart >= 0 || (this.alive && this.progress > 0);
    // Always look once more. An animation on another clock, such as the intro or a scroll, sets its
    // next value before this runs again; stopping here would leave every second one of them undrawn.
    this.schedule();
  };

  private render(now: number) {
    const { uniforms } = this.material;
    uniforms.uParallax.value = [this.parallax.x, this.parallax.y];
    uniforms.uLenses.value = this.lensBoxes[this.progress < 0.5 ? 0 : 1];
    // Kept small so the shader's sines stay exact. It starts over once an hour.
    uniforms.uTime.value = now % 3600;
    uniforms.uPulse.value = this.pulse(now);

    const settled = this.assemble >= 1 && (this.progress === 0 || this.progress === 1);
    if (this.glintStart >= 0 && settled) {
      const t = (now - this.glintStart) / GLINT_SECONDS;
      // The band enters from one side and leaves by the other, brightest in the middle.
      uniforms.uGlint.value = [-1.7 + 3.4 * t, GLINT_WIDTH, Math.sin(Math.PI * Math.min(t, 1))];
    } else {
      uniforms.uGlint.value = [0, GLINT_WIDTH, 0];
    }

    this.renderer.render(this.scene, this.camera);
  }
}
