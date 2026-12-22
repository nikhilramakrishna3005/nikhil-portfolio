import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  NormalBlending,
  Points,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
} from "three";
import { fragmentShader, TRAIL, TRAIL_LIFE, vertexShader } from "./shaders";
import { hash, noErosion, type Erosion, type Frame, type Shape } from "./shape";

export type RGB = [number, number, number];

/** Colours as 0..1 sRGB. `lensInk` is the light theme's ink, which lens dots shade toward on that theme. */
export type Palette = { ink: RGB; lensInk: RGB; violet: RGB; accent: RGB };

export type FieldOptions = {
  /** Called once if the GPU context is lost or the shader cannot be built. */
  onFail: () => void;
  /** Called when the depth shift changes, with the shift of the nearest points in CSS pixels. */
  onLean?: (x: number, y: number) => void;
};

/** Shift of the nearest points when the pointer is at the edge of the image, as a share of its height. */
const PARALLAX = 0.011;
const PARALLAX_EASE = 0.16;
/** Reach of the pointer, as a share of the image height. */
const PUSH_RADIUS = 0.12;
/** Pointer travel between two samples, as a share of the image height. */
const PUSH_STEP = 0.018;
/** A sample counts this many steps of travel at most, however fast the pointer moves. */
const PUSH_STEPS = 2;
/**
 * Outward push per unit of travel. With the limits above, one sample pushes by 0.018 of the image
 * height at most. Samples add up, and at their most they spread the dots under the pointer to a
 * little over half their usual density. So the picture thins there and closes again; no hole opens.
 */
const PUSH_OUT = 0.5;
/** Seconds between two samples at least, so the samples the shader holds always cover a sample's whole life. */
const PUSH_GAP = 0.05;
/** A tap pushes outward by this share of the image height. */
const TAP = 0.035;
const GLINT_SECONDS = 0.9;
const GLINT_WIDTH = 0.16;
const GLINT_FIRST = [700, 1300];
const GLINT_EVERY = [6500, 12000];

type Sample = { x: number; y: number; born: number; radius: number; out: number };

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
  private trail: Sample[] = [];
  private trailAt = new Float32Array(TRAIL * 4);
  private trailPush = new Float32Array(TRAIL);
  private parallax = { x: 0, y: 0 };
  private parallaxGoal = { x: 0, y: 0 };
  private pointer: { x: number; y: number; time: number } | null = null;
  private travel = 0;
  private sampled = 0;

  private zero = seconds();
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
        uAssemble: { value: 0 },
        uLight: { value: 0 },
        uTime: { value: 0 },
        uParallax: { value: [0, 0] },
        uFocus: { value: [0.5, 0.5] },
        uInk: { value: [1, 1, 1] },
        uLensInk: { value: [0, 0, 0] },
        uViolet: { value: [1, 1, 1] },
        uAccent: { value: [1, 1, 1] },
        uLenses: { value: [0.5, 0.5, 0.5, 0.5] },
        uGlint: { value: [0, GLINT_WIDTH, 0] },
        uTrailCount: { value: 0 },
        uTrail: { value: this.trailAt },
        uTrailPush: { value: this.trailPush },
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
    this.points.geometry = this.geometry;

    this.lensBoxes = [from.lenses, (to ?? from).lenses];
    this.material.uniforms.uFocus.value = [from.lenses[0], from.lenses[1]];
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
    this.invalidate();
  }

  setErosion(which: 0 | 1, erosion: Erosion) {
    this.material.uniforms.uErode.value.set(
      [erosion.from, erosion.to, erosion.bowl, erosion.drift],
      which * 4,
    );
    this.invalidate();
  }

  setTheme(palette: Palette, light: boolean) {
    const { uniforms } = this.material;
    uniforms.uInk.value = palette.ink;
    uniforms.uLensInk.value = palette.lensInk;
    uniforms.uViolet.value = palette.violet;
    uniforms.uAccent.value = palette.accent;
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

  /** The pointer, in CSS pixels from the canvas's top left. */
  pointerAt(x: number, y: number) {
    const frame = this.shown;
    const now = seconds();
    this.parallaxGoal.x = this.lean((x - (frame.x + frame.width / 2)) / frame.height) * frame.height;
    this.parallaxGoal.y = this.lean((y - (frame.y + frame.height * 0.45)) / frame.height) * frame.height;

    const last = this.pointer;
    // After a pause the pointer starts a new stroke, so a jump across the screen is not a push.
    if (last && now - last.time < 0.2) {
      this.travel += Math.hypot(x - last.x, y - last.y);
      const step = PUSH_STEP * frame.height;
      if (this.travel >= step && now - this.sampled >= PUSH_GAP) {
        this.addSample(x, y, Math.min(this.travel, step * PUSH_STEPS) * PUSH_OUT);
        this.travel = 0;
        this.sampled = now;
      }
    } else {
      this.travel = 0;
    }
    this.pointer = { x, y, time: now };
    this.invalidate();
  }

  /** The pointer has left the page. */
  pointerAway() {
    this.pointer = null;
    this.parallaxGoal.x = 0;
    this.parallaxGoal.y = 0;
    this.invalidate();
  }

  /** A tap: one push outward from a point. */
  pulse(x: number, y: number) {
    this.addSample(x, y, TAP * this.shown.height);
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

  private addSample(x: number, y: number, out: number) {
    if (this.trail.length === TRAIL) this.trail.shift();
    this.trail.push({ x, y, born: seconds(), radius: PUSH_RADIUS * this.shown.height, out });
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

    while (this.trail.length && now - this.trail[0].born > TRAIL_LIFE) this.trail.shift();
    if (this.glintStart >= 0 && now - this.glintStart > GLINT_SECONDS) this.glintStart = -1;

    this.render(now);
    this.moving = drifting || this.trail.length > 0 || this.glintStart >= 0;
    // Always look once more. An animation on another clock, such as the intro or a scroll, sets its
    // next value before this runs again; stopping here would leave every second one of them undrawn.
    this.schedule();
  };

  private render(now: number) {
    const { uniforms } = this.material;
    uniforms.uTime.value = now - this.zero;
    uniforms.uParallax.value = [this.parallax.x, this.parallax.y];
    uniforms.uLenses.value = this.lensBoxes[this.progress < 0.5 ? 0 : 1];

    const settled = this.assemble >= 1 && (this.progress === 0 || this.progress === 1);
    if (this.glintStart >= 0 && settled) {
      const t = (now - this.glintStart) / GLINT_SECONDS;
      // The band enters from one side and leaves by the other, brightest in the middle.
      uniforms.uGlint.value = [-1.7 + 3.4 * t, GLINT_WIDTH, Math.sin(Math.PI * Math.min(t, 1))];
    } else {
      uniforms.uGlint.value = [0, GLINT_WIDTH, 0];
    }

    uniforms.uTrailCount.value = this.trail.length;
    this.trail.forEach((sample, i) => {
      this.trailAt.set([sample.x, sample.y, sample.born - this.zero, sample.radius], i * 4);
      this.trailPush[i] = sample.out;
    });

    this.renderer.render(this.scene, this.camera);
  }
}
