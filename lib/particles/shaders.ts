import { INTRO_FADE } from "../portrait/pixels.ts";

/*
 * One set of points, as many as the desk scene has, drawn in two ways and everything between.
 *
 * At the start each is a square of the hero's portrait: the size, the place and the colour that
 * components/pixel-portrait.tsx draws it in, to the device pixel, so the one can stand in for the
 * other without a seam. As the page scrolls the square rounds into a dot and rides with the whole
 * picture, which shrinks onto the head of the scene. From there each point leaves for its own place.
 * The scene has many more points than the picture has squares: the others start where a square
 * does, unseen, and come into sight as they near their own places.
 *
 * In the scene every dot is a round disc with an edge one device pixel wide, drawn with plain "over"
 * blending. No glow is added, so gaps between dots stay empty. The points are drawn larger than
 * stored (uDotScale), and on the dark theme their strength goes through tone(), so the lit face
 * reads as bright dots on black. render() in scripts/build_particles.py draws the stills by the same
 * rules, from its LIVE table: a change to the dot scale, the tone curve, the highlight trim or the
 * light of the screen here belongs there too.
 */
export const vertexShader = /* glsl */ `
#define PI 3.141592653589793
// Lens dots already fill their cells almost edge to edge, so they only grow until they touch.
// Any larger and they would run together and blur the eyes.
#define LENS_SCALE 1.05
// How far a point swings off the straight line on its way to its place in the scene, against the length
// of that line. Every point swings the same way round, so a group travels as a ribbon and not as a cloud.
#define BOW 0.1
// Drawn larger, the brightest dots would touch and close up into flat white. They are drawn this much
// smaller, the dimmer ones less and less, so lit skin still shows as dots. They stay the largest.
#define HIGHLIGHT_TRIM 0.08
// Once it has let go, a square is a round dot this share of its cell across. The share grows to the
// second number as the picture shrinks, so the small picture is dots that all but touch and his
// face in it is as bright as the one that forms out of it.
#define DOT 0.6
#define DOT_SMALL 0.95
// The squares on his face draw in first and the farthest from it last, this share of the ride later.
// Each takes this share of its own ride to round into a dot, after a wait of its own of up to this much.
#define LAG 0.1
#define ROUNDING 0.2
#define ROUND_WAIT 0.06
// A point that was not a square is not seen where it starts. It comes into sight over this part of its
// way, and only once it is near its place: from the first distance, in full at the second, as shares
// of the scene's height. So what is seen crossing the page is the squares themselves, a few at a
// time, and the rest of the scene draws in around where they land. All of them in sight from the
// start would cross it as a cloud.
#define SHOW_FROM 0.5
#define SHOW_TO 0.95
#define SHOW_FAR 0.09
#define SHOW_NEAR 0.02
// The light of the monitor's screen on a dot that catches all of it: how far the dot takes the
// light's colour, and how much of the way to full strength it is lifted. Then the same for the thin
// rim of light along an edge that faces the screen, which comes on top. A dot never takes more of
// the colour than LIGHT_MOST, and a fully lit dot is LIGHT_GROW larger.
#define LIGHT_TINT 0.6
#define LIGHT_LIFT 0.3
#define RIM_TINT 0.5
#define RIM_LIFT 0.6
#define LIGHT_MOST 0.85
#define LIGHT_GROW 0.05
// Each square fades in over this share of the hero's intro. When it starts is its own.
#define INTRO_FADE ${INTRO_FADE.toFixed(3)}

uniform vec2 uView;        // canvas size, CSS px
uniform float uRatio;      // device px per CSS px
uniform vec4 uFrame;       // where the scene sits: x, y, width, height, CSS px
uniform float uProgress;   // 0 shows the picture, 1 the scene
uniform vec3 uMini;        // the picture shrunk onto the head of the scene: where the middle of his face is then, CSS px, and its scale
uniform vec4 uSpan;        // progress over which it shrinks: from, to. Then over which the scene forms: from, to
uniform vec2 uCut;         // the scene fades out between two heights, 0..1 down it
uniform float uTime;       // seconds
uniform vec3 uScreen;      // colour of the light from the monitor
uniform float uPulse;      // how strong that light is now, 0..1
uniform float uLight;      // 0 dark theme, 1 light theme
uniform vec2 uParallax;    // CSS px of shift per unit of depth
uniform float uDotScale;   // dot diameter on screen against the stored one
uniform vec3 uInk;
uniform vec3 uPeak;        // colour of the brightest dots on the dark theme
uniform vec3 uLensInk;
uniform vec3 uViolet;
uniform vec4 uLenses;      // box around the lenses of the scene
uniform vec3 uGlint;       // place along the sweep, width, strength
uniform vec3 uSquare;      // the side of a square and of its cell, CSS px, then how far through its intro the picture is
uniform vec3 uFace;        // the middle of his face in the picture, CSS px, and how far the farthest square is from it
uniform vec3 uTone[8];     // the colours of the squares: levels 1 and 2 at rest, then the two under the pointer; then the same four for a square inside the picture's outline
uniform float uParted;     // 0 while the picture is as the hero shows it, 1 once what the hero has behind it has faded and the squares are about to leave

attribute vec4 aLook;      // dot diameter on dark and on light as a share of the scene's height, then strength on each
attribute vec3 aKind;      // kind of dot, then what shape.ts says of it, then how much of the screen's colour it takes on the light theme
attribute vec4 aSeed;
attribute vec3 aPush;      // in the scene: shift away from the pointer x, y in CSS px, then how much brighter, 0..1
attribute vec2 aStage;     // when the point sets off for its place in the scene and when it lands: 0..1 of uSpan.zw
attribute vec4 aLife;      // share of the screen light, share of the typing, place in its rhythm, share of the light's rim
attribute vec4 aFrom;      // the square it starts from: its middle at home in CSS px, its level and 2 more if it lies inside the picture's outline (below 0 if the point is not the square itself), its turn in the intro
attribute vec3 aSquare;    // that square just now: how far the pointer has it from home, CSS px, and 1 if it is in its pointer colour

varying vec4 vColor;
varying vec3 vShape;       // half the side, the radius of the corners, the point size: device px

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

void main() {
  // The scene: where the point belongs, how wide it is in CSS px and how strong, on the current theme.
  vec2 to = uFrame.xy + position.xy * uFrame.zw;
  float isLens = step(0.5, aKind.x);
  float strengthTo = mix(aLook.z, aLook.w, uLight);
  float diameterTo = mix(aLook.x, aLook.y, uLight);
  if (aKind.x < 0.5) {
    // aKind.y is 0 for hair, which may sink but never rise, so it stays a dark shape.
    float toned = tone(strengthTo);
    strengthTo = mix(mix(min(strengthTo, toned), toned, aKind.y), strengthTo, uLight);
    diameterTo *= 1.0 - HIGHLIGHT_TRIM * smoothstep(0.6, 1.0, aLook.z) * (1.0 - uLight);
  }
  strengthTo *= 1.0 - smoothstep(uCut.x, uCut.y, position.y);
  // Dots are drawn larger than stored, all by one factor, so their sizes keep their order.
  diameterTo *= uFrame.w * mix(uDotScale, min(uDotScale, LENS_SCALE), isLens);
  // On the dark theme the strongest dots take the peak colour. Violet cannot get dark enough on a
  // light ground to show the eyes, so it shades toward ink there.
  vec3 colourTo = mix(
    mix(uInk, uPeak, smoothstep(0.5, 1.0, strengthTo) * (1.0 - uLight)),
    mix(uViolet, mix(uViolet, uLensInk, aKind.y), uLight),
    isLens
  );

  // The picture. It travels to the head of the scene as one picture and shrinks onto it on the way:
  // his face first, and the squares further from it a little later, so it draws in toward him like
  // something flowing and still lands whole. No square ever passes another.
  float isSquare = step(0.0, aFrom.z);
  float ride = clamp((uProgress - uSpan.x) / (uSpan.y - uSpan.x), 0.0, 1.0);
  vec2 fromFace = aFrom.xy - uFace.xy;
  float far = clamp(length(fromFace) / uFace.z, 0.0, 1.0);
  float own = clamp((ride - LAG * far) / (1.0 - LAG), 0.0, 1.0);
  float scale = mix(1.0, uMini.z, ease(own));
  vec2 riding = mix(uFace.xy, uMini.xy, ease(ride)) + (fromFace + aSquare.xy) * scale;

  // Then each point leaves that small picture for its own place, at its own time: aStage holds when,
  // set so the head forms first and the rest follows in order.
  float forming = (uProgress - uSpan.z) / (uSpan.w - uSpan.z);
  float way = clamp((forming - aStage.x) / max(aStage.y - aStage.x, 0.001), 0.0, 1.0);
  float m = ease(way);
  vec2 hop = to - riding;
  vec2 at = riding + hop * m + vec2(-hop.y, hop.x) * BOW * sin(m * PI);

  // A square rounds into a dot as it lets go, and is a dot for good once it leaves for the scene.
  // It keeps its own size, colour and strength until then and trades them for those of its place on
  // the way. Any other point has those of its place from the start: as bright as a square, the ones
  // bound for his dark clothes and the thin furniture would cross the page as a bright cloud.
  float kept = isSquare * (1.0 - m);
  float rounding = max(ease(clamp((own - ROUND_WAIT * aSeed.x) / ROUNDING, 0.0, 1.0)), m);
  float dot_ = mix(DOT, DOT_SMALL, ease(own)) * uSquare.y;
  float side = mix(diameterTo, mix(uSquare.x, dot_, rounding) * scale, kept);

  // A square is there from the start, as far as the hero's intro has brought it. Any other point
  // comes into sight as it nears its place.
  float intro = clamp((uSquare.z - aFrom.w * (1.0 - INTRO_FADE)) / INTRO_FADE, 0.0, 1.0);
  float left = length(hop) * (1.0 - m) / uFrame.w;
  float near = 1.0 - smoothstep(SHOW_NEAR, SHOW_FAR, left);
  float seen = mix(isSquare * intro, 1.0, smoothstep(SHOW_FROM, SHOW_TO, way) * near);
  float strength = mix(strengthTo, 1.0, kept) * seen;
  // A square inside the outline has a colour of its own while the hero fills the outline behind it.
  // That filling fades as the page starts to scroll, and the square takes the colour it would have
  // outside the outline, which it keeps on its ride. On the dark theme the two are the same colour.
  float code = abs(aFrom.z);
  float within = step(2.5, code);
  int which = (code - 2.0 * within > 1.5 ? 1 : 0) + (aSquare.z > 0.5 ? 2 : 0);
  vec3 colourFrom = mix(uTone[which], uTone[which + 4], within * (1.0 - uParted));
  vec3 colour = mix(colourTo, colourFrom, kept);

  // Life in the scene, once a point has landed. Hands tap, each finger to its own rhythm, and the
  // light of the screen falls on what faces it and comes and goes: it colours the dots it reaches
  // and, on the dark theme, makes them a little stronger and larger. The lift is a share of what a
  // dot has left to gain, so the dim side of a thing comes up and dots that are bright already stay
  // as they are: his face is tinted, never washed out. Ink on a light ground cannot be made
  // brighter by a light, so there it only colours, and only the things around him: on paper he is
  // drawn in ink alone, with a dark outline.
  float landed = smoothstep(0.9, 1.0, m);
  float tap = pow(max(sin(uTime * (5.0 + 4.0 * aLife.z) + aLife.z * 40.0), 0.0), 8.0);
  at.y += aLife.y * tap * 0.0021 * uFrame.w * landed;
  float lit = aLife.x * uPulse * landed;
  float rim = aLife.w * uPulse * landed;
  float room = (1.0 - strength) * (1.0 - uLight);
  colour = mix(colour, uScreen, min(LIGHT_TINT * lit + RIM_TINT * rim, LIGHT_MOST) * mix(1.0, aKind.z, uLight));
  strength *= 1.0 + (LIGHT_LIFT * lit + RIM_LIFT * rim) * room;
  side *= 1.0 + LIGHT_GROW * lit * room;

  // A band of light crosses the lenses now and then. It only touches lens dots.
  float sweep = dot((position.xy - uLenses.xy) / uLenses.zw, vec2(0.83, -0.55));
  float off = (sweep - uGlint.x) / uGlint.y;
  float band = exp(-off * off) * uGlint.z * isLens * landed;
  colour = mix(colour, mix(vec3(1.0), uViolet, 0.3 + 0.7 * uLight), band * 0.7);

  // The scene turns a little toward the pointer. The picture, which is flat, does not.
  at += uParallax * position.z * m;

  // Pointer, in the scene: field.ts works out how far each dot is pushed away from it. The dots nearest
  // to it, around the clear middle, are a little brighter and larger, so the opening shows as a ring.
  at += aPush.xy;
  strength = min(strength * (1.0 + 0.45 * aPush.z), 1.0);
  side *= 1.0 + 0.1 * aPush.z;

  float half_ = 0.5 * side * uRatio;
  if (strength < 0.004 || half_ <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vColor = vec4(0.0);
    vShape = vec3(0.0, 0.0, 1.0);
    return;
  }

  // The one pixel edge adds area to a disc, which matters under a pixel wide. This gives each dot
  // the light of its true area. A square on whole pixels has no such edge.
  float drawn = PI / 3.0 * (pow(half_ + 0.5, 3.0) - pow(max(half_ - 0.5, 0.0), 3.0));
  strength *= mix(1.0, min(PI * half_ * half_ / drawn, 1.0), rounding);

  float size = 2.0 * half_ + 2.0;
  vColor = vec4(colour, strength);
  vShape = vec3(half_, rounding * half_, size);
  gl_PointSize = size;
  gl_Position = vec4(at / uView * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}
`;

export const fragmentShader = /* glsl */ `
varying vec4 vColor;
varying vec3 vShape;

void main() {
  // How far this pixel is outside the shape, in device pixels: a box with rounded corners, which is a
  // square at one end and a disc at the other. The edge is a smooth step one pixel wide, centred on
  // the outline. So a square that lies on whole pixels fills them exactly and nothing else, and
  // anything on the move or round has a clean, soft edge.
  vec2 p = (gl_PointCoord - 0.5) * vShape.z;
  vec2 q = abs(p) - (vShape.x - vShape.y);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - vShape.y;
  float a = (1.0 - smoothstep(-0.5, 0.5, d)) * vColor.a;
  // The canvas holds premultiplied colour.
  gl_FragColor = vec4(vColor.rgb * a, a);
}
`;
