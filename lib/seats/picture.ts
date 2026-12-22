import { takenBy, type Outcome, type Tally } from "./simulate";

/**
 * Draws one outcome of the seats simulation on a canvas: a crowd, a queue at a gate, a block of
 * seats. On a canvas wider than tall they follow one another from left to right, on a taller one
 * from the top down. The queue's places are marked even while nobody stands in them, as the seats
 * are, so no part of the picture is ever blank. The simulation says who arrives when and who gets which seat. This file only
 * decides where each dot is at a given moment, and paints it.
 *
 * Where a dot is depends on the time alone, never on the frame before. So a run can be shown at its
 * start, at its end or anywhere between without playing it, and it looks the same at any frame rate.
 *
 * The dots follow the portrait's rules: round discs with a crisp edge, no glow, strength as opacity.
 * Nothing is drawn unless something changed: a run that is playing draws each frame, everything
 * else draws once.
 */

export type Phase = "open" | "window" | "drawing" | "entering" | "sold";

export type Colours = { people: string; bots: string };

export type Point = { x: number; y: number };

/**
 * Where the four labels on the picture belong, in CSS px from its top left corner. A label stands
 * over its point, centred on it. Only the gate's differs where the picture runs down: there it
 * starts at its point, at the picture's edge and level with the gate, whose line begins after it.
 */
export type Marks = { flow: "across" | "down"; crowd: Point; queue: Point; gate: Point; seats: Point };

type Options = {
  onPhase: (phase: Phase) => void;
  onTally: (tally: Tally) => void;
  onEnd: (outcome: Outcome) => void;
  onMarks: (marks: Marks) => void;
};

/*
 * What the viewer sees happens a little after the simulation's own times: a dot sets off when the
 * simulation says it arrives, and is in the line one flight later. Everything at the gate is shown
 * that much later too, so the order of events is the simulation's own.
 *
 * One thing is added to what the simulation has. Once the last seat is taken and the door has shut,
 * those left without a seat go back to where they stood, and whoever had not set off yet stays
 * there. So a finished run shows the crowd again, dimmed, beside the full seats, and no part of
 * the picture is left empty. By then every seat is taken, so it changes nothing that is counted.
 */
/** Ms for a dot to cross from the crowd to the line. */
const REACH = 380;
/**
 * The way back. Those without a seat set off within BREAK_UP ms of the door shutting, not all at
 * once, and each takes RETURN ms. The run goes on for REST ms after the last of them is back.
 */
const BREAK_UP = 320;
const RETURN = 560;
const REST = 260;
/** Ms for those left without a seat to dim, and for the gate's door to open or shut. */
const DIM_TAKES = 400;
const DOOR_TAKES = 180;
/** The draw is shown as the line re-ordering itself over this share of the time the draw takes. */
const SHUFFLE_SHARE = 0.85;

/** How far a dot swings off the straight line on its way to the line. The portrait's dots do the same. */
const BOW = 0.1;
/** Strength of those left without a seat, of a seat's ring, of the gate, of an empty place in the queue and of the draw's timer. */
const DIM = 0.25;
const DIM_BOT = 0.3;
const SEAT = 0.46;
const FIXTURE = 0.6;
const PLACE = 0.2;
const TIMER = 0.85;

/*
 * The picture is laid out in units of one dot spacing, along the way the dots go and across it.
 * These are its sizes in that unit.
 */
/** A dot's radius, and the largest spacing in CSS px, so wide screens get room and not fat dots. */
const DOT = 0.2;
const MAX_UNIT = 28;
/** A seat is a ring a dot sits in. Seats are this far apart, middle to middle. */
const SEAT_PITCH = 2.5;
const SEAT_RING = 0.5;
/** Least room between the crowd and the line, and from the gate back to the line. */
const GAP_CROWD = 2.5;
const GAP_GATE = 1.8;
/** From the line's side to the draw's timer. */
const TIMER_ROOM = 1.3;
/** The timer's dots against the contenders' own, small enough not to be taken for them. */
const TIMER_DOT = 0.55;
/**
 * How the parts are shaped for each way the picture can run.
 * abreast: how many stand side by side in the line.
 * deep: how many seats lie one behind the other, counted from the gate.
 * stretch: the crowd is a disc, made this much wider across the flow and as much shorter along it,
 *   so it takes less of the picture's length and leaves more for the line, the gate and the seats.
 * gapSeats: from the gate to the first seats, on top of any room for a label there.
 */
const SHAPES = {
  across: { abreast: 20, deep: 5, stretch: 1.2, gapSeats: 2 },
  down: { abreast: 29, deep: 4, stretch: 1.5, gapSeats: 0.6 },
};
/*
 * Room for the labels, in CSS px. They are text on the page, set in app/globals.css as .seats-zone.
 * A label over a part needs a band this tall. Beside the gate's line, "Gate" needs this much.
 */
const LABEL_BAND = 28;
const LABEL_BESIDE = 46;
/** The golden angle: dots placed by it fill a disc evenly, with no rows to be seen. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
const ease = (t: number) => t * t * (3 - 2 * t);
const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
/** Where a dot is on its way from one place to another, `way` of it done. It swings a little off the straight line. */
const fly = (from: Point, to: Point, way: number): Point => {
  const hop = { x: to.x - from.x, y: to.y - from.y };
  const swing = BOW * Math.sin(way * Math.PI);
  return { x: from.x + hop.x * way - hop.y * swing, y: from.y + hop.y * way + hop.x * swing };
};
/** A share from 0 up to 1 that is the same every time for the same id, and unlike its neighbours'. */
const scattered = (id: number) => (id * 0.6180339887) % 1;

type Layout = {
  /** One dot spacing in CSS px. The line and those walking to their seats keep this far apart. */
  unit: number;
  radius: number;
  speck: number;
  mark: number;
  /** A seat's ring: its radius and the width of its line. */
  ring: number;
  rim: number;
  /** Where each contender waits in the crowd, by id. */
  home: Point[];
  /** A place in the line, counted from its head. Fractions lie between two places. */
  slot: (place: number) => Point;
  /** Every place in the line, one for each contender. */
  places: Point[];
  seat: Point[];
  /** Where someone is who has left the head of the line for a seat and walked this far, in CSS px. */
  walk: (seat: number, gone: number) => Point;
  /** The gate: a dotted line. Its last dots are the door, beside the head of the line. */
  gate: { dots: Point[]; door: number };
  timer: Point[];
  /** The walk from the head of the line to the door, and the longest walk to a seat, in units. */
  toDoor: number;
  longest: number;
  marks: Marks;
};

function layOut(width: number, height: number, contenders: number, seats: number): Layout {
  // "Along" is the way the dots go, from the crowd to the seats. "Across" is the other way.
  const down = height > width;
  const shape = down ? SHAPES.down : SHAPES.across;
  const columns = Math.max(Math.ceil(contenders / shape.abreast), 1);
  const ranks = Math.max(Math.ceil(seats / shape.deep), 1);
  // A disc this wide holds the crowd with one unit between neighbours.
  const disc = (2 * Math.sqrt(Math.max(contenders, 1))) / Math.sqrt(Math.PI);
  const crowd = { along: disc / shape.stretch, across: disc * shape.stretch };
  const line = { along: columns - 1, across: shape.abreast - 1 };
  const block = { along: (shape.deep - 1) * SEAT_PITCH, across: (ranks - 1) * SEAT_PITCH };

  // Labels stand over the parts. Across, that is one band over the whole picture. Down, it is one
  // over the crowd, one over the queue and one between the gate and the seats.
  const bands = down ? 3 : 0;
  const long = (down ? height : width) - bands * LABEL_BAND;
  const wide = down ? width : height - LABEL_BAND;
  const along = 2 * DOT + crowd.along + GAP_CROWD + line.along + GAP_GATE + shape.gapSeats + block.along + 2 * SEAT_RING;
  // The gate overhangs the line by half a place at each end, and the timer runs along its far side.
  const across = Math.max(crowd.across + 2 * DOT, line.across + 1 + TIMER_ROOM + DOT, block.across + 2 * SEAT_RING);
  const unit = Math.max(Math.min(long / along, wide / across, MAX_UNIT), 1);
  const radius = DOT * unit;
  const ring = SEAT_RING * unit;
  const rim = Math.max(unit * 0.065, 1);
  // Length left over goes between the parts, most of it between the crowd and the line.
  const spare = Math.max(long / unit - along, 0);
  const gapSeats = (shape.gapSeats + Math.min(spare * 0.15, 2)) * unit + (down ? LABEL_BAND : 0);
  const gapGate = GAP_GATE + Math.min(spare * 0.08, 1);

  const put = (far: number, side: number): Point => (down ? { x: side, y: far } : { x: far, y: side });

  // Along: the crowd at the start, the seats at the end, the gate and the line before the seats.
  const start = down ? LABEL_BAND : 0;
  const lastSeats = (down ? height : width) - ring - rim / 2;
  const firstSeats = lastSeats - block.along * unit;
  const gateAt = firstSeats - ring - gapSeats;
  const head = gateAt - gapGate * unit;
  const crowdAt = start + radius + (crowd.along * unit) / 2;

  // Across: the head of the line is at the far side of the gate, where the door is. Across the
  // page the parts hang from one line under the labels. Down it they sit on the gate's middle.
  const top = down ? (wide - across * unit) / 2 : LABEL_BAND;
  const lineTop = top + unit / 2;
  const headSide = lineTop + line.across * unit;
  const middle = lineTop + (line.across * unit) / 2;
  const crowdSide = down ? middle : top + radius + (crowd.across * unit) / 2;
  const seatsTop = down ? middle - (block.across * unit) / 2 : top + ring + rim / 2;

  const home = Array.from({ length: contenders }, (_, id) => {
    const out = Math.sqrt((id + 0.5) / contenders) / 2;
    return put(
      crowdAt + crowd.along * unit * out * Math.cos(id * GOLDEN),
      crowdSide + crowd.across * unit * out * Math.sin(id * GOLDEN),
    );
  });

  // From the head away from the door along the first column, back along the second and so on, so
  // the next place is always next door.
  const place = (index: number): Point => {
    const column = Math.floor(index / shape.abreast);
    const row = index % shape.abreast;
    return put(head - column * unit, headSide - (column % 2 === 0 ? row : shape.abreast - 1 - row) * unit);
  };
  const slot = (at: number): Point => {
    const from = Math.floor(Math.max(at, 0));
    return mix(place(from), place(from + 1), Math.max(at, 0) - from);
  };

  // Seats fill a column at a time, starting next to the gate, each column from its far end. So
  // whoever walks in never passes over a seat that is taken.
  const seatAt = Array.from({ length: seats }, (_, index) => ({
    far: firstSeats + Math.floor(index / ranks) * SEAT_PITCH * unit,
    side: seatsTop + (index % ranks) * SEAT_PITCH * unit,
  }));
  // Out of the head of the line and through the door, along the aisle beside the seats, then up
  // their column to the seat.
  const walk = (index: number, gone: number): Point => {
    const to = seatAt[index];
    const aisle = to.far - head;
    return gone < aisle ? put(head + gone, headSide) : put(to.far, Math.max(headSide - (gone - aisle), to.side));
  };

  // The gate's dots, half a place apart. Where the picture runs down, "Gate" stands at its start.
  const gateFrom = down ? Math.max(top, LABEL_BESIDE) : top;
  const gateTo = headSide + unit / 2;
  const count = Math.max(Math.floor((gateTo - gateFrom) / (unit / 2)), 0);
  const dots = Array.from({ length: count + 1 }, (_, index) => put(gateAt, gateTo - (count - index) * (unit / 2)));
  // The timer: one dot beside each column of the line, from the far end to the gate.
  const timer = Array.from({ length: columns }, (_, index) =>
    put(head - (columns - 1 - index) * unit, headSide + TIMER_ROOM * unit),
  );

  const seatsMiddle = down ? middle : firstSeats + (block.along * unit) / 2;
  // The line's far end, and its middle along the way the dots go.
  const lineFar = head - line.along * unit;
  return {
    unit,
    radius,
    speck: Math.max(radius * 0.36, 1),
    mark: radius * TIMER_DOT,
    ring,
    rim,
    home,
    slot,
    places: Array.from({ length: contenders }, (_, index) => place(index)),
    seat: seatAt.map((at) => put(at.far, at.side)),
    walk,
    gate: { dots, door: 3 },
    timer,
    toDoor: gapGate,
    longest: seatAt.reduce((most, to) => Math.max(most, (to.far - head + headSide - to.side) / unit), 0),
    marks: down
      ? {
          flow: "down",
          crowd: { x: crowdSide, y: start },
          queue: { x: middle, y: lineFar - radius },
          gate: { x: 0, y: gateAt },
          seats: { x: seatsMiddle, y: firstSeats - ring - rim / 2 },
        }
      : {
          flow: "across",
          crowd: { x: crowdAt, y: top },
          queue: { x: (head + lineFar) / 2, y: top },
          gate: { x: gateAt, y: top },
          seats: { x: seatsMiddle, y: top },
        },
  };
}

/** When things happen on screen for one outcome, in ms from the start of its run. */
type Plan = {
  /** Entry times of those who get a seat, in order: the simulation's own. */
  entries: number[];
  /**
   * Ms in which the line moves up one place. Those walking to their seats move at the same pace, so
   * the line and the walk are one steady file, a unit apart all the way.
   */
  step: number;
  shuffle: { from: number; to: number } | null;
  /** When the last one in has passed the door, which shuts behind them. And when the run is over. */
  soldAt: number;
  endsAt: number;
  /** When each sets off from the crowd, by id. Never, for whoever would only set off after the door has shut. */
  leaves: number[];
  /** When each of those left without a seat turns back for the crowd, by id. */
  returns: number[];
};

function planFor(outcome: Outcome, layout: Layout): Plan {
  const entries = outcome.seats.map((id) => outcome.contenders[id].entersAt ?? 0);
  const step = Math.max(outcome.setup.gateEvery, 1);
  const lastIn = outcome.settledAt + REACH;
  const soldAt = outcome.soldOut ? lastIn + layout.toDoor * step : Infinity;
  // The last one in has sat down by then. If seats ran out, the line has also gone back to the crowd.
  const lastSeated = lastIn + layout.longest * step;
  const turnsAt = soldAt + DOOR_TAKES;
  const endsAt = (outcome.soldOut ? Math.max(lastSeated, turnsAt + BREAK_UP + RETURN) : lastSeated) + REST;
  return {
    entries,
    step,
    shuffle:
      outcome.mode === "draw"
        ? { from: outcome.closesAt + REACH, to: outcome.closesAt + REACH + (outcome.opensAt - outcome.closesAt) * SHUFFLE_SHARE }
        : null,
    soldAt,
    endsAt,
    leaves: outcome.contenders.map((contender) => (contender.arrivesAt < soldAt ? contender.arrivesAt : Infinity)),
    returns: outcome.contenders.map((contender) => turnsAt + scattered(contender.id) * BREAK_UP),
  };
}

export class SeatsPicture {
  private readonly context: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private ratio = 1;
  private layout: Layout | null = null;
  private colours: Colours = { people: "#fff", bots: "#f00" };
  private outcome: Outcome | null = null;
  private plan: Plan | null = null;
  /** Ms into the run on show. */
  private clock = 0;
  private playing = false;
  private seen = true;
  private frame = 0;
  private last = 0;
  private phase: Phase | null = null;
  private tally = "";
  /** The outcome is on show as it stands after its run. */
  private ended = false;
  private marked = "";

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: Options,
  ) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot draw on a canvas");
    this.context = context;
  }

  /** Size in CSS px, and device px per CSS px. */
  resize(width: number, height: number, ratio: number) {
    if (width === this.width && height === this.height && ratio === this.ratio) return;
    this.width = width;
    this.height = height;
    this.ratio = ratio;
    this.canvas.width = Math.max(Math.round(width * ratio), 1);
    this.canvas.height = Math.max(Math.round(height * ratio), 1);
    this.arrange();
    this.draw();
  }

  setColours(colours: Colours) {
    this.colours = colours;
    this.draw();
  }

  /** Shows an outcome standing still: before its run, or after it. */
  show(outcome: Outcome, at: "start" | "end") {
    this.halt();
    this.take(outcome);
    this.ended = at === "end";
    this.clock = 0;
    this.draw();
  }

  /** Plays an outcome from the start. What it has reached is reported from its first frame on. */
  play(outcome: Outcome) {
    this.halt();
    this.take(outcome);
    this.ended = false;
    this.clock = 0;
    this.phase = null;
    this.tally = "0,0";
    this.playing = true;
    this.draw();
    this.wake();
  }

  /** Stops a run where it is. Nothing is reported after this. */
  halt() {
    this.playing = false;
    this.sleep();
  }

  /** Off screen, or in a hidden tab, a run waits. It goes on from where it was. */
  setSeen(seen: boolean) {
    this.seen = seen;
    if (seen) this.wake();
    else this.sleep();
  }

  dispose() {
    this.halt();
  }

  private take(outcome: Outcome) {
    this.outcome = outcome;
    this.arrange();
  }

  /** Lays the picture out for the outcome on show and the canvas as it is, and times the run to fit. */
  private arrange() {
    if (!this.outcome || this.width === 0 || this.height === 0) return;
    this.layout = layOut(this.width, this.height, this.outcome.setup.contenders, this.outcome.setup.seats);
    this.plan = planFor(this.outcome, this.layout);
    const { marks } = this.layout;
    const key = [marks.flow, marks.crowd, marks.queue, marks.gate, marks.seats]
      .map((mark) => (typeof mark === "string" ? mark : `${mark.x.toFixed(1)},${mark.y.toFixed(1)}`))
      .join(" ");
    if (key !== this.marked) {
      this.marked = key;
      this.options.onMarks(marks);
    }
  }

  private wake() {
    if (!this.playing || !this.seen || this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.step);
  }

  private sleep() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private step = (now: number) => {
    this.frame = 0;
    if (!this.playing || !this.outcome) return;
    // A long gap between frames is a stall, not time the viewer saw pass.
    this.clock += Math.min(Math.max(now - this.last, 0), 50);
    this.last = now;
    // With no room to draw in there is nothing to wait for.
    const over = !this.plan || this.clock >= this.plan.endsAt;
    if (over) {
      this.ended = true;
      this.playing = false;
    }
    this.report();
    this.draw();
    if (over) this.options.onEnd(this.outcome);
    else this.frame = requestAnimationFrame(this.step);
  };

  /** Tells the page what the run has reached, only when that changes. */
  private report() {
    const { outcome, plan } = this;
    if (!outcome || !plan) return;
    const now = this.ended ? plan.endsAt : this.clock;
    let phase: Phase = "open";
    if (now >= plan.soldAt) phase = "sold";
    else if (outcome.mode === "draw") {
      if (now < outcome.closesAt) phase = "window";
      else if (now < outcome.opensAt + REACH) phase = "drawing";
      else phase = "entering";
    }
    if (phase !== this.phase) {
      this.phase = phase;
      this.options.onPhase(phase);
    }
    // A seat counts as taken when its dot leaves the line for the door: from then on it is theirs.
    const tally = takenBy(outcome, now - REACH);
    const key = `${tally.people},${tally.bots}`;
    if (key !== this.tally) {
      this.tally = key;
      this.options.onTally(tally);
    }
  }

  /** How far the line has moved up by a moment of the simulation: one place for each entry. */
  private moved(time: number) {
    const { entries, step } = this.plan!;
    let moved = 0;
    for (const entry of entries) {
      if (entry >= time) break;
      moved += Math.min((time - entry) / step, 1);
    }
    return moved;
  }

  private draw() {
    const { context, layout, outcome, plan } = this;
    if (!layout || !outcome || !plan) return;
    const now = this.ended ? plan.endsAt : this.clock;
    const { radius, speck, gate } = layout;
    const doorFrom = gate.dots.length - gate.door;
    context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    context.clearRect(0, 0, this.width, this.height);

    const disc = (at: Point, size: number) => {
      context.beginPath();
      context.arc(at.x, at.y, size, 0, 2 * Math.PI);
      context.fill();
    };

    // The gate. Its door stands open from when the gate opens until the last seat is taken.
    const opensAt = outcome.mode === "draw" ? outcome.opensAt + REACH - DOOR_TAKES : 0;
    const open = now <= 0 ? 0 : clamp((now - opensAt) / DOOR_TAKES) * (1 - clamp((now - plan.soldAt) / DOOR_TAKES));
    context.fillStyle = this.colours.people;
    gate.dots.forEach((at, index) => {
      context.globalAlpha = FIXTURE * (index >= doorFrom ? 1 - open : 1);
      if (context.globalAlpha > 0.004) disc(at, speck);
    });

    // The queue's places: faint specks, which whoever stands there covers.
    context.globalAlpha = PLACE;
    for (const at of layout.places) disc(at, speck * 0.8);

    // The draw's window, as a row of dots beside the line that runs out toward the gate.
    if (outcome.mode === "draw" && outcome.closesAt > 0) {
      const spent = Math.round(clamp(now / outcome.closesAt) * layout.timer.length);
      context.globalAlpha = TIMER;
      layout.timer.forEach((at, index) => {
        if (index >= spent) disc(at, layout.mark);
      });
    }

    // Seats: rings, empty until someone sits in them.
    context.globalAlpha = SEAT;
    context.strokeStyle = this.colours.people;
    context.lineWidth = layout.rim;
    for (const at of layout.seat) {
      context.beginPath();
      context.arc(at.x, at.y, layout.ring, 0, 2 * Math.PI);
      context.stroke();
    }

    // The contenders. Those left without a seat dim once the last one is taken, and are drawn first,
    // so nothing dim ever lies over a dot that counts.
    const dimmed = ease(clamp((now - plan.soldAt) / DIM_TAKES));
    const moved = this.moved(now - REACH);
    const shuffled = plan.shuffle ? ease(clamp((now - plan.shuffle.from) / (plan.shuffle.to - plan.shuffle.from))) : 1;
    for (const pass of [0, 1]) {
      for (const contender of outcome.contenders) {
        const seated = contender.seat !== null && contender.entersAt !== null;
        if ((seated ? 1 : 0) !== pass) continue;
        const bot = contender.kind === "bot";
        const home = layout.home[contender.id];
        let at = home;

        const leaves = plan.leaves[contender.id];
        if (now > leaves) {
          const enters = seated ? contender.entersAt! + REACH : Infinity;
          if (now >= enters) {
            // On the way to their seat, at the line's own pace, one behind the other.
            at = layout.walk(contender.seat!, ((now - enters) / plan.step) * layout.unit);
          } else {
            // In the line, or on the way to it. Until the draw the line stands in order of arrival.
            const before = layout.slot(contender.arrival);
            const after = layout.slot(Math.max(contender.place - moved, 0));
            const standing = contender.drawn ? mix(before, after, shuffled) : after;
            at = fly(home, standing, ease(clamp((now - leaves) / REACH)));
            // Left without a seat: back to where they stood, once the door has shut.
            const back = seated ? 0 : ease(clamp((now - plan.returns[contender.id]) / RETURN));
            if (back > 0) at = fly(at, home, back);
          }
        }

        context.fillStyle = bot ? this.colours.bots : this.colours.people;
        context.globalAlpha = seated ? 1 : 1 - (1 - (bot ? DIM_BOT : DIM)) * dimmed;
        disc(at, radius);
      }
    }
    context.globalAlpha = 1;
  }
}
