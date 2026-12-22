/** How many pointer samples the shader can react to at once. */
export const TRAIL = 28;
/** Seconds until a pointer sample has no visible effect left. */
export const TRAIL_LIFE = 1.25;
/** Share of the intro each single point takes to arrive. The rest is the stagger between points. */
export const ARRIVE_WINDOW = 0.5;

/*
 * Every dot is a hard disc with a one pixel edge, drawn with plain "over" blending.
 * This is the same drawing as render() in scripts/build_particles.py, so the settled
 * picture matches the stills. No glow is added, so gaps between dots stay empty.
 */
export const vertexShader = /* glsl */ `
#define TRAIL ${TRAIL}
#define PI 3.141592653589793
// Share of the dots that turn red as they fall away. A very few, and only where the image breaks up.
#define RED_SHARE 0.06

uniform vec2 uView;        // canvas size, CSS px
uniform float uRatio;      // device px per CSS px
uniform vec4 uFrame[2];    // where each image sits: x, y, width, height, CSS px
uniform vec4 uErode[2];    // how each image breaks up: from, to, bowl, drift
uniform float uProgress;   // 0 shows the first image, 1 the second
uniform float uAssemble;   // 0 scattered, 1 settled
uniform float uLight;      // 0 dark theme, 1 light theme
uniform float uTime;
uniform vec2 uParallax;    // CSS px of shift per unit of depth
uniform vec2 uFocus;       // where assembly starts, 0..1 of the image
uniform vec3 uInk;
uniform vec3 uLensInk;
uniform vec3 uViolet;
uniform vec3 uAccent;
uniform vec4 uLenses;      // box around the lenses of the image on show
uniform vec3 uGlint;       // place along the sweep, width, strength
uniform int uTrailCount;
uniform vec4 uTrail[TRAIL];      // x, y, time of birth, radius
uniform float uTrailPush[TRAIL]; // push outward, CSS px

attribute vec3 aPositionTo;
attribute vec4 aLook;
attribute vec4 aLookTo;
attribute vec3 aKind;
attribute vec3 aKindTo;
attribute vec4 aSeed;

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

// Diameter in CSS px and strength of a point in one image on the current theme.
vec2 look(vec4 l, vec3 kind, float e, float height) {
  float strength = mix(l.z, l.w, uLight);
  // A red dot is drawn at full strength, unless the point is not seen at all on this theme.
  if (kind.x > 1.5 && strength > 0.0) strength = max(strength, 0.9);
  // Dots that have come loose keep a little light on the dark theme, so cloth goes out in dim specks.
  // The few that turn red stay bright enough to show against the glow.
  float lit = mix(0.26, 0.8, step(aSeed.y, RED_SHARE));
  strength = mix(strength, max(strength, lit * step(0.004, strength)), smoothstep(0.1, 0.6, e) * (1.0 - uLight));
  strength *= 1.0 - smoothstep(0.3, 1.0, e * (0.5 + aSeed.w));
  // On the dark theme cloth is drawn in specks too small to follow once loose, so those grow a little.
  float diameter = mix(l.x, l.y, uLight);
  diameter = mix(diameter, max(diameter, 0.0042), smoothstep(0.1, 0.6, e) * (1.0 - uLight));
  // The further a loose dot has fallen, the smaller it is.
  return vec2(diameter * height * (1.0 - 0.5 * e * aSeed.z), strength);
}

// e is how far the point has broken away. A very few of the dots that fall catch the red light behind.
vec3 tint(vec3 kind, float e) {
  if (kind.x < 0.5) return mix(uInk, uAccent, smoothstep(0.2, 0.75, e) * step(aSeed.y, RED_SHARE));
  if (kind.x > 1.5) return uAccent;
  // Violet cannot get dark enough on a light ground to show the eyes, so it shades toward ink there.
  return mix(uViolet, mix(uViolet, uLensInk, kind.y), uLight);
}

void main() {
  // Each point leaves for the second image a little earlier or later than its neighbours.
  float m = smoothstep(0.0, 1.0, clamp(uProgress * 1.4 - aSeed.z * 0.4, 0.0, 1.0));

  vec3 from = rest(position, aKind, uFrame[0], uErode[0]);
  vec3 to = rest(aPositionTo, aKindTo, uFrame[1], uErode[1]);
  vec2 lookFrom = look(aLook, aKind, from.z, uFrame[0].w);
  vec2 lookTo = look(aLookTo, aKindTo, to.z, uFrame[1].w);

  vec2 at = mix(from.xy, to.xy, m);
  float depth = mix(position.z, aPositionTo.z, m);
  float diameter = mix(lookFrom.x, lookTo.x, m);
  float strength = mix(lookFrom.y, lookTo.y, m);
  vec3 colour = mix(tint(aKind, from.z), tint(aKindTo, to.z), m);
  float height = mix(uFrame[0].w, uFrame[1].w, m);

  // Between the two images the points bow outward, so the move reads as a flight and not a slide.
  at += (aSeed.xy - 0.5) * sin(m * PI) * 0.16 * height;

  // A band of light crosses the lenses now and then. It only touches lens dots.
  vec3 kind = uProgress < 0.5 ? aKind : aKindTo;
  vec2 here = uProgress < 0.5 ? position.xy : aPositionTo.xy;
  float isLens = step(0.5, kind.x) * step(kind.x, 1.5);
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
  vec2 arm = at - (uFrame[0].xy + uFocus * uFrame[0].zw);
  float turn = away * (1.0 + 0.6 * aSeed.x);
  vec2 wound = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * arm * (1.0 + 0.8 * away) - arm;
  float angle = aSeed.x * 2.0 * PI;
  vec2 scatter = vec2(cos(angle), sin(angle) * 0.8) * (0.1 + 0.9 * aSeed.y) * length(uView) * 0.4 * away * away;
  at += wound + scatter;
  float dust = smoothstep(0.0, 0.12, uAssemble) * 0.4;
  strength *= mix(dust, 1.0, smoothstep(0.0, 0.7, arrive));

  at += uParallax * depth;

  // Pointer: each sample nudges nearby points outward, and they swing back like a damped spring.
  vec2 push = vec2(0.0);
  for (int i = 0; i < TRAIL; i++) {
    if (i >= uTrailCount) break;
    vec4 s = uTrail[i];
    vec2 gap = at - s.xy;
    float d2 = dot(gap, gap) / (s.w * s.w);
    if (d2 < 1.0) {
      float age = uTime - s.z;
      float fall = (1.0 - d2) * (1.0 - d2);
      float spring = exp(-4.6 * age) * sin(8.0 * age);
      // The push is zero at the sample itself and grows with distance from it, so the dots under the
      // pointer spread apart evenly and none of them leaves. field.ts keeps the spread small.
      push += gap / s.w * uTrailPush[i] * fall * spring;
    }
  }
  float reach = length(push);
  float limit = 0.011 * height;
  at += push * (limit / max(reach, limit)) * arrive;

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
  float d = length(gl_PointCoord - 0.5) * vDisc.z;
  float a = clamp((vDisc.x - d) / vDisc.y + 0.5, 0.0, 1.0) * vColor.a;
  // The canvas holds premultiplied colour.
  gl_FragColor = vec4(vColor.rgb * a, a);
}
`;
