/** Share of the intro each single point takes to arrive. The rest is the stagger between points. */
export const ARRIVE_WINDOW = 0.5;

/*
 * Every dot is a round disc with an edge one device pixel wide, drawn with plain "over" blending.
 * No glow is added, so gaps between dots stay empty.
 *
 * The points are drawn larger than stored (uDotScale), and on the dark theme their strength goes
 * through tone(), so the lit face reads as bright dots on black. render() in
 * scripts/build_particles.py draws the stills by the same rules, from its LIVE table: a change to
 * the dot scale, the tone curve or the highlight trim here belongs there too.
 */
export const vertexShader = /* glsl */ `
#define PI 3.141592653589793
// Share of the dots that turn red as they fall away. A very few, and only where the image breaks up.
#define RED_SHARE 0.06
// Lens dots already fill their cells almost edge to edge, so they only grow until they touch.
// Any larger and they would run together and blur the eyes.
#define LENS_SCALE 1.05
// How far a point swings off the straight line on its way to the second image, against the length of
// that line. Every point swings the same way round, so a group travels as a ribbon and not as a cloud.
#define BOW 0.1
// How long a point takes to go out of sight at the turn, as a share of the time the second image takes to form.
#define TURN_FADE 0.03
// Drawn larger, the brightest dots would touch and close up into flat white. They are drawn this much
// smaller, the dimmer ones less and less, so lit skin still shows as dots. They stay the largest.
#define HIGHLIGHT_TRIM 0.08

uniform vec2 uView;        // canvas size, CSS px
uniform float uRatio;      // device px per CSS px
uniform vec4 uFrame[2];    // where each image sits: x, y, width, height, CSS px
uniform vec4 uErode[2];    // how each image breaks up: from, to, bowl, drift
uniform float uProgress;   // 0 shows the first image, 1 the second
uniform vec3 uMini;        // the first image shrunk onto the head of the second: its corner in CSS px, then its scale
uniform vec4 uSpan;        // progress over which it shrinks: from, to. Then over which the second forms: from, to
uniform vec4 uCut;         // each image fades out between two heights, 0..1 down it: from, to, from, to
uniform vec2 uGone;        // per image, 1: a point that has broken away completely is not drawn in it
uniform float uTime;       // seconds
uniform vec3 uScreen;      // colour of the light from the monitor
uniform float uPulse;      // how strong that light is now, 0..1
uniform float uAssemble;   // 0 scattered, 1 settled
uniform float uLight;      // 0 dark theme, 1 light theme
uniform vec2 uParallax;    // CSS px of shift per unit of depth
uniform vec2 uFocus;       // where assembly starts, 0..1 of the image
uniform float uDotScale;   // dot diameter on screen against the stored one
uniform float uLoose;      // share of the dots that fall as specks when they come loose. The rest just go out
uniform vec3 uInk;
uniform vec3 uPeak;        // colour of the brightest dots on the dark theme
uniform vec3 uLensInk;
uniform vec3 uViolet;
uniform vec3 uAccent;
uniform vec4 uLenses;      // box around the lenses of the image on show
uniform vec3 uGlint;       // place along the sweep, width, strength

attribute vec3 aPositionTo;
attribute vec4 aLook;
attribute vec4 aLookTo;
attribute vec3 aKind;
attribute vec3 aKindTo;
attribute vec4 aSeed;
attribute vec3 aPush;      // shift away from the pointer x, y in CSS px, then how much brighter, 0..1
attribute vec3 aStage;     // when the point sets off for the second image, when it lands and, if above 0, when it goes out of sight: 0..1 of uSpan.zw
attribute vec3 aLife;      // second image: share of the screen light, share of the typing, place in its rhythm

varying vec4 vColor;
varying vec3 vDisc;        // radius, edge width, point size: device px

// Position in CSS px, then how far the point has broken away from its image (0 none, 1 gone).
vec3 rest(vec3 p, vec3 kind, vec4 frame, vec4 erode) {
  float side = p.x - 0.5;
  // Only points marked as loose break away. The rest hold their place.
  float e = smoothstep(erode.x, erode.y, p.y + erode.z * side * side) * kind.z;
  // Loose dots fall and draw in toward the middle, like sand in a funnel: most a short way, a few far.
  float far = e * e * (0.06 + 0.94 * aSeed.z * aSeed.z);
  float sway = sin(p.x * 26.0 + aSeed.y * 6.283) * 0.14 + (aSeed.x - 0.5) * 0.22;
  vec2 fall = vec2(sway - side * 3.6, 1.0) * far * erode.w * frame.w;
  return vec3(frame.xy + p.xy * frame.zw + fall, e);
}

// Print contrast for the dark theme. Strengths above the middle rise toward full, those below sink,
// so lit skin goes near white while shadow stays dark.
float tone(float s) {
  float low = 2.0 * s * s;
  float high = 1.0 - 2.0 * (1.0 - s) * (1.0 - s);
  return s < 0.5 ? low : high;
}

float ease(float t) {
  return t * t * (3.0 - 2.0 * t);
}

// Diameter in CSS px and strength of a point in one image on the current theme. The image is cut off
// between the two heights in cut, and y is how far down it the point sits. Where gone is 1, so is a
// point that has broken away completely.
vec2 look(vec4 l, vec3 kind, float e, float height, float y, vec2 cut, float gone) {
  float strength = mix(l.z, l.w, uLight);
  if (kind.x < 0.5) {
    // kind.y is 0 for hair, which may sink but never rise, so it stays a dark shape.
    float toned = tone(strength);
    strength = mix(mix(min(strength, toned), toned, kind.y), strength, uLight);
  }
  // A red dot is drawn at full strength, unless the point is not seen at all on this theme.
  if (kind.x > 1.5 && strength > 0.0) strength = max(strength, 0.9);
  // A fine picture holds many more dots than should fall. Only a share of them do, picked by a number
  // of the dot's own. The others go out as they come loose, so what falls stays a thin scatter.
  float falls = step(fract(aSeed.z * 61.0 + aSeed.w * 17.0), uLoose);
  strength *= 1.0 - (1.0 - falls) * smoothstep(0.0, 0.35, e);
  // Dots that have come loose keep a little light on the dark theme, so cloth goes out in dim specks.
  // The few that turn red stay bright enough to show against the glow.
  float lit = mix(0.26, 0.8, step(aSeed.y, RED_SHARE));
  strength = mix(strength, max(strength, lit * step(0.004, strength)), smoothstep(0.1, 0.6, e) * (1.0 - uLight));
  strength *= 1.0 - smoothstep(0.3, 1.0, e * (0.5 + aSeed.w));
  // On the dark theme cloth is drawn in specks too small to follow once loose, so those grow a little.
  float diameter = mix(l.x, l.y, uLight);
  if (kind.x < 0.5) diameter *= 1.0 - HIGHLIGHT_TRIM * smoothstep(0.6, 1.0, l.z) * (1.0 - uLight);
  diameter = mix(diameter, max(diameter, 0.0042), smoothstep(0.1, 0.6, e) * (1.0 - uLight));
  // The further a loose dot has fallen, the smaller it is.
  float shown = (1.0 - smoothstep(cut.x, cut.y, y)) * (1.0 - gone * step(1.0, e));
  return vec2(diameter * height * (1.0 - 0.5 * e * aSeed.z), strength * shown);
}

// e is how far the point has broken away. A very few of the dots that fall catch the red light behind.
// On the dark theme the strongest dots take the peak colour.
vec3 tint(vec3 kind, float e, float strength) {
  if (kind.x < 0.5) {
    vec3 ink = mix(uInk, uPeak, smoothstep(0.5, 1.0, strength) * (1.0 - uLight));
    return mix(ink, uAccent, smoothstep(0.2, 0.75, e) * step(aSeed.y, RED_SHARE));
  }
  if (kind.x > 1.5) return uAccent;
  // Violet cannot get dark enough on a light ground to show the eyes, so it shades toward ink there.
  return mix(uViolet, mix(uViolet, uLensInk, kind.y), uLight);
}

void main() {
  vec3 from = rest(position, aKind, uFrame[0], uErode[0]);
  vec3 to = rest(aPositionTo, aKindTo, uFrame[1], uErode[1]);
  vec2 lookFrom = look(aLook, aKind, from.z, uFrame[0].w, position.y, uCut.xy, uGone.x);
  vec2 lookTo = look(aLookTo, aKindTo, to.z, uFrame[1].w, aPositionTo.y, uCut.zw, uGone.y);

  // The first image turns into the second in two moves. First all of it shrinks, as one picture, onto
  // the head of the second. Then each point leaves that small picture for its own place, at its own
  // time: aStage holds when, set so the head forms first and the rest follows in order.
  float shrink = ease(clamp((uProgress - uSpan.x) / (uSpan.y - uSpan.x), 0.0, 1.0));
  float forming = (uProgress - uSpan.z) / (uSpan.w - uSpan.z);
  float way = clamp((forming - aStage.x) / max(aStage.y - aStage.x, 0.001), 0.0, 1.0);
  float m = ease(way);

  vec2 riding = mix(from.xy, uMini.xy + (from.xy - uFrame[0].xy) * uMini.z, shrink);
  vec2 hop = to.xy - riding;
  vec2 at = riding + hop * m + vec2(-hop.y, hop.x) * BOW * sin(m * PI);
  float depth = mix(position.z, aPositionTo.z, m);
  float diameter = mix(lookFrom.x * mix(1.0, uMini.z, shrink), lookTo.x, m);
  float strength = mix(lookFrom.y, lookTo.y, m);
  // Red belongs to the glow the first image stands in. A dot that leaves with it goes back to plain ink.
  vec3 colourFrom = tint(aKind, from.z, lookFrom.y);
  if (aKind.x < 0.5 || aKind.x > 1.5) colourFrom = mix(colourFrom, tint(vec3(0.0, aKind.yz), 0.0, lookFrom.y), shrink);
  vec3 colour = mix(colourFrom, tint(aKindTo, to.z, lookTo.y), m);
  // A point that leaves the head for somewhere else goes out of sight as the head turns, and comes
  // back on its way in. So the new head is never seen through what is left of the old one.
  float unseen = step(0.001, aStage.z) * smoothstep(aStage.z, aStage.z + TURN_FADE, forming);
  strength *= 1.0 - unseen * (1.0 - smoothstep(0.3, 0.75, way));

  // Dots are drawn larger than stored, all by one factor, so their sizes keep their order.
  vec3 kind = m < 0.5 ? aKind : aKindTo;
  float isLens = step(0.5, kind.x) * step(kind.x, 1.5);
  diameter *= mix(uDotScale, min(uDotScale, LENS_SCALE), isLens);

  // Life in the second image, once a point has landed. Hands tap, each finger to its own rhythm, and
  // the light of the screen falls on what faces it and comes and goes. Dark theme only: on a light
  // ground there is no dark for a light to show against.
  float landed = smoothstep(0.9, 1.0, m);
  float tap = pow(max(sin(uTime * (5.0 + 4.0 * aLife.z) + aLife.z * 40.0), 0.0), 8.0);
  at.y += aLife.y * tap * 0.0021 * uFrame[1].w * landed;
  float lit = aLife.x * uPulse * landed * (1.0 - uLight);
  colour = mix(colour, uScreen, lit * 0.6);
  strength = min(strength * (1.0 + 0.3 * lit), 1.0);
  diameter *= 1.0 + 0.05 * lit;

  // A band of light crosses the lenses now and then. It only touches lens dots.
  vec2 here = m < 0.5 ? position.xy : aPositionTo.xy;
  float sweep = dot((here - uLenses.xy) / uLenses.zw, vec2(0.83, -0.55));
  float off = (sweep - uGlint.x) / uGlint.y;
  float band = exp(-off * off) * uGlint.z * isLens;
  colour = mix(colour, mix(vec3(1.0), uViolet, 0.3 + 0.7 * uLight), band * 0.7);

  // Assembly: points near the eyes land first, the rest follow outward.
  float far = clamp(distance(position.xy, uFocus) * 1.5, 0.0, 1.0);
  float begin = (1.0 - ${ARRIVE_WINDOW.toFixed(2)}) * (0.8 * far + 0.2 * aSeed.w);
  float t = clamp((uAssemble - begin) / ${ARRIVE_WINDOW.toFixed(2)}, 0.0, 1.0);
  float arrive = 1.0 - pow(1.0 - t, 4.0);
  float away = 1.0 - arrive;
  // They start as dust all around, gather into a loose, turned copy of the picture, and wind in around
  // the eyes, all turning the same way. Out of focus at first, sharp as they land.
  vec2 eyes = uFrame[0].xy + uFocus * uFrame[0].zw;
  vec2 arm = at - mix(eyes, uMini.xy + (eyes - uFrame[0].xy) * uMini.z, shrink);
  float turn = away * (1.0 + 0.6 * aSeed.x);
  vec2 wound = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * arm * (1.0 + 0.8 * away) - arm;
  float angle = aSeed.x * 2.0 * PI;
  vec2 scatter = vec2(cos(angle), sin(angle) * 0.8) * (0.1 + 0.9 * aSeed.y) * length(uView) * 0.4 * away * away;
  at += wound + scatter;
  float dust = smoothstep(0.0, 0.12, uAssemble) * 0.4;
  strength *= mix(dust, 1.0, smoothstep(0.0, 0.7, arrive));

  at += uParallax * depth;

  // Pointer: field.ts works out how far each dot is pushed away from it. The dots nearest to it, around
  // the clear middle, are a little brighter and larger, so the opening shows as a ring.
  at += aPush.xy * arrive;
  float rim = aPush.z * arrive;
  strength = min(strength * (1.0 + 0.45 * rim), 1.0);
  diameter *= 1.0 + 0.1 * rim;

  float radius = 0.5 * diameter * uRatio;
  if (strength < 0.004 || radius <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vColor = vec4(0.0);
    vDisc = vec3(0.0, 1.0, 0.0);
    return;
  }

  // The one pixel edge adds area to a disc, which matters under a pixel wide.
  // This gives each dot the light of its true area.
  float drawn = PI / 3.0 * (pow(radius + 0.5, 3.0) - pow(max(radius - 0.5, 0.0), 3.0));
  strength *= min(PI * radius * radius / drawn, 1.0);

  // Out of focus: a wider, softer, fainter disc carrying the same light.
  float spread = 1.0 + 2.4 * away;
  float edge = 1.0 + radius * 2.6 * away;
  radius *= spread;
  strength /= spread * spread;

  float size = 2.0 * radius + edge + 1.0;
  vColor = vec4(colour, strength);
  vDisc = vec3(radius, edge, size);
  gl_PointSize = size;
  gl_Position = vec4(at / uView * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}
`;

export const fragmentShader = /* glsl */ `
varying vec4 vColor;
varying vec3 vDisc;

void main() {
  // Distance from the dot's centre in device pixels. The edge is a smooth step one pixel wide when
  // the dot is in focus, so every dot is a round, sharp disc.
  float d = length(gl_PointCoord - 0.5) * vDisc.z;
  float a = (1.0 - smoothstep(vDisc.x - 0.5 * vDisc.y, vDisc.x + 0.5 * vDisc.y, d)) * vColor.a;
  // The canvas holds premultiplied colour.
  gl_FragColor = vec4(vColor.rgb * a, a);
}
`;
