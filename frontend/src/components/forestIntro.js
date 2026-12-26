import { introLayout, G_S } from './introLayout.js';
import { LINKS, FRESH, windTurn, windSway, windStir, windTwist, windPhase, FAR_LEFT, makeLivingRoot, planTravel } from './livingRoot.js';

// The login intro, as a pure timeline (no three.js, no DOM): it can be sought to any moment and simulated in Node.
//
// Character states:
//   (the page opens: the hanging root already swings in the breeze, to the right and to the left; the login card waits outside the screen beyond the left edge)
//   → JumpIn → JumpAirborne (she leaps out of the top left corner, in a wide arc down towards the right, timed to the root's sway to the left; both hands stretch out to it and
//     follow it) → RootCatch (both hands close on it) → Hanging (it bends and gives under her)
//   → SwingRight (root and ranger swing as one, to the right, as far as it takes her; there she draws herself up and lets go)
//   → LeapToTree (she flies straight on to the tree, feet first; the root swings on by itself) → TreePush (both feet on the tree, knees bent, she turns and pushes off)
//   → FlipToCard (she turns over once, tucked, onto the card's top edge)
//   → LandingAbsorb → SitDown → Sit → InteractiveSitIdle (first she waves: hi)
// The root and her ride on it are mechanics, not poses: livingRoot.js. The same on every screen: on narrow ones she, the root and the swing are smaller.
// Card states (in parallel): hidden (it stands still outside the screen until the rope is taut, as she has almost reached the root) → enter → drag (she pulls it in with the green rope from her harness) → settle
// (it is at rest in its place before she lands on it) → centred.
// The rope (in parallel): there from her first jump, from the ring on her harness, at her right hip, to the ring on the card's border outside the screen; it hangs loose behind her and is drawn
// tighter and tighter; as she has almost reached the root it is taut and pulls the card in, all the way while she swings and flies. The card is at rest before her feet meet the tree; then the rope sags. It stays on both rings through the flip, hangs down
// beside the card, and only after she has landed it comes off the card and is drawn in to her hip.
//
// Every frame describes the ranger as clips to sample (rangerActor.js), procedural tweaks, inverse-kinematics contacts
// and which joint must be where on screen. Distances are CSS px (y down); S is her standing height; g is 9.81 m/s² at
// her scale.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
const smoothstep = (a, b, x) => smooth((x - a) / (b - a));
const minJerk = (u) => { const x = clamp(u, 0, 1); return x * x * x * (10 - 15 * x + 6 * x * x); };

/** Clip lengths (s) of the ranger GLB; the scene passes the real ones. */
export const CLIPS = { Idle: 3.2, Walk: 1.0667, Run: 0.7333, JumpStart: 0.45, JumpAir: 0.8, JumpLand: 0.6, RunningJump: 0.9, Fall: 1.9,
  LedgeHang: 2.4, ClimbUpLedge: 2.8, SitDown: 2.0, SitIdle: 1.625, TurnLeft90: 0.95, TurnRight90: 0.95, Wave: 1.6 };
const RIGHT = Math.PI / 2, LEFT = -Math.PI / 2;
// IK pole directions (world, y up): elbows down and back, knees forward — for facing right / left / the viewer.
const POLE = {
  armR: [-0.5, -1, 0], armL: [0.5, -1, 0], legR: [1, 0.25, 0], legL: [-1, 0.25, 0], armFront: [0, -0.35, -1],
};

// ---------------------------------------------------------------- stage

function polyY(pts, x) {
  if (!pts || pts.length < 2) return null;
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i += 1) {
    if (x <= pts[i][0]) { const a = pts[i - 1], b = pts[i]; return mix(a[1], b[1], (x - a[0]) / Math.max(1e-6, b[0] - a[0])); }
  }
  return pts[pts.length - 1][1];
}

/**
 * view: { W, H, card: {left, top, right, bottom} (resting box), blocked: [rects of text and controls near the card
 * top], inputTop, branch: [[x, y], ...]
 * (underside of the painted banyan branch, left to right) }.
 */
export function computeStage(view) {
  const lay = introLayout(view);
  const st = { ...lay, card: { ...view.card }, blocked: view.blocked || [], inputTop: view.inputTop ?? view.card.top + 0.3 * lay.ch,
    rootLine: view.rootLine || null, branch: view.branch || null };
  if (lay.mode === 'none') return st;
  const { S, T, L, R, W, H } = lay;
  st.g = G_S * S;
  // Her seat: seated, her lower legs hang over the glass below the top edge (about 0.31 S wide, 0.27 S deep). Pick the
  // spot whose footprint touches no text, as near the card's centre as that allows.
  const half = 0.17 * S, depth = 0.28 * S;
  const lo = L + 0.42 * S, hi = R - 0.5 * S;
  let best = null;
  for (let x = lo; x <= hi; x += 2) {
    let overlap = 0, clear = Infinity;
    for (const b of st.blocked) {
      if (b.bottom < T - 2 || b.top > T + depth + 4) continue;
      const ox = Math.min(x + half + 4, b.right) - Math.max(x - half - 4, b.left);
      if (ox > 0) overlap += ox * (Math.min(T + depth, b.bottom) - Math.max(T, b.top));
      else clear = Math.min(clear, -ox);
    }
    const score = -overlap * 10 + Math.min(clear, 0.3 * S) - 0.05 * Math.abs(x - (L + R) / 2);   // centred if the text allows
    if (!best || score > best.score) best = { x, score };
  }
  st.seat = { x: best ? best.x : mix(L, R, 0.62), y: T };
  // The one hanging root she uses grows out of the painted branch, on the left, where the branch still is strong enough, so far from the tree that a whole swing and a leap lie between them.
  // Its length and its thickness are those of the root of the picture (rootLine); on narrow screens it is smaller, as she is.
  const line = view.rootLine || [[R + 0.4 * S, 0.08 * H], [R - 0.5 * S, 0.5 * H]], [x0, y0] = line[0], long = surfacePath(line).total;
  const full = Math.min(long, (0.115 * S) / ROOT_THICK);   // (px: its whole length)
  const side = view.tree ? view.tree.map(([a, b]) => [b, a]) : [[0, W], [H, W]], edge = polyY(side, st.card.top + 0.6 * S);
  const x = Math.max(Math.min(Math.max(x0, st.seat.x + 0.34 * S), Math.max(x0, W - 0.85 * S)), edge - S);   // (the place in the middle of the branch from which its own is measured)
  st.root = rootPlace(st, x, (polyY(st.branch, x0) ?? 0) - y0);
  st.hang = { full, len: Math.min(ROOT.len * full, ROOT.most * S), calm: Float64Array.from({ length: LINKS }, (_, i) => ROOT.curve((i + 0.5) / LINKS)), aside: ROOT.aside };
  // The tree on the right, where her feet meet it: the edge of its big roots (on narrow screens their front, nearer to her).
  // Its bark at a height y: st.bark(y).
  // Beside a wide card her feet go a little further onto the trunk (in: S, as little as it takes), so that she has room to turn over beside the card's corner, and the card can be home before.
  const wide = edge - R > TREE.beside[0] * S ? clamp(TREE.beside[1] - (edge - R) / S, 0, TREE.in) * S : 0;
  st.tree = Math.min(Math.max(edge + wide, x + 0.74 * S), W - 0.1 * S);
  st.bark = (y) => st.tree + (st.tree === edge + wide ? clamp(polyY(side, y) - edge, -0.12 * S, 0.12 * S) : 0);
  return st;
}

/** Where the root grows out of the branch: to the left of mid (px), the middle of the branch (deep: how high up inside the branch the root of the picture begins). */
export function rootPlace(st, mid, deep) {
  const b = st.branch, firm = (part) => (b && b.length > 1 ? mix(b[0][0], b[1][0], part) : -Infinity); let x = Math.max(mid - ROOT.apart * st.S, firm(ROOT.strong));
  if (st.seat && Math.abs(x - st.seat.x) < ROOT.beside * st.S) x = Math.min(x, Math.max(st.seat.x - ROOT.beside * st.S, firm(ROOT.end)));   // not straight behind her as she sits
  return { mid, x, y: Math.max(0.01 * st.H, (polyY(st.branch, x) ?? 0) - ROOT.up * deep), deep };
}

// ---------------------------------------------------------------- the hanging root

/** Its thickness near the branch, in lengths of the whole root of the picture. */
const ROOT_THICK = 0.0505;
/** The root (S): so far to the left of the middle of the branch (apart), if the branch is strong enough there (strong: from this part of the first piece of its line on); beside: so far to the left of her seat at least,
 * where it would else be right behind her head (end: there the branch still is thick enough); up: so high in the
 * branch it begins; len: its length in lengths of the root of the picture, and at most (S); curve: how it hangs without wind (radians, along it): no root grows quite straight. aside: when she has left it, the breeze holds it so far
 * to the left, from behind her as she sits (radians). */
const ROOT = { apart: 0.93, strong: 0.9, beside: 0.2, end: 0.4, up: 0.3, len: 0.9, most: 1.6, curve: (s) => 0.07 - 0.24 * s + 0.05 * Math.sin(7 * s) + 0.035 * Math.sin(17 * s + 1.2) * smoothstep(0.1, 0.35, s), aside: 0.12 };
/** Everything in the air — the jump, the swing, the last leap — runs at this part of real gravity, so that the eye can follow. */
const AIR = 1.2;
/** Her leap from the top left corner: her hips start this far outside the left edge (off) and pass the top of their arc at this height (top), so much
 * higher than where they start (rise; all in S). air: the part of real gravity it runs at: a long leap, slow enough to follow. slow: the air takes
 * some of her speed: the part she still has as she reaches the root (so her arc gets steeper towards it). */
const LEAP = { off: 0.42, top: 0.35, rise: 0.012, air: 0.36, slow: 0.75 };
/** She starts at once: her jump begins so long after the scene does (s), as the root begins its swing to the left, and ends on it as it gets there.
 * phase: where the root's sway is as the page opens (chosen so that after the usual loading time she need not wait); most: she waits at most so long for the root to come round (s), so that the two fit together */
const START = { lead: 0.04, phase: -4.5, most: 0.35 };
/** The line from her hands to her hips as she takes the root: its angle and length (S).*/
const TAKE = { ph: -0.6, h: 0.455 };
/** The tree: pull: so long before she lets go of the root her arms begin to pull her towards it (s); her hips as her feet meet it and as they leave it (S from it), the time between (s); feet: how much lower than her hips they stand; lean: how far
 * she leans back from it as they meet and as they leave; low: so far below the height of her landing her hips may be as her feet meet it (S); over: so much higher (S) she turns over where the tree stands close to the card, on narrow screens. */
const TREE = { pull: 0.16, meet: 0.38, leave: 0.41, up: 0.05, time: 0.22, feet: [0.3, 0.15], lean: [0.2, 0.7], turning: 4.6, over: 0.22, low: 0.59, beside: [0.5, 0.9], in: 0.2 };
/** The flip: how much more upright she draws herself in the last moment on the root (over: s), how fast she still turns as she lands (radians / s);
 * late: so much of the turn (radians) comes later than evenly: head down only when she is up above the card. */
const FLIP = { up: 0.62, over: 0.28, land: 3.8, tuck: 1.45, late: 0.75 };
/** The pulling rope. It is there from her first jump: from the ring on her harness it runs back to the card, which still waits outside the screen, and hangs in a loose curve behind her. It is drawn
 * tighter and tighter; near: when she is so near to her place on the root (S) it is quite taut, and from that moment on it pulls the card, all the way that she swings.
 * When the card is in its place it goes slack, on both of its rings still, and hangs down beside the card (spare: so much longer than its way). off: it comes off the card so long after she has
 * landed on it (s); back: drawn in to her hip in this time. loose, firm: how deep it hangs at first and just before it is taut (in lengths of the way it spans). jolt: her body feels it snap tight (radians). */
const ROPE = { near: 0.3, off: 0.1, back: 0.36, loose: 0.105, firm: 0.034, spare: 1.12, jolt: 0.1, nodes: 44 };
const ROPE_STEP = 1 / 240;   // s
/** The card on the rope: it waits outside the screen until the rope is taut, as she reaches the root. start: then the rope jerks it off (S / s, the one that fits best), reached in 'jerk' (s), a little
 * faster at the very first (kick). At once the whole force of her swing comes on it: after so long (turn: s) its speed grows, in this time (up: s; wait: on narrow screens this comes later: s).
 * It comes to rest in its place before she reaches the tree: brakes: it slows down evenly over this time (s), a hair past its place and back; early: at rest this long before
 * her feet meet the tree. drag: what the wet ground takes of its speed (1 / s). gap: always so far from her (S).
 * most: its highest speed (S / s); the second one where the way is so long that it cannot be in its place before she reaches the tree (very wide or very low windows). */
const PULL_IN = { start: [1.3, 1.1, 0.9, 0.7, 0.5, 0.35, 0.2, 0.1], jerk: 0.13, kick: 0.45, turn: 0.1, wait: [0, 0.2, 0.4, 0.6, 0.8], up: [0.6, 0.75, 0.9, 0.5, 0.4, 0.32, 0.25], brakes: [0.8, 0.7, 0.6, 0.52, 0.45, 0.38, 0.32, 0.26], early: 0.1, most: [6, 7.4], later: [0, 0.3, 0.6, 0.9, 1.2, 1.5], drag: 0.03, gap: 0.03 };
/** The brake: how far it still has to go at the part u of it, for a speed of 1 at its beginning, in lengths of the brake. */
const BRAKE = (() => {
  const n = 200, speed = (u) => (u < 0.82 ? 1 - 0.55 * (u / 0.82) - 0.45 * smooth(u / 0.82) : -0.045 * Math.sin((Math.PI * (u - 0.82)) / 0.18) ** 2), to = new Float64Array(n + 2);
  for (let i = n - 1; i >= 0; i -= 1) to[i] = to[i + 1] + speed((i + 0.5) / n) / n;
  return (u) => { const x = clamp(u, 0, 1) * n, i = Math.floor(x); return mix(to[i], to[i + 1], x - i); };
})();
/** Her outline on the card's side: how far it reaches to the left of her hips (S). REACH: on the root, in her leap, on the tree and as she pushes off (from her feet on the tree: [s, S]);
 * FLIP_REACH: in the first half of the flip, for every twentieth of it: [to the left, below her hips] (then she is up above the card). Measured from her model. */
const REACH = { ride: 0.33, tree: [[-0.12, 0.33], [0, 0.29], [0.18, 0.27], [0.26, 0.33], [0.37, 0.38], [1, 0.38]] };
const FLIP_REACH = [[[0.42, -0.19], [0.33, -0.12], [0.16, 0.23], [-0.0, 0.35], [-0.06, 0.48]], [[0.47, -0.09], [0.37, -0.05], [0.17, 0.25], [-0.02, 0.33], [-0.09, 0.45]], [[0.48, 0.08], [0.19, 0.24], [-0.03, 0.28], [-0.13, 0.37]], [[0.43, 0.24], [-0.15, 0.28]], [[0.37, 0.32]], [[0.34, 0.21], [0.31, 0.37]], [[0.3, 0.26], [0.24, 0.4]], [[0.24, 0.3], [0.14, 0.42]], [[0.16, 0.32], [0.02, 0.42]], [[0.08, 0.21], [0.06, 0.32], [-0.1, 0.37]], [[0.01, 0.2], [-0.05, 0.28]], [[-0.02, -0.08], [-0.06, 0.16], [-0.13, 0.2]], [[0.08, -0.21], [0.04, -0.09], [-0.08, 0.05], [-0.09, 0.08]]];

// ---------------------------------------------------------------- motion helpers

/** A surface line on screen (px), by arc length s from its first point: at(s), the unit direction down it, and the
 * first s at or below a height. */
function surfacePath(pts) {
  const seg = []; let total = 0;
  for (let i = 1; i < pts.length; i += 1) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); total += l; }
  const find = (s0) => { let s = clamp(s0, 0, total), i = 0; while (i < seg.length - 1 && s > seg[i]) { s -= seg[i]; i += 1; } return [i, seg[i] ? s / seg[i] : 0]; };
  const at = (s) => { const [i, f] = find(s); return [mix(pts[i][0], pts[i + 1][0], f), mix(pts[i][1], pts[i + 1][1], f)]; };
  const dir = (s) => { const [i] = find(s), dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
  const sAtY = (y) => { for (let k = 0; k <= 600; k += 1) { const s = (k / 600) * total; if (at(s)[1] >= y) return s; } return total; };
  return { total, at, dir, sAtY };
}

/** Her hands on the root below the grip (S): the near one on top, closed round it from the viewer's side, the far one just below. */
const HAND_R = 0.045, HAND_L = 0.115;
/** Her body hangs behind the root (S), not in line with it: the root comes down in front of her face and chest, through both hands, and on past her hips. */
const BESIDE = 0.15;
/** The root she holds is drawn at this depth in front of her middle (S), between her two arms. */
const ROOT_DEPTH = 0.05;
/** Where she holds it the root is a little thinner than at the branch, and her hands press into its rough bark: her palms and fingers lie this far from its middle, in halves of its thickness there. */
const HELD_THICK = 0.84;
/** Below her hands it hangs on the viewer's side of her (S in front of her middle): beside her chest, before her when she turns, never through her. */
const ROOT_OUT = 0.2;
/** The rope: the ring on her belt at her right hip (from her hips, in metres of her own size: to her left, up, forward), and how far outside the card's
 * border its ring stands (S). */
export const HIP = [-0.165, 0.03, 0], RING_OUT = 0.03;
/** Ballistic path from p0 to p1 in time Tf under gravity g (y down). */
function ballistic(p0, p1, Tf, g) {
  const vx = (p1[0] - p0[0]) / Tf, vy = (p1[1] - p0[1] - 0.5 * g * Tf * Tf) / Tf;
  return { at: (tau) => [p0[0] + vx * tau, p0[1] + vy * tau + 0.5 * g * tau * tau], v: (tau) => [vx, vy + g * tau], vx, vy };
}
/** Values between key poses [[u, [values]], ...], passing through each smoothly. */
function keyed(keys, u) {   // (a third entry: how fast the values change there; otherwise it follows from the neighbours)
  let i = 1; while (i < keys.length - 1 && u > keys[i][0]) i += 1;
  const [u0, a] = keys[i - 1], [u1, b] = keys[i], h = u1 - u0, x = clamp((u - u0) / h, 0, 1);
  const slope = (k, j) => (keys[k][2] ? keys[k][2][j] : k <= 0 || k >= keys.length - 1 ? 0 : (keys[k + 1][1][j] - keys[k - 1][1][j]) / (keys[k + 1][0] - keys[k - 1][0]));
  return a.map((v, j) => { const m0 = slope(i - 1, j) * h, m1 = slope(i, j) * h, x2 = x * x, x3 = x2 * x; return (2 * x3 - 3 * x2 + 1) * v + (x3 - 2 * x2 + x) * m0 + (3 * x2 - 2 * x3) * b[j] + (x3 - x2) * m1; });
}
/** Her legs as she takes the root: left thigh, left knee, right thigh, right knee (radians, on top of the hanging pose). */
const CATCH_LEGS = [0.35, -0.35, 0, 0];
const legTurns = (v) => [['LeftUpLeg', 'x', v[0]], ['LeftLeg', 'x', v[1]], ['RightUpLeg', 'x', v[2]], ['RightLeg', 'x', v[3]]];

// ---------------------------------------------------------------- the plan

// Her proportions (Phase 6 rig scaled to 1.71 m from soles to hat), in units of S (the 1.76 m scale height).
const BODY = { hips: 0.521, arm: 0.252, grip: 0.055, shToHips: 0.214, ankle: 0.074, foot: 0.137 };
/** From the grip (the palms on the root) to her hips, hanging at a natural full stretch. */
const HANG = BODY.arm * 0.965 + BODY.grip + BODY.shToHips;
/** From her landing to the seat: the landing, sitting down, settling (s). */
const SIT = { land: 0.5, down: 0.85, settle: 0.35 };
/** When she says hi: from, to (seconds after she is seated). */
const HI = [0.3, 2.7];
/** Hands one above the other on the root. */
const HAND_GAP = 0.07;
/** Seated: her left lower leg hangs a little forward, the right a little back (a relaxed, natural sit). */
const SEAT_LEG_L = 0.12, SEAT_LEG_R = -0.1;
// Upright seat (pose correction): Ranger_Sitting is a reclined chair pose (torso 34 degrees back). On the card's edge there
// is nothing to lean on, so her pelvis comes up over the seat, the back straightens, the thighs stay level and the lower
// legs hang. w = 1: fully upright, 0: the clip as it is.
const seatUpright = (w) => (w <= 0 ? [] : UPRIGHT.map(([bone, axis, v]) => [bone, axis, v * w]));
const UPRIGHT = [
  ['Hips', 'x', 0.8], ['LeftUpLeg', 'x', 0.7], ['RightUpLeg', 'x', 0.67],
  // Her back is straight and her chest open, both shoulders are level and relaxed, her neck stands on them and her face looks straight at the viewer.
  ['Spine', 'x', -0.16], ['Spine1', 'x', -0.2], ['Spine2', 'x', -0.2], ['Neck', 'x', -0.02], ['Neck', 'z', 0.08], ['Head', 'x', -0.38], ['Head', 'y', 0.05], ['Head', 'z', 0.08],
  ['LeftShoulder', 'x', 0.15], ['LeftShoulder', 'z', -0.12], ['RightShoulder', 'x', -0.45], ['RightShoulder', 'z', 0.19],
  ['RightHand', 'x', -0.45], ['RightHand', 'y', -0.18], ['RightHand', 'z', -0.54],   // (it rests on the edge as the left one does)
  ['LeftUpLeg', 'z', 0.17], ['RightUpLeg', 'z', -0.15], ['LeftLeg', 'x', -0.42], ['RightLeg', 'x', -0.62]];
// Seated she keeps this turn all the time: one list for every picture.
const SEATED = seatUpright(1);
// Ponytail (her own four bones, base to tip): swung this far away from her back, on top of the clip's own movement.
const tailClear = (w) => (w <= 0 ? null : [0.1 * w, 0.05 * w, 0, 0]);

function buildPlan(st, clips) {
  const { S, g, T, R } = st;
  const { dx, dy } = st.offset;
  const segs = [], events = [];
  let time = 0;
  void clips;
  const add = (name, dur, fn, phase) => { const s = { name, phase: phase || name, t0: time, t1: time + dur, dur, fn }; segs.push(s); time += dur; return s; };
  const ev = (t, type, data = {}) => events.push({ t, type, ...data });
  const P0 = [st.root.x, st.root.y];
  // The wind in the root: to the right and to the left, one steady rhythm, from the moment the page opens (air.waited: so long the page was open before she started);
  // clock: seconds from the catch.
  let tAim = 0, jolted = Infinity;   // when she takes the root; when the rope snaps tight (s after that)
  const calm = st.hang.calm, root = makeLivingRoot(calm, st.hang.len / S, AIR * G_S, st.hang.len / st.hang.full), air = { waited: 0 };
  /** The root in the wind, seconds after she takes it. While she holds it the wind has little hold on it; afterwards the breeze holds it a little aside. */
  const inWind = (clock) => {
    const k = clock < 0 ? FAR_LEFT : mix(FAR_LEFT, 0.25, smoothstep(0, 0.7, clock)) + 0.4 * smoothstep(2.6, 5.5, clock), aside = st.hang.aside * smoothstep(1.5, 3.2, clock), out = new Float64Array(LINKS);
    for (let i = 0; i < LINKS; i += 1) { const s = (i + 0.5) / LINKS, stir = windStir(s, clock); out[i] = calm[i] - aside + k * (windTurn(s, windPhase(clock), clock) - stir) + stir; }
    return out;
  };
  /** Where the sway is that began as the page opened, at a moment of the intro (one of the turns before the catch). */
  const openPhase = (t) => { const p = START.phase + (2 * Math.PI * (air.waited + t)) / FRESH, turn = 2 * Math.PI; return p - turn * Math.floor((p + 0.5 * Math.PI) / turn) - turn; };
  /** From that sway into the one that she jumps to: 0 as she starts … 1 before she takes the root. (Mostly they are the same.) */
  const joins = (t) => smoothstep(0, 0.94 * tAim, t);

  // ---- hanging from the root. grip: where her palms close on it; phi: her body's angle from the vertical (+: hips to the
  // right of her hands — the pendulum's own angle, so she hangs in line with the root). The body is placed below the
  // grip, both hands are put on the root by inverse kinematics (the scene first sets her shoulders one arm's length
  // below the grip, so the contact is exact), fingers closed, shoulders loaded, legs relaxed and trailing the swing.
  // w < 1 blends the hang in (the catch) or out (the release).
  const hangPose = (grip, gripL, phi, dir, legs, extra = {}) => {
    const dn = [Math.sin(phi), Math.cos(phi)];
    const hips = [grip[0] + dn[0] * HANG * S, grip[1] + dn[1] * HANG * S];
    const wr = BODY.grip * S, gap = HAND_GAP * S, w = extra.w ?? 1;
    const hand = (k) => ({ x: grip[0] + dn[0] * k * gap, y: grip[1] + dn[1] * k * gap, fist: 1, along: dn });
    const pole = (s) => [0.55 * dir, -0.7, 0.5 * s * dir];   // elbows forward, down and a little out, as in a chin-up grip
    return {
      layers: [{ clip: 'Ranger_Idle', t: 1.2 }], yaw: dir > 0 ? RIGHT : LEFT, roll: -phi,
      anchor: { joint: 'Hips', x: hips[0], y: hips[1] }, hips, grip, gripL,
      hang: { wrist: [grip[0] + dn[0] * wr, grip[1] + dn[1] * wr], phi, w },   // the upper wrist: the lower one is then within reach too
      ik: [{ limb: 'rightArm', ...hand(1), z: ROOT_DEPTH + 0.015 + 0.035 * dir, pole: pole(1), w }, { limb: 'leftArm', ...hand(0), z: ROOT_DEPTH + 0.015 - 0.035 * dir, pole: pole(-1), w }], rootZ: ROOT_DEPTH, rootFront: w,
      tweaks: { hangLegs: w, legSwing: legs, shrug: 0.16 * w, gripL: w, gripR: w, headPitch: -0.12, spine: -0.05 * w, ...(extra.tweaks || {}) },
      phase: extra.phase,
    };
  };

  // The relaxed leg bend that the 'legSwing' tweak always adds: faded in or out (k) where a part with it meets one without.
  const legBase = (k) => [['LeftUpLeg', 'x', 0.191 * k], ['RightUpLeg', 'x', 0.169 * k], ['LeftLeg', 'x', -0.207 * k], ['RightLeg', 'x', -0.238 * k]];

  // ---- where she lands and sits on the card
  const seatX = st.seat.x;
  const landAt = (shift) => clamp(seatX + shift * S, st.L + 0.3 * S, R - 0.16 * S);
  // ---- act 1: the root swings to the left, towards her; she jumps in from the left, follows it with her hands and closes both on it.
  /** The root's directions in the wind at a moment of the intro. */
  const rootAng = (t) => {
    const clock = t - tAim; if (clock >= 0) return inWind(clock);
    const phase = windPhase(clock), open = openPhase(t), k = joins(t), T = air.waited + t + 40, out = new Float64Array(LINKS);
    for (let i = 0; i < LINKS; i += 1) { const s = (i + 0.5) / LINKS; out[i] = calm[i] + mix(windSway(s, open, T) + windStir(s, T), windSway(s, phase, clock) + windStir(s, clock), k); }
    return out;
  };
  const twistAt = (t) => mix(windTwist(air.waited + t + 40), windTwist(t - tAim), joins(t));
  /** How far the sway has still to go to where it should be as she starts (radians; below nothing: it is past it). */
  air.ahead = () => { const d = windPhase(-tAim) - openPhase(0), turn = 2 * Math.PI; return d - turn * Math.round(d / turn); };
  /** The place s px down the root in the wind, and its direction there. */
  const rootAt = (s, t) => { const q = root.placeAt(rootAng(t), 0, s / S); return { p: [P0[0] + q.x * S, P0[1] + q.y * S], dn: [Math.sin(q.dir), Math.cos(q.dir)] }; };
  const swing = ride(), l1 = swing.s1;
  const atCatch = swing.pose(0), catchHips = atCatch.hips;
  const landX = landAt(swing.shift);
  // Lands with her knees well bent: hips this far above the card's top edge, leaning forward over her feet (her head
  // stays in view however little room there is above the card).
  const landHips = [landX + 0.03 * S, T - 0.21 * S];
  const LAND_LEAN = 0.42, HEEL_UP = 0.85;   // body lean at contact; the kneeling boot's heel
  // She lands in a low half-kneel: right boot flat in front, left knee under her hips with that boot on its ball behind.
  const footLand = [[landX - 0.15 * S, T - BODY.ankle * S], [landX + 0.078 * S, T - 0.116 * S]];
  const POLE_KNEEL = [-1, -0.75, 0];
  const POLE_LEG = POLE.legL;
  // How much lower the card stands when she lands on it (it rises to its resting place with her).
  const low = dy;

  const { Tf, at: flyAt } = swing.flight;
  add('forest_intro', START.lead, () => null);
  const tCome = time;
  const tTake = time;
  // One free flight up towards the upper right; its top is just before the root, and she sinks a little into the catch.
  tAim = tTake + Tf;
  const catchGrip = atCatch.grip, hangsAt = rootAt(l1, tAim).p;
  // Poses on the way: [part of the flight, values]. Lean; the running jump's clip time; right and left hand (from her hips, S); legs.
  const LEAN = [[0, [0.3]], [0.35, [0.2]], [0.65, [0.2]], [0.86, [0.34]], [1, [atCatch.roll], [-0.8 * swing.turning * Tf]]];   // her body starts to swing through as her hands meet the root
  const HANDS = [[0, [0.2, -0.3, -0.2, -0.12]], [0.3, [0.26, -0.33, 0.02, -0.08]], [0.52, [0.32, -0.42, 0.26, -0.3]], [0.8, [0.33, -0.47, 0.33, -0.43]], [1, atCatch.ik.slice(0, 2).flatMap((c) => [(c.x - catchHips[0]) / S, (c.y - catchHips[1]) / S])]];
  const LEGS = [[0, [1, -1, -0.3, -0.45]], [0.3, [0.9, -0.8, -0.3, -0.65]], [0.6, [0.75, -0.75, -0.22, -0.75]], [0.84, [0.6, -0.75, 0.1, -0.7]], [1, CATCH_LEGS]];
  add('leap', Tf, (u) => {
    const tau = u * Tf, h = flyAt(tau), roll = keyed(LEAN, u)[0], hd = keyed(HANDS, u), lg = keyed(LEGS, u);
    const settle = smoothstep(0.55, 1, u), meet = smoothstep(0.8, 1, u);   // into the hanging pose; her hands onto the root
    const bd = [Math.sin(-roll), Math.cos(roll)], dn = atCatch.along, wr = BODY.grip * S;
    // The place on the root she reaches for: level with her raised hands, coming down the root with her to where they close.
    const down = Math.max(0, catchHips[1] - h[1]);
    const here = rootAt(l1, tTake + tau).p, follow = 0.75 * smoothstep(0.25, 0.7, u) * (1 - meet), gx = (here[0] - hangsAt[0]) * follow, gy = (here[1] - hangsAt[1]) * follow;   // her hands follow the root as it moves in the wind
    const on = (c, k) => { const q = rootAt(l1 + k * S - (1.2 * down * down) / (down + 0.05 * S), tTake + tau); return { ...c, x: q.p[0], y: q.p[1], along: q.dn, w: meet, soft: true }; };
    const free = (limb, dx0, dy0, pole) => ({ limb, x: h[0] + dx0 * S + gx, y: h[1] + dy0 * S + gy, pole, w: 0.95 * (1 - meet) + 0.0001, soft: true });
    const t1 = atCatch.tweaks, to = (from, key) => mix(from, t1[key] || 0, settle);
    return { ...atCatch, layers: [{ clip: 'Ranger_Idle', t: 1.2 }, { clip: 'Ranger_Jump', t: mix(0.8, 1.02, smoothstep(0, 0.85, u)), w: 0.75 * (1 - smoothstep(0.7, 1, u)) }],
      yaw: RIGHT, roll, anchor: { joint: 'Hips', x: h[0], y: h[1] }, hips: h, grip: catchGrip,
      hang: { wrist: [h[0] - bd[0] * HANG * S + mix(bd[0], dn[0], meet) * wr, h[1] - bd[1] * HANG * S + mix(bd[1], dn[1], meet) * wr], phi: -roll, w: settle },
      ik: [free('rightArm', hd[0], hd[1], [mix(-1, -0.2, smoothstep(0.1, 0.5, u)), mix(0, -1, smoothstep(0.1, 0.5, u)), 0.5]), free('leftArm', hd[2], hd[3], [-0.2, -1, -0.5]), on(atCatch.ik[0], HAND_R), on(atCatch.ik[1], HAND_L)],
      hold: { ...atCatch.hold, front: smoothstep(0.3, 0.4, u) },   // (she comes in behind its free end)
      tweaks: { hangLegs: settle, legSwing: to(0, 'legSwing'), shrug: to(0.05, 'shrug'), spine: to(0.02, 'spine'), headPitch: mix(mix(-0.12, 0.02, smoothstep(0, 0.5, u)), t1.headPitch, settle), foot: 0.28 * (1 - settle), tuck: 0,
        gripL: mix(0.12, 1, smoothstep(0.9, 1, u)), gripR: mix(0.12, 1, smoothstep(0.9, 1, u)), turns: legTurns(lg) },
      phase: u < 0.35 ? 'JumpIn' : 'JumpAirborne' };
  }, 'JumpAirborne');
  const tCatch = time;
  ev(tCatch, 'grab');

  let tPushStart = 0, tRel = 0, tAtTree = 0, landV = [0, 0];
  overTheTree();

  // ---- her way on the root: worked out once as mechanics (livingRoot.js), root and ranger together; here it becomes her pose.
  function ride() {
    const G = AIR * G_S, long = st.hang.len / S;
    const hipsAt = (s) => { const q = root.placeAt(inWind(0), 0, s); return [P0[0] + (q.x + TAKE.h * Math.sin(TAKE.ph)) * S, P0[1] + (q.y + TAKE.h * Math.cos(TAKE.ph)) * S]; };
    /** Her jump to a place on the root: one free flight out of the top left corner of the screen. She leaps from there, a little up, over the top of a
     * wide arc and down towards the right, onto the root. */
    const flight = (s) => {
      const to = hipsAt(s), gJ = LEAP.air * g, topY = Math.min(LEAP.top * S, to[1] - 0.5 * S), tRise = Math.sqrt((2 * LEAP.rise * S) / gJ), tFall = Math.sqrt((2 * (to[1] - topY)) / gJ);
      const start = [-LEAP.off * S, topY + LEAP.rise * S], Tf = tRise + tFall, k = -Math.log(LEAP.slow) / Tf, v0 = ((to[0] - start[0]) * k) / (1 - LEAP.slow);   // (px / s as she leaves the corner)
      return { Tf, start, v: [(v0 * LEAP.slow) / S, (gJ * tFall) / S], at: (tau) => [start[0] + (v0 * (1 - Math.exp(-k * tau))) / k, topY + 0.5 * gJ * (tau - tRise) ** 2] };
    };
    const s1 = Math.min(0.4 * long, 0.62), jump = flight(s1), top = (T - 0.21 * S - P0[1]) / S;
    const r = planTravel({ root, blow: inWind, G, hold: s1, start: TAKE, arrive: jump.v, tree: { x: (st.tree - P0[0]) / S - TREE.meet, y: [top + 0.18, top + TREE.low] } });
    const { frames, DT, Ts } = r, last = frames.length - 1;
    // Her legs hang from her hips and swing by themselves: they trail when she speeds up, come through late, and she steadies them.
    const legs = new Float32Array(last + 1);
    { let q = -0.15, w = 0; const p = (k) => frames[clamp(k, 0, last)];
      for (let k = 0; k <= last; k += 1) {
        const m = 6, h = m * DT, ax = (p(k + m).hips[0] - 2 * p(k).hips[0] + p(k - m).hips[0]) / (h * h), ay = (p(k + m).hips[1] - 2 * p(k).hips[1] + p(k - m).hips[1]) / (h * h), cut = k < m || k > last - m ? 0 : 1;
        const lam = p(k).ph + q, dw = (clamp(-ax * cut, -9, 9) * Math.cos(lam) - clamp(G - ay * cut, 0, 14) * Math.sin(lam)) / 0.42 - 16 * (q - 0.06) - 5 * w;
        w += dw * DT; q = clamp(q + w * DT, -0.75, 0.75); legs[k] = q;
      } }
    /** Where she is at a moment of the ride: how the root bends (th, e), her middle and the line to it, her legs. */
    const pick = (tau) => {
      let x = clamp(tau / DT, 0, last); if (Math.abs(x - Math.round(x)) < 1e-5) x = Math.round(x);
      const i = Math.min(last - 1, Math.floor(x)), f = x - i, a = frames[i], b = frames[i + 1], th = new Float64Array(LINKS); for (let k = 0; k < LINKS; k += 1) th[k] = mix(a.th[k], b.th[k], f);
      return { th, e: mix(a.e, b.e, f), hips: [mix(a.hips[0], b.hips[0], f), mix(a.hips[1], b.hips[1], f)], ph: mix(a.ph, b.ph, f), legs: mix(legs[i], legs[i + 1], f) };
    };
    const start = (tau) => smoothstep(0, 0.2, tau);
    /** How fast her hips swing (S / s, + to the right). */
    const speed = (tau) => (pick(tau + 0.05).hips[0] - pick(tau - 0.05).hips[0]) / 0.1;
    const hold = (tau) => {
      const q = pick(tau), on = (s) => { const o = root.placeAt(q.th, q.e, s, s1); return { x: P0[0] + o.x * S, y: P0[1] + o.y * S, dn: [Math.sin(o.dir), Math.cos(o.dir)] }; }, end = tau - Ts, x = tau;
      const yaw = RIGHT, sy = Math.sin(yaw), cy = Math.cos(yaw), front = Math.abs(cy), g0 = on(s1), grip = [g0.x, g0.y], dn = g0.dn, b = -BESIDE * sy, mass = [P0[0] + q.hips[0] * S, P0[1] + q.hips[1] * S];
      // She hangs beside the root, not in line with it. Her arms are in line with the pull on them; from the shoulders down she hangs more upright.
      const arms = Math.atan2(mass[0] - grip[0] - b * dn[1] * S, mass[1] - grip[1] + b * dn[0] * S), lean = arms * Math.abs(arms) / (Math.abs(arms) + 0.25), rise = clamp((end + FLIP.over) / FLIP.over, 0, 1) ** 2, body = arms - (0.5 * start(tau) + 0.3 * rise) * lean;
      const ad = [Math.sin(arms), Math.cos(arms)], bd = [Math.sin(body), Math.cos(body)], wr = BODY.grip * S, z = ROOT_DEPTH + 0.03 * front;
      const hips = [mass[0] + (bd[0] - ad[0]) * BODY.shToHips * S, mass[1] + (bd[1] - ad[1]) * BODY.shToHips * S];
      const p = hangPose(grip, s1 * S, body, 1, 0, { phase: x < 0.18 ? 'RootCatch' : x < 0.28 ? 'Hanging' : 'SwingRight' });
      // Both hands on the root, one above the other, one from each side.
      const hand = (s, side) => { const o = on(s); return { x: o.x, y: o.y, z: z + 0.015 + side * 0.035 * sy + 0.015 * front, fist: 1, along: o.dn, round: { z, r: 0.5 * HELD_THICK * ROOT_THICK * (st.hang.full / S) } }; };
      const elbow = (s) => { const f = front ** 3, ex = 0.55 * sy - s * cy * f, ey = -0.7 * (1 - f) + 0.6 * f;   // in her own, leaning frame
        const n = smoothstep(0.3, 0.95, s * sy), nx = mix(ex, -0.75 * sy, n), ny = mix(ey, -0.25, n);
        return [nx * bd[1] - ny * bd[0], nx * bd[0] + ny * bd[1], mix(0.5 * s * sy + 0.1 * front, 0.8, n)]; };
      p.ik = [{ limb: 'rightArm', ...hand(s1 + HAND_R, 1), pole: elbow(1), w: 1 }, { limb: 'leftArm', ...hand(s1 + HAND_L, -1), pole: elbow(-1), w: 1 }];
      const jerk = (tau - jolted) / clamp(Ts - jolted, 0.1, 0.28), jolt = jerk > 0 && jerk < 1 ? 2 * ROPE.jolt * Math.sin(Math.PI * jerk) * (1 - jerk) : 0;   // the rope snaps tight at her hip: her back gives, her head nods
      p.along = dn; p.hips = hips; p.anchor = { joint: 'Hips', x: hips[0], y: hips[1] }; p.yaw = yaw; p.grip = grip;
      // The root she holds comes forward to her hands: between her arms down to her lower hand, only below it past her chest on the viewer's side.
      p.hold = { y: grip[1], s: s1 * S, low: s1 * S, z, front: 1, out: ROOT_OUT };
      p.hang = { wrist: [mass[0] - ad[0] * HANG * S + dn[0] * wr, mass[1] - ad[1] * HANG * S + dn[1] * wr], phi: arms, w: 1 };
      // Legs: from the stride of the jump into their own swing; before she jumps off she draws them up in front of her. Her back gives with them.
      const load = Math.exp(-9 * x), jumpLegs = Math.exp(-((x / 0.2) ** 2)), knees = smoothstep(-0.3, -0.02, end), swingLeg = q.legs + q.ph - body, fwd = swingLeg * sy * start(tau);
      // While she swings, her legs trail behind, one a little later than the other, the knees giving; at the turning points they come through.
      const free = smoothstep(0.12, 0.36, x) * (1 - knees), v1 = clamp(0.7 * speed(tau) * sy, -1.4, 1.4) * free, v2 = clamp(0.7 * speed(tau - 0.1) * sy, -1.4, 1.4) * free;
      const balance = [-0.5 * v1 + 0.16 * free, -0.5 * Math.max(0, v1) - 0.2 * free, -0.75 * v2 - 0.22 * free, -0.7 * Math.max(0, v2) - 0.12 * free];
      p.tweaks = { ...p.tweaks, legSwing: 0.06 + 0.1 * load + clamp(0.7 * fwd, -0.8, 0.2) * (1 - 0.6 * knees) + 0.25 * knees, shrug: 0.36, tuck: 0.14 * Math.sin(Math.PI * smoothstep(0, 0.4, x)) + 0.7 * knees, turns: legTurns(CATCH_LEGS.map((v, i) => v * jumpLegs + balance[i])),
        headPitch: mix(-0.1, -0.04, smoothstep(0, 0.4, x)) + 0.8 * jolt, headYaw: 0, spine: -0.05 - 0.9 * jolt + 0.14 * knees + 0.22 * clamp(fwd, -0.4, 0.4) - 0.12 * v1, gripL: 1, gripR: 1 };
      return p;
    };
    const turning = (frames[4].ph - frames[0].ph) / (4 * DT);   // how fast her body swings through as she takes it
    /** The root as she moves it, for drawing and for the moment she lets it go. */
    const rootOf = (tau) => { const q = pick(tau); return { th: q.th, e: q.e, held: s1 }; };
    const letGo = () => { const { q, held } = r.leave; return { q: { th: Float64Array.from(q.th), om: Float64Array.from(q.om), e: q.e, ed: q.ed }, held }; };
    return { pose: hold, rootOf, letGo, flight: jump, turning, s1: s1 * S, shift: 0.06, tf: r.tf, Ts, r };
  }

  /** From the root to the tree: she lets go where it has taken her furthest to the right and flies on, both feet meet the tree, her knees give, she turns and pushes off, and turns over once
   * towards the card, tucked, onto its top edge. One movement: every part begins with the speed the last one had. */
  function overTheTree() {
    const { Ts } = swing, gA = AIR * g, dir = [st.tree, 0], Tl = swing.tf;
    const own = swing.pose(Ts), V0 = [0, 1].map((i) => (own.hips[i] - swing.pose(Ts - 0.01).hips[i]) / 0.01), miss = dir[0] - TREE.meet * S - (own.hips[0] + V0[0] * Tl);
    // Her swing alone does not take her quite to the tree: in the last moment on the root she already pulls herself towards it with her arms, so that she leaves it with the speed she then flies at.
    const help = (t) => miss * smooth((t + TREE.pull) / (Tl + TREE.pull));   // (px; t: from the moment she lets go)
    const pose = (tau) => { const p = swing.pose(tau), e = help(tau - Ts); return e === 0 ? p : { ...p, hips: [p.hips[0] + e, p.hips[1]], anchor: { ...p.anchor, x: p.anchor.x + e }, hang: { ...p.hang, wrist: [p.hang.wrist[0] + e, p.hang.wrist[1]] } }; };
    add('swing', Ts, (u) => pose(u * Ts), 'SwingRight');
    const last = pose(Ts), just = pose(Ts - 0.01), tw = last.tweaks, rate0 = (last.roll - just.roll) / 0.01;
    // The leap to the tree: a free flight from her own speed.
    const P1 = [dir[0] - TREE.meet * S, own.hips[1] + V0[1] * Tl + 0.5 * gA * Tl * Tl];
    const leapAt = (t) => [own.hips[0] + V0[0] * t + help(t), own.hips[1] + V0[1] * t + 0.5 * gA * t * t], V1 = [V0[0], V0[1] + gA * Tl];
    const P2 = [dir[0] - TREE.leave * S, P1[1] - TREE.up * S]; const roll1 = -TREE.lean[0], roll2 = -TREE.lean[1], Tt = TREE.time;
    // The flip. Her middle flies one arc; she turns about it. phi: how far she leans forward; off: from her middle to her hips.
    const off = (phi, tk) => [0.1 * S * Math.sin(phi) + 0.07 * S * tk * Math.cos(phi), 0.1 * S * Math.cos(phi) - 0.07 * S * tk * Math.sin(phi)];
    const a = TREE.lean[1], b = 2 * Math.PI + LAND_LEAN, o0 = off(a, 0), o1 = off(b, 0), c0 = [0, 0], cEnd = [landHips[0] - o1[0], landHips[1] - o1[1]];
    // The top of her arc: high enough to come down on the card, and never above the edge of the screen. (up: a little higher where she would come too near to the card's corner, see below)
    const topAt = (up) => Math.min(cEnd[1] - 0.025 * S, c0[1] - 0.05 * S, Math.max(0.28 * S + 3, cEnd[1] - (mix(0.09, 0.2, smoothstep(0.64, 0.9, T / S)) + TREE.over * (1 - smoothstep(0.1, 0.6, (dir[0] - R) / S)) + up) * S));
    let bow = 0, Tf3 = 0, fly = null, m0 = 0, m1 = 0; const arc = (up, lift, close) => { P2[0] = dir[0] - (TREE.leave - close) * S; P2[1] = P1[1] - (TREE.up + lift) * S; c0[0] = P2[0] - o0[0]; c0[1] = P2[1] - o0[1]; const top = topAt(up); Tf3 = Math.sqrt((2 * (c0[1] - top)) / gA) + Math.sqrt((2 * (cEnd[1] - top)) / gA); fly = ballistic(c0, cEnd, Tf3, gA); m0 = TREE.turning * Tf3; m1 = FLIP.land * Tf3; };
    const phiAt = (u) => { const u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b + (u3 - u2) * m1 - FLIP.late * Math.sin(Math.PI * u) ** 2 + 0.55 * smoothstep(0.55, 0.8, u) * (1 - smoothstep(0.8, 1, u)); };
    const tuckAt = (u) => smoothstep(0.02, 0.24, u) * (1 - smoothstep(0.7, 0.96, u));
    const hipsAt = (u) => { const o = off(phiAt(u), tuckAt(u)), c = fly.at(u * Tf3); return [c[0] + o[0] - bow * Math.sin(Math.PI * u) ** 2 * (cEnd[0] - c0[0]), c[1] + o[1]]; };
    // Where the card is home before she jumps, she turns over beside its corner and above it, never through it.
    const overCorner = () => { let worst = -9; FLIP_REACH.forEach((row, k) => { const h = hipsAt(k / 20); for (const [left, below] of row) if (h[1] + below * S > T + 0.03 * S) worst = Math.max(worst, left - (h[0] - R) / S); }); return worst; };
    let lift = 0, close = 0; if (dir[0] - R > 0.6 * S) {   // (she springs a little higher up the trunk, from a little nearer to it, or goes up first and then across: as little of all this as it takes)
      let best = null;
      for (const l of [0, 0.04, 0.08, 0.12]) for (const b of [0, 0.04, 0.08, 0.12]) for (const n of [0, 0.04, 0.08]) { bow = b; arc(0, l, n); const cost = 20 * Math.max(0, overCorner() + 0.005) + l + b + n; if (!best || cost < best[0]) best = [cost, l, b, n]; }
      [, lift, bow, close] = best;
    }
    arc(0, lift, close);
   
    { const h = hipsAt(1), h1 = hipsAt(0.98); landV = [(h[0] - h1[0]) / (0.02 * Tf3), (h[1] - h1[1]) / (0.02 * Tf3)]; }
    const V2 = [0, 1].map((i) => (hipsAt(0.004)[i] - hipsAt(0)[i]) / (0.004 * Tf3));
    // On the tree: from the one speed to the other, through bent knees.
    const herm = (p0, v0, p1, v1, D, u) => { const u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * v0 * D + (3 * u2 - 2 * u3) * p1 + (u3 - u2) * v1 * D; };
    const treeAt = (u) => [0, 1].map((i) => herm(P1[i], V1[i], P2[i], V2[i], Tt, u));
    const feet = TREE.feet.map((e) => { const d = e - 0.6 * lift; return [st.bark(P1[1] + (d - 0.05) * S) - (BODY.ankle - 0.014) * S, P1[1] + d * S]; });
    // She turns from the tree to the card (through the viewer's side) while she pushes off and in the beginning of the flip. t: from the moment her feet meet the tree.
    const turnTo = (t) => mix(RIGHT, LEFT, smoothstep(0.35 * Tt, Tt + 0.26 * Tf3, t));
    const kneePole = (yaw, s) => [0.45 * Math.sin(yaw), 0.9, 0.7 * Math.cos(yaw) + 0.12 * s];
    const boots = (yaw, wR, wL, h) => [{ limb: 'rightLeg', x: feet[0][0] + h[0], y: feet[0][1] + h[1], pole: kneePole(yaw, 1), w: wR, soft: true }, { limb: 'leftLeg', x: feet[1][0] + h[0], y: feet[1][1] + h[1], pole: kneePole(yaw, -1), w: wL, soft: true }];
    // Where her hands go (from her hips, S): right, left. The left one forward to the tree, the right one back, for balance; down as her knees give, and both up and over towards the card as she pushes off.
    const HANDS_T = [[0, [-0.22, -0.17, 0.24, -0.34]], [0.4, [-0.17, -0.1, 0.23, -0.25]], [0.75, [-0.22, -0.2, 0.13, -0.31]], [1, [-0.3, -0.31, -0.06, -0.42]]];
    const freeHands = (h, hd, yaw, w) => [{ limb: 'rightArm', x: h[0] + hd[0] * S, y: h[1] + hd[1] * S, pole: [-0.4 * Math.sin(yaw) - 0.5 * Math.cos(yaw), -1, 0.4], w: w + 0.0001, soft: true }, { limb: 'leftArm', x: h[0] + hd[2] * S, y: h[1] + hd[3] * S, pole: [-0.4 * Math.sin(yaw) + 0.5 * Math.cos(yaw), -1, 0.2], w: w + 0.0001, soft: true }];
    const jumpLayer = (t, w) => ({ clip: 'Ranger_Jump', t, w });
    /** The root she has let go stays behind her. */
    const holdAfter = (since) => (since > 0.38 ? null : { ...last.hold, front: 1 - smoothstep(0.2, 0.38, since), z: mix(last.hold.z, -0.35, smoothstep(0.015, 0.075, since)), out: ROOT_OUT * (1 - smoothstep(0.015, 0.075, since)) });
    ev(time, 'release'); tRel = time;
    // In the air she strides on towards the tree: one knee up in front, the other leg stretched out behind her, her left arm forward, the right one back; then both boots come up in front of her.
    const STRIDE = [[0, last.tweaks.turns.map((v) => v[2])], [0.26, [0.62, -0.55, -0.25, -0.5]], [0.5, [0.8, -0.72, -0.5, -0.62]], [0.74, [0.5, -0.6, 0.1, -0.7]], [1, [0, 0, 0, 0]]];
    const HANDS_L = [[0, [0.08, -0.36, 0.2, -0.38]], [0.45, [-0.2, -0.24, 0.32, -0.42]], [1, HANDS_T[0][1]]];
    add('leap_to_tree', Tl, (u) => {
      const t = u * Tl, h = leapAt(t), k = 1 - smoothstep(0, 0.5, u), open = smoothstep(0, 0.06, t), m = [h[0] - last.hips[0], h[1] - last.hips[1]], roll = herm(last.roll, rate0, roll1, 0.6, Tl, u), reach = smoothstep(0.02, 0.3, u), legsOut = smoothstep(0.5, 0.97, u), mid = 1 - k - smoothstep(0.55, 1, u);
      const hd = keyed(HANDS_L, u), go = 1 - smoothstep(0.01, 0.11, t);
      return { layers: [{ clip: 'Ranger_Idle', t: 1.2 }, jumpLayer(0.9, 0.85 * (1 - k))], yaw: RIGHT - 0.14 * Math.sin(Math.PI * clamp(u, 0, 1)), roll, anchor: { joint: 'Hips', x: h[0], y: h[1] }, hips: h, grip: last.grip, hold: holdAfter(t),
        hang: { ...last.hang, wrist: [last.hang.wrist[0] + m[0], last.hang.wrist[1] + m[1]], phi: last.hang.phi + last.roll - roll, w: 1 - smoothstep(0, 0.6, u) },
        soles: { right: [legsOut, 0, 1], left: [legsOut, 0, 1] },
        ik: [...boots(RIGHT, legsOut, legsOut, [0.75 * (h[0] - P1[0]) - 0.02 * S * (1 - u), 0.85 * (h[1] - P1[1])]), ...last.ik.map((c) => ({ ...c, x: c.x + 0.5 * m[0], y: c.y + 0.5 * m[1], w: go, fist: 1 - open, soft: true })), ...freeHands(h, hd, RIGHT, 0.9 * reach)],
        tweaks: { hangLegs: k, legSwing: mix(tw.legSwing, 0.3, reach) - 0.25 * mid, tuck: mix(tw.tuck, 0.3, reach) - 0.3 * mid, turns: legTurns(keyed(STRIDE, u)), spine: mix(tw.spine, 0.12, reach) + 0.06 * mid, shrug: tw.shrug * k, headPitch: mix(tw.headPitch, 0.05, reach) - 0.12 * mid, foot: 0.3 * mid, gripL: 1 - 0.8 * open, gripR: 1 - 0.8 * open }, phase: 'LeapToTree' };
    }, 'LeapToTree');
    tAtTree = time;
    const onTree = (u, t) => {   // u: 0 … 1 on the tree
      const h = treeAt(u), yaw = turnTo(t), give = Math.sin(Math.PI * clamp(u, 0, 1)) ** 2, hd = keyed(HANDS_T, u);
      return { layers: [{ clip: 'Ranger_Idle', t: 1.2 }, jumpLayer(0.9, 0.85)], yaw, roll: herm(roll1, 0.6, roll2, -TREE.turning, Tt, u), anchor: { joint: 'Hips', x: h[0], y: h[1] }, hips: h, grip: last.grip, hold: holdAfter(Tl + t),
        soles: { right: [1 - smoothstep(0.55, 0.72, u), 0, 1], left: [1, 0, 1] },
        ik: [...boots(yaw, 1 - smoothstep(0.55, 0.85, u), 1, [0, 0]), ...freeHands(h, hd, yaw, 0.9)],
        tweaks: { legSwing: 0.3, tuck: 0.3 + 0.5 * smoothstep(0.55, 1, u), spine: 0.12 + 0.22 * give, headPitch: 0.05 + 0.12 * give, headYaw: -0.4 * smoothstep(0.1, 0.45, u) * (1 - smoothstep(0.6, 1, u)), foot: 0, gripL: 0.2, gripR: 0.2 }, phase: 'TreePush' };
    };
    add('on_the_tree', Tt, (u) => onTree(u, u * Tt), 'TreePush');
    const off0 = onTree(1, Tt);
    tPushStart = time;
    const down = Math.min(1, 0.7 / Tf3);   // (in a longer flip her feet reach for the card no earlier before the landing)
    add('flip_to_card', Tf3, (u) => {
      const tau = u * Tf3, h = hipsAt(u), phi = phiAt(u), roll = -phi, land = smoothstep(0.74, 1, u), feet2 = smoothstep(1 - 0.4 * down, 1 - 0.12 * down, u), above = 0.075 * S * (1 - smoothstep(0.72, 0.99, u)), curl = smoothstep(0, 0.2, u) * (1 - 0.45 * smoothstep(0.6, 0.8, u) - 0.55 * smoothstep(0.82, 1, u)), away = 1 - smoothstep(0, 0.07, tau), yaw = turnTo(Tt + tau);
      const jt = mix(0.9, 1.1, u), fw = [-Math.cos(phi), Math.sin(phi)], dn = [Math.sin(phi), Math.cos(phi)];   // her own forward and down, on screen
      // Her left knee stays in front of her own body while she still turns, and goes down for the half-kneel only as she comes down.
      const late = smoothstep(0.82, 1, u), kneel = [0, 1].map((i) => mix((i ? -1 : 1) * (fw[i] - 0.5 * dn[i]), POLE_KNEEL[i], late)).concat(0);
      // Her hands swing over, hold her shins while she is tucked, and open again for the landing.
      const shin = (limb, to, z) => ({ limb, to, dx: (0.045 * fw[0] + 0.05 * dn[0]) * S, dy: (0.045 * fw[1] + 0.05 * dn[1]) * S, pole: [0.4 * dn[0] - 0.5 * fw[0], -(0.4 * dn[1] - 0.5 * fw[1]), z], w: 0.92 * smoothstep(0.14, 0.36, u) * (1 - smoothstep(0.54, 0.76, u)), soft: true });
      const m = [h[0] - P2[0], h[1] - P2[1]];
      return { layers: [{ clip: 'Ranger_Idle', t: 1.2 }, { clip: 'Ranger_Jump', t: jt, w: 0.85 * (1 - land) }, { clip: 'Ranger_Jump', t: jt, w: 0.85 * land, mask: 'arms' }], yaw, roll,
        anchor: { joint: 'Hips', x: h[0], y: h[1] }, hips: h, grip: last.grip, hold: holdAfter(Tl + Tt + tau),
        soles: away > 0 ? { right: [0, 0, 1], left: [away, 0, 1] } : { right: [land, 0], left: [land, HEEL_UP] },
        ik: [...(away > 0 ? [{ ...off0.ik[1], x: off0.ik[1].x + 0.4 * m[0], y: off0.ik[1].y + 0.4 * m[1], w: away, soft: true }] : []),
          { limb: 'rightLeg', x: footLand[0][0], y: footLand[0][1] - above, pole: POLE_LEG, w: feet2, soft: true }, { limb: 'leftLeg', x: footLand[1][0], y: footLand[1][1] - above, pole: kneel, w: feet2, soft: true },
          ...freeHands(h, HANDS_T[3][1], yaw, 0.9 * (1 - smoothstep(0, 0.2, u))), shin('rightArm', 'RightLeg', -0.6), shin('leftArm', 'LeftLeg', 0.6)],
        tweaks: { tail: tailClear(land), tuck: mix(0.8, FLIP.tuck, smoothstep(0, 0.18, u)) * (1 - smoothstep(0.7, 0.96, u)), legSwing: mix(0.3, 0.35, smoothstep(0, 0.6, u)), turns: legBase(0),
          spine: mix(0.12, 0, smoothstep(0, 0.4, u)) + 0.62 * curl + 0.16 * land, headPitch: mix(0.05, 0, smoothstep(0, 0.3, u)) + 0.4 * curl - 0.1 * land, foot: 0.3 * smoothstep(0, 0.4, u) * (1 - land), gripL: 0.2 + 0.3 * curl, gripR: 0.2 + 0.3 * curl },
        phase: u < 0.8 ? 'FlipToCard' : 'LandingPrep' };
    }, 'FlipToCard');
  }

  // ---- the rope and the card. The rope is on her harness from her first jump and hangs loose behind her, back to the card outside the screen; it is drawn tighter and tighter. When she
  // has almost reached the root (the place where she is decides, not a clock) it is taut: from that moment on it pulls the card in, on the root and through her leap, and the card comes to
  // rest in its place before her feet meet the tree. The rope is on both of them until she has landed.
  const tLands = time, tTurn = tRel;
  // It is taut when she has almost reached the root: it hangs on where she is, not on a clock.
  const toRoot = (t) => { const h = flyAt(t - tTake); return Math.hypot(h[0] - catchHips[0], h[1] - catchHips[1]) / S; };
  let tTaut = tCatch; while (tTaut > tTake + 0.5 * Tf && toRoot(tTaut - 0.005) < ROPE.near) tTaut -= 0.005;
  const tRope = tCome, tSlack = tPushStart, tOff = tLands + ROPE.off, tIn = tOff + ROPE.back;
  // The card is at rest in its place before her feet meet the tree; on narrow screens, where she hangs in front of that place, as soon as she leaves it free.
  const rests = [tAtTree - PULL_IN.early, tAtTree - 0.02, tAtTree + 0.15, tPushStart, tPushStart + 0.3 * (tLands - tPushStart), tPushStart + 0.6 * (tLands - tPushStart), tLands - 0.02]; let tStop = 0, tow = null;
  const near = tTaut;
  for (const later of PULL_IN.later) for (const at of rests) {   // (later: and there the rope may be longer, so that it is taut only a little after she has the root)
    if (tow && (tow.best.bad <= 0.001 || at - near - later < 0.9)) continue;
    const way = cardWay(near + later, at, at > tAtTree ? PULL_IN.most[1] : PULL_IN.most[0]); for (let t = at; t < tLands; t += 1 / 60) way.best.bad = Math.max(way.best.bad, roomFor(t) - PULL_IN.gap);   // (and it is clear of her there, too)
    if (!tow || way.best.bad < tow.best.bad - 0.002) { tow = way; tStop = at; tTaut = near + later; }
  }
  jolted = Math.max(0, tTaut - tCatch);
  const towAt = tow.at, tEase = Math.min(tSlack - 0.36, tStop - 0.3 * tow.brake);   // (as the card comes to rest there is nothing left to pull)
  let tEnter = tTaut; while (tEnter < tLands && st.R + towAt(tEnter) < 0) tEnter += 0.01;
  let tSeen = tEnter; while (tSeen < tLands && st.R + towAt(tSeen) < 0.32 * S) tSeen += 0.01;   // (then so much of it is on the screen that one sees it plough through the wet leaves)
  ev(tRope, 'ropeStart'); ev(tTaut, 'ropeTaut'); ev(tSeen, 'cardStart'); ev(tOff, 'ropeOff'); ev(tIn, 'ropeGone'); ev(tStop - 0.5 * tow.brake, 'cardStop');
  /** How far left of its place (S) the card has to be at a moment so that she never touches it: as long as she is not up above its top edge. */
  function roomFor(t) {
    const hipsAt = (time) => { const sg = segs[segs.findIndex((s) => time < s.t1)]; return sg.fn(clamp((time - sg.t0) / sg.dur, 0, 1), time).hips; }, flip = tLands - tPushStart;
    if (t < tPushStart) { const x = t - tAtTree, list = REACH.tree; let k = 1; while (k < list.length - 1 && x > list[k][0]) k += 1; const [a, b] = [list[k - 1], list[k]]; return mix(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0]), 0, 1)) - (hipsAt(t)[0] - R) / S; }
    if (!roomFor.flip) roomFor.flip = FLIP_REACH.map((row, k) => { const h = hipsAt(tPushStart + (k / 20) * flip); let need = -9; for (const [left, below] of row) if (h[1] + below * S > T + 0.03 * S) need = Math.max(need, left - (h[0] - R) / S); return need; });
    const u = ((t - tPushStart) / flip) * 20, k = Math.floor(u), [a, b] = [roomFor.flip[k] ?? -9, roomFor.flip[k + 1] ?? -9]; return a < -8 || b < -8 ? (u - k < 0.5 ? a : b) : mix(a, b, u - k);
  }
  /** Its way (px) at every moment from t0 (the rope is taut) to its rest at tS: worked out once. Of the ways that stay clear of her, the best. */
  function cardWay(t0, tS, most) {
    const D = Math.abs(dx) / S, H = 1 / 60, stop = tS - t0, h = 1 / 240, n = Math.ceil(stop / h), needs = Array.from({ length: Math.ceil(stop / H) + 1 }, (_, i) => roomFor(t0 + i * H) + PULL_IN.gap), turn0 = PULL_IN.turn;
    /** Its speed: the jerk of the rope and the first, even pull (for a speed of 1), and how her swing to the right takes over from it. */
    const slow = (t) => smooth(t / PULL_IN.jerk) * (1 + PULL_IN.kick * Math.exp(-t / 0.22)), strong = (up, t, turn) => smooth((t - turn) / up) * Math.exp(-PULL_IN.drag * Math.max(0, t - turn - up));
    const S1 = new Float64Array(n + 2); for (let i = 1; i <= n + 1; i += 1) S1[i] = S1[i - 1] + slow((i - 0.5) * h) * h;
    let best = null;
    if (D > 0.01) for (const wait of PULL_IN.wait) for (const up of PULL_IN.up) {
      const turn = turn0 + wait; if (best && best.wait < wait && best.bad === 0 && best.V1 >= 0.5) break;
      const X = new Float64Array(n + 2); for (let i = 1; i <= n + 1; i += 1) X[i] = X[i - 1] + strong(up, (i - 0.5) * h, turn) * h;
      for (const brake of PULL_IN.brakes) {
        const nB = Math.round((stop - brake) / h), len = (n - nB) * h; if (nB * h < turn + 0.8 * up) continue;
        for (const V1 of PULL_IN.start) {   // (V1 + (V2 - V1) * strong)
          const a = V1 * (S1[nB] - X[nB]), sB = strong(up, nB * h, turn), vB0 = V1 * (slow(nB * h) - sB), V2 = (D - a - vB0 * len * BRAKE(0)) / (X[nB] + sB * len * BRAKE(0)), vB = vB0 + V2 * sB;
          if (V2 < V1 || V2 > most) continue;
          let bad = 0; for (let i = 0; i < needs.length; i += 1) { const k = Math.min(n, Math.round((i * H) / h)); bad = Math.max(bad, needs[i] - (k <= nB ? D - (V1 * (S1[k] - X[k]) + V2 * X[k]) : vB * len * BRAKE((k - nB) / (n - nB)))); }
          const cost = 40 * bad + 0.2 * V2 * V2 + 1.5 * (V1 - 1.1) ** 2 + 0.015 * (V2 / brake) ** 2 + 0.5 * wait + 0.02 * ((V2 - V1) / up) ** 2;
          if (!best || cost < best.cost) best = { cost, wait, V1, V2, up, turn, brake, bad, nB };
        }
      }
    }
    if (!best) best = { V1: 1, V2: 1, up: 0.5, turn: turn0, brake: 0.3, bad: D > 0.01 ? 9 : 0, nB: Math.round((stop - 0.3) / h) };   // (no way fits this time: the worst answer, so that a later rest is taken; at the very last an even pull, never a jump)
    const { V1, V2, up, turn, brake, nB } = best, len = (n - nB) * h, x = new Float64Array(n + 2), v = (t) => V1 * slow(t) + (V2 - V1) * strong(up, t, turn);
    for (let i = 1; i <= nB; i += 1) x[i] = x[i - 1] + v((i - 0.5) * h) * h;
    const vB = v(nB * h), end = Math.max(1e-6, x[nB] + vB * len * BRAKE(0));
    for (let i = nB + 1; i <= n + 1; i += 1) x[i] = end - vB * len * BRAKE((i - nB) / (n - nB));
    const k = Math.abs(dx) / end, sign = Math.sign(dx);
    const read = (list, t, before, after) => { const f = (t - t0) / h; if (f <= 0) return before; if (f >= n) return after; const i = Math.floor(f); return mix(list[i], list[i + 1], f - i); };
    return { at: (t) => sign * (Math.abs(dx) - k * read(x, t, 0, end)), v: V2, brake, best };
  }

  // ---- the landing: contact, the knees and hips absorb it (a slight forward lean), a hand touches down for balance
  // Low, but open: the hips stay above the kneeling knee and the chest stays up.
  const squatHips = [landX + 0.02 * S, T - 0.226 * S];
  const kneelHips = [landX + 0.01 * S, T - 0.236 * S];
  const tLand = SIT.land;
  const landEnd = kneelHips;
  const leanAt = (u) => LAND_LEAN + 0.08 * Math.sin(Math.PI * smoothstep(0, 0.8, u)) + FLIP.land * u * tLand * Math.exp((-u * tLand) / 0.045) * (1 - u);   // (the turn of the flip ends in her knees and back)
  const kneelFeet = (wR, wL) => [{ limb: 'rightLeg', x: footLand[0][0], y: footLand[0][1], pole: POLE_LEG, w: wR, soft: true }, { limb: 'leftLeg', x: footLand[1][0], y: footLand[1][1], pole: POLE_KNEEL, w: wL, soft: true }];
  // Her right hand rests on her front knee; the left arm hangs, a little back, for balance.
  const kneeHand = (w) => ({ limb: 'rightArm', to: 'RightLeg', dx: 0.016 * S, dy: -0.0655 * S - 0.05 * S * Math.sin(Math.PI * w), out: 0.07 * S * Math.sin(Math.PI * w), pole: [0.6, -0.5, -0.6], w, soft: true });
  // ---- the card gives a little under her weight as she lands and comes back up. liftAt: how much lower than its resting place it is.
  const tUp = time + 0.28, tHome = time + (low ? 1.62 : 0.7);
  const liftAt = (t) => { const d = t - tLands, dip = d <= 0 ? 0 : 0.03 * S * Math.exp(-d / 0.11) * Math.sin(13 * d) * (1 - smoothstep(0.45, 0.68, d)); return dip + low * (1 - minJerk((t - tUp) / (tHome - tUp))); };
  const onCard = (fn) => ((u, t) => {
    const p = fn(u, t), d = liftAt(t), dn = (c) => (c.y === undefined ? c : { ...c, y: c.y + d });
    return { ...p, anchor: { ...p.anchor, y: p.anchor.y + d }, hips: [p.hips[0], p.hips[1] + d], ik: p.ik.map((c) => (c.next ? { ...c, next: dn(c.next) } : dn(c))) };
  });

  add('land', tLand, onCard((u) => {
    const down = smoothstep(0, 0.4, u), up = smoothstep(0.4, 1, u);
    const tau = u * tLand, lag = 0.6 * landV[0] * tau * Math.exp(-tau / 0.07), sink = 0.6 * landV[1] * tau * Math.exp(-tau / 0.045);   // her body goes on a little over her feet, and down into her knees
    const h = [mix(mix(landHips[0], squatHips[0], down), kneelHips[0], up) + lag, mix(mix(landHips[1], squatHips[1], down), kneelHips[1], up) + sink];
    // Arms: still reaching forward from the leap at contact, then they come down (the left one last).
    return { layers: [{ clip: 'Ranger_Idle', t: 1.2 }, { clip: 'Ranger_Jump', t: 1.1, w: 0.85 * (1 - smoothstep(0.05, 0.5, u)), mask: 'rightArm' }, { clip: 'Ranger_Jump', t: 1.1, w: mix(0.85, 0.5, smoothstep(0.15, 0.95, u)), mask: 'leftArm' }], yaw: LEFT, roll: -leanAt(u),
      anchor: { joint: 'Hips', x: h[0], y: h[1] }, hips: h,
      tweaks: { tail: tailClear(1), spine: 0.16 + 0.08 * Math.sin(Math.PI * smoothstep(0, 0.8, u)) + 0.08 * smoothstep(0.3, 1, u), headPitch: -0.1 - 0.24 * down, gripL: 0.2, gripR: 0.2 * (1 - down) },
      soles: { right: [1, 0], left: [1, HEEL_UP] },
      ik: [...kneelFeet(1, 1), kneeHand(smoothstep(0, 0.45, u))],
      phase: 'LandingAbsorb' };
  }), 'LandingAbsorb');
  ev(time - tLand + 0.01, 'dust', { x: landX, y: T + low, n: 5 });

  // ---- into the seat: she turns to the viewer and lowers herself onto the edge, legs going over it, hands to the edge
  // Palms resting on the edge just beside her thighs (relaxed, not braced wide).
  // The wrists sit a palm's height above the edge, so the arms stay a little bent (relaxed) with her back upright.
  const SEAT_HAND = { x: 0.133 * S, y: T - 0.049 * S, pole: [0.55, -0.2, -1] };
  const seatHands = (x, w) => [{ limb: 'leftArm', x: x + SEAT_HAND.x, y: SEAT_HAND.y, pole: SEAT_HAND.pole, depth: 'hips', ease: true, w },
    { limb: 'rightArm', x: x - SEAT_HAND.x, y: SEAT_HAND.y, pole: [-SEAT_HAND.pole[0], SEAT_HAND.pole[1], SEAT_HAND.pole[2]], depth: 'hips', ease: true, w }];
  const seatHips = [seatX, T - 0.057 * S];
  const tSitDown = SIT.down;
  add('sit_down', tSitDown, onCard((u) => {
    const f = smoothstep(0, 0.9, u), turn = smoothstep(0.08, 0.72, u), sit = smoothstep(0.15, 0.8, u);
    const h = [mix(landEnd[0], seatHips[0], f), mix(landEnd[1], seatHips[1], smoothstep(0.1, 0.82, u))];
    const wL = 1 - smoothstep(0.12, 0.55, u), wR = 1 - smoothstep(0.2, 0.62, u);   // the left leg goes over the edge first
    const sh = seatHands(h[0], 1), hl = smoothstep(0.15, 0.7, u), hr = smoothstep(0, 0.78, u), hu = Math.sin(Math.PI * hr ** 0.7);
    // Her left hand goes down to the edge while she turns; the right one goes from the knee, round the outside of the thigh, to the edge.
    return { layers: [{ clip: 'Ranger_Idle', t: 1.2 }, { clip: 'Ranger_Sitting', t: 0.8, w: smoothstep(0, 0.22, u), mask: 'legs' }, { clip: 'Ranger_Jump', t: 1.1, w: 0.5, mask: 'leftArm' }, { clip: 'Ranger_Sitting', t: 0.8, w: sit }],
      yaw: LEFT * (1 - turn), roll: -leanAt(1) * (1 - turn), anchor: { joint: 'Hips', x: h[0], y: h[1] }, hips: h, seat: u > 0.85,
      soles: { right: [wR, 0], left: [wL, HEEL_UP] },
      tweaks: { handDrop: 0.15 * smoothstep(0.55, 0.95, u), tail: tailClear(1), sitLegs: sit, turns: seatUpright(sit), spine: 0.24 * (1 - f), headPitch: -0.34 * (1 - turn), gripL: 0.2 + 0.1 * f, gripR: 0.3 * f },
      ik: [...kneelFeet(wR, wL), { ...sh[0], w: hl, soft: true }, { ...kneeHand(1), ease: true, out: 0.12 * S * hu, next: { ...sh[1], k: hr, lift: 0.07 * S * hu } }], phase: 'SitDown' };
  }), 'SitDown');
  add('sit', SIT.settle, onCard((u) => ({ layers: [{ clip: 'Ranger_Sitting', t: 0.8 }], yaw: 0, anchor: { joint: 'Hips', x: seatX, y: seatHips[1] + 0.012 * S * Math.sin(Math.PI * u) },
    hips: seatHips, seat: true, tweaks: { handDrop: 0.15, tail: tailClear(1), sitLegs: 1, gripL: 0.3, gripR: 0.3, legL: SEAT_LEG_L * smooth(u), legR: SEAT_LEG_R * smooth(u), spine: 0.05 * smooth(u), turns: SEATED }, ik: seatHands(seatX, 1), phase: 'Sit' })), 'Sit');
  ev(time, 'seated');

  events.sort((a, b) => a.t - b.t);
  return { segs, events, tIdle: time, tow: { dx0: dx, dy0: dy, t40: tTaut, tC: tStop, tEnter, tHome, at: towAt, v: tow.v, best: tow.best, roomFor }, rope: { tStart: tRope, tTaut, tEase, tSlack, tOff, tIn, tTurn }, tLands, liftAt, tCatch, tCome, tTake, P0, l1, root, air, rootAng, twistAt, swing, tRel, tAtTree, tPush: tPushStart, Tf, seatHands };
}

// ---------------------------------------------------------------- particles

function seeded(seed) { let v = seed >>> 0; return () => { v = (v * 1664525 + 1013904223) >>> 0; return v / 4294967296; }; }
// Kinds: dust (soft puff), grit (soil crumb), leaf (tumbling leaf), splash (wet soil droplet), streak (motion dust).
const KIND = { dust: 0, grit: 1, leaf: 2, splash: 3, streak: 4 };
function particle(list, o) { if (list.length < 220) list.push({ rot: 0, spin: 0, sway: 0, phase: 0, ...o, max: o.life }); }
function stepParticles(list, dt, S) {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const p = list[i];
    p.life -= dt;
    if (p.life <= 0) { list.splice(i, 1); continue; }
    if (p.kind === 'leaf') {
      p.phase += dt * (3 + p.sway);
      p.vx += Math.cos(p.phase) * 0.9 * S * dt; p.vx *= Math.exp(-2.2 * dt);
      p.vy += 0.5 * S * dt; p.vy *= Math.exp(-2.6 * dt);
      p.rot += p.spin * dt + Math.sin(p.phase) * 1.2 * dt;
    } else {
      const drag = p.kind === 'grit' || p.kind === 'splash' ? 1.1 : p.kind === 'streak' ? 6 : 3.4;
      p.vx *= Math.exp(-drag * dt); p.vy *= Math.exp(-drag * dt);
      p.vy += (p.kind === 'grit' || p.kind === 'splash' ? 5 : p.kind === 'streak' ? 0 : -0.04) * S * dt;
    }
    p.x += p.vx * dt; p.y += p.vy * dt;
  }
}

// ---------------------------------------------------------------- the intro

export function createIntro(stageIn, { settled = false, clips = {} } = {}) {
  let st = stageIn, plan = null, t = 0, evIndex = 0, finished = false;
  let root = null;
  const particles = [];
  let rand = seeded(5);
  let focus = null, pointer = null, pointerT = -10;
  const look = { yaw: 0, pitch: 0, vy: 0, vp: 0 };
  let emitAcc = { grit: 0, dust: 0, streak: 0, leaf: 0 };
  let rope = null;   // the pulling rope, from her first jump until it is drawn back in
  let cardSkip = null;   // { t, dx, dy }: the card glides home when the intro is skipped
  let skipped = false, hiStop = null;   // the hello belongs to the whole intro only
  let held = 0;   // how long her start has waited for the root to come round (s)
  let reaction = null;   // { kind, t0 }: a small response to the form (submitting, a sign-in error)

  function setup(next) {
    st = next; t = 0; evIndex = 0; finished = false; skipped = false; hiStop = null; particles.length = 0; rand = seeded(5);
    emitAcc = { grit: 0, dust: 0, streak: 0, leaf: 0 }; cardSkip = null; rope = null;
    const waited = plan ? plan.air.waited : 0;   // (the root goes on from where it is)
    plan = st.mode === 'none' ? null : buildPlan(st, clips); if (plan) plan.air.waited = waited;
    root = plan ? makeRoot() : null;
    if (plan && !settled) stepRoot(0, 0);
  }
  function goEnd() {
    if (!plan) { finished = true; return; }
    t = plan.tIdle + 0.01; rope = null; evIndex = plan.events.length; finished = true; particles.length = 0; skipped = true;
    root = makeRoot(settled ? null : t);
  }

  const segIndex = (time) => {
    const s = plan.segs;
    if (time >= plan.tIdle) return -1;
    let lo = 0, hi = s.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s[mid].t0 <= time) lo = mid; else hi = mid - 1; }
    return lo;
  };
  /** Her pose at a moment. Asked for several times in every step of the rope: the last ones are kept. */
  const kept = [{ t: NaN }, { t: NaN }]; let turnOf = 0;
  function actorAt(time) {
    if (!plan || segIndex(time) < 0) return workOut(time);   // (seated she also follows the pointer and the form)
    for (const k of kept) if (k.t === time && k.plan === plan && k.skip === skipped) return k.a;
    const k = kept[turnOf]; turnOf = 1 - turnOf; k.t = NaN; k.a = workOut(time); k.plan = plan; k.skip = skipped; k.t = time; return k.a;
  }
  function workOut(time) {
    if (!plan) return null;
    const i = segIndex(time);
    if (i < 0) return idleActor(time);
    const s = plan.segs[i];
    return s.fn(clamp((time - s.t0) / s.dur, 0, 1), time);
  }

  // Seated on the top edge, hands on the edge beside her: breathing, small leg swings and foot movements, now and then a
  // posture shift, a glance at the form or out at the forest; her head and eyes follow the pointer a little, look down
  // at the field being typed in (and politely away from a password); a nod and a small raised hand when the form is sent.
  function idleActor(time) {
    const x = st.seat.x, since = time - plan.tIdle;
    const live = settled ? 0 : 1;
    const legAmp = live * smoothstep(0.4, 1.6, since);
    const cycle = (time % 7.3) / 7.3;
    const env = smoothstep(0.05, 0.2, cycle) * (1 - smoothstep(0.55, 0.75, cycle));
    const shiftC = ((time + 4) % 11) / 11;
    const shift = live * smoothstep(0.0, 0.1, shiftC) * (1 - smoothstep(0.18, 0.3, shiftC));
    const settle = smoothstep(0, 0.9, since);   // the idle's own movements grow in, so nothing jumps as she settles
    const breathe = live * settle * Math.sin(time * 1.6);
    // Ranger_Sitting kicks each leg up to horizontal: the body rests on its calmest frame and only a fifth of that leg
    // swing is kept, for a subtle, natural movement of the hanging legs.
    const layers = [{ clip: 'Ranger_Sitting', t: 0.8 }, { clip: 'Ranger_Sitting', t: since * 0.8, loop: true, w: 0.22 * live * settle, mask: 'legs' }];
    let nod = 0, handOn = 1;
    // Seated, she says hi to the viewer: her right hand comes up beside her face, waves, and goes back to the edge. (Not when the form is already in use.)
    if ((focus || reaction) && hiStop === null) hiStop = time;
    const hiK = live && !skipped ? smoothstep(HI[0], HI[0] + 0.5, since) * (1 - smoothstep(HI[1] - 0.55, HI[1], since)) * (hiStop === null ? 1 : 1 - smoothstep(0, 0.3, time - hiStop)) : 0;
    // From the edge, out to the side and up beside her face.
    const hiWave = Math.sin(2 * Math.PI * 1.75 * (since - HI[0] - 0.4)) * smoothstep(HI[0] + 0.35, HI[0] + 0.6, since) * (1 - smoothstep(HI[1] - 0.75, HI[1] - 0.45, since));
    const arc = Math.sin(Math.PI * hiK), hello = { x: mix(x - 0.133 * st.S, x - (0.2 + 0.035 * hiWave) * st.S, hiK) - 0.075 * arc * st.S, y: mix(st.card.top - 0.049 * st.S, st.card.top - (0.415 - 0.006 * Math.abs(hiWave)) * st.S, hiK),
      dz: 0.08 * hiK + 0.05 * arc, pole: [mix(-0.55, -0.75, hiK), mix(-0.2, -1, smoothstep(0, 0.5, hiK)), mix(-1, 0.1, smoothstep(0, 0.6, hiK))], w: 1 };
    if (reaction && reaction.kind === 'submit') {
      const k = t - reaction.t0;
      if (k < 1.3) {
        handOn = 1 - smoothstep(0, 0.35, k) * (1 - smoothstep(0.85, 1.3, k));   // her hand leaves the edge and comes back
        layers.push({ clip: 'Wave', t: 0.25 + k * 0.6, w: 0.45 * Math.sin(Math.PI * clamp(k / 1.3, 0, 1)), mask: 'rightArm' });
        nod = 0.18 * Math.sin(Math.PI * clamp(k / 0.6, 0, 1));
      }
    }
    const hands = plan.seatHands(x, 1);
    return {
      layers, yaw: 0, anchor: { joint: 'Hips', x, y: st.card.top - 0.057 * st.S }, hips: [x, st.card.top - 0.057 * st.S], seat: true,
      tweaks: { handDrop: 0.15, tail: tailClear(1), sitLegs: 1, turns: SEATED, legL: SEAT_LEG_L + legAmp * 0.2 * Math.sin(time * 2.1) * env, legR: SEAT_LEG_R - legAmp * 0.2 * Math.sin(time * 2.1 + 0.9) * env, spine: 0.05,
        foot: live * settle * (0.18 + 0.1 * Math.sin(time * 1.3)), headYaw: live * settle * look.yaw, headPitch: live * (settle * look.pitch + nod), eyeYaw: live * look.yaw, eyePitch: live * look.pitch,
        breathe, shrug: live * settle * 0.03 * (breathe + 1), sway: live * settle * (0.012 * Math.sin(time * 0.6) + 0.006 * Math.sin(time * 1.37 + 1) + 0.03 * shift) },
      ik: [hands[0], hiK > 0 ? { ...hands[1], ...hello } : { ...hands[1], w: handOn, soft: true }],
      ...(hiK > 0 ? { hi: { w: hiK, tilt: 0.05 - 0.3 * hiWave }, phase: 'Greeting' } : {}),
    };
  }

  // ---- the card's offset: waiting beyond the left edge, gliding in from the left, or home when the intro is skipped
  function cardOffset(time) {
    if (!plan) return { dx: 0, dy: 0, tilt: 0 };
    if (cardSkip) { const k = 1 - smooth((time - cardSkip.t) / 0.4); return { dx: cardSkip.dx * k, dy: cardSkip.dy * k, tilt: cardSkip.tilt * k }; }
    const tow = plan.tow;
    if (time <= tow.t40) return { dx: tow.dx0, dy: tow.dy0, tilt: 0 };
    return { dx: tow.at(time), dy: plan.liftAt(time), tilt: 0 };   // (quite straight, never turned: only so its letters and lines stay sharp while it moves)
  }
  const hasTow = () => plan && (plan.tow.dx0 !== 0 || plan.tow.dy0 !== 0);

  // ---- the pulling rope: a line of points from its hook (the first) to the ring on her belt, at her right hip (the last). While both ends are held it is a string
  // between them: it has weight, sags, shakes and lags behind by itself (sag: how far below the straight way each point is), the less the tighter it is drawn.
  // Off the card it is a chain that she draws in at her hip.
  /** The ring on the card's right border that the hook is in. */
  function ringAt(time) {
    const o = cardOffset(time), c = st.card, B = Math.min(st.H, c.bottom), cx = (c.left + c.right) / 2, cy = (c.top + c.bottom) / 2, x = c.right + RING_OUT * st.S - cx, y = Math.min((c.top + B) / 2, c.top + st.S) - cy, co = Math.cos(o.tilt), si = Math.sin(o.tilt);
    return [cx + o.dx + x * co - y * si, cy + o.dy + x * si + y * co];
  }
  /** Her right hip on screen (the scene then puts the rope's end exactly on her belt). */
  function hipAt(a) {
    const m = st.S / 1.76, x = (HIP[0] * Math.cos(a.yaw) + HIP[2] * Math.sin(a.yaw)) * m, y = HIP[1] * m, c = Math.cos(a.roll || 0), n = Math.sin(a.roll || 0);
    return [a.hips[0] + x * c - y * n, a.hips[1] - x * n - y * c];
  }
  function startRope(time) {
    const a = actorAt(time), h = a && a.hips ? hipAt(a) : null; if (!h) return;
    const n = ROPE.nodes, all = (v) => new Float64Array(n).fill(v);
    rope = { n, x: all(h[0]), y: all(h[1]), ox: all(h[0]), oy: all(h[1]), sag: all(0), sagV: all(0), hip: h, len: 0, lenOff: 0, clock: time, free: false, fade: null };
    const ends = ropeEnds(time), d = Math.hypot(ends[0][0] - ends[1][0], ends[0][1] - ends[1][1]); for (let i = 1; i < n - 1; i += 1) { const f = i / (n - 1); rope.sag[i] = 4 * ROPE.loose * d * f * (1 - f); }   // it hangs loose between them as she jumps
    layRope(ends);
  }
  /** Its two ends at a moment while it is held: the ring on the card and her hip. */
  function ropeEnds(time) { const a = actorAt(time); return [ringAt(time), a && a.hips ? hipAt(a) : rope.hip]; }
  /** It runs on a clock of its own, in equal steps, so that it moves the same on every screen; its ends are always exactly where they belong. */
  function stepRope(time) {
    const R = plan.rope; if (time > R.tIn + 0.14) { rope = null; return; }
    while (rope.clock + ROPE_STEP <= time) { rope.clock += ROPE_STEP; if (rope.clock < R.tSlack) holdRope(rope.clock); else hangRope(rope.clock); }
    if (time < R.tSlack) layRope(ropeEnds(time));
  }
  /** Its points between its two ends, as far below the straight way as it hangs. */
  function layRope([end, h]) {
    const { n, x, y, sag } = rope; let len = 0; rope.hip = h; rope.hook = end;
    for (let i = 0; i < n; i += 1) { const f = i / (n - 1); x[i] = mix(end[0], h[0], f); y[i] = mix(end[1], h[1], f) + sag[i]; if (i) len += Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]); }
    rope.len = len; rope.lenOff = len;
  }
  /** How hard it is drawn, 0 (it hangs loose) … 1 (taut): more and more from her jump to the moment it is taut; then the pull; loose as the card runs on by itself. */
  function pullAt(time) {
    const R = plan.rope, u = clamp((time - R.tStart) / (R.tTaut - 0.1 - R.tStart), 0, 1);
    return Math.max(0.62 * (0.35 * u + 0.65 * u * u), smoothstep(R.tTaut - 0.14, R.tTaut, time)) * (1 - smoothstep(R.tEase, R.tEase + 0.2, time));
  }
  /** How deep it hangs then (in lengths of the way it spans). */
  function hangAt(time) {
    const R = plan.rope, u = smoothstep(R.tStart, R.tTaut - 0.1, time), slack = mix(ROPE.loose, ROPE.firm, u);
    return mix(slack, 0.0025, smoothstep(R.tTaut - 0.14, R.tTaut, time)) + 0.11 * smoothstep(R.tEase, R.tSlack, time);   // (her feet are on the tree and the card slides on towards her: it sags)
  }
  /** One step while both ends are held. hang: how far its middle hangs, as a part of its length. */
  function holdRope(time) {
    const S = st.S, n = rope.n, { sag, sagV } = rope, [end, h] = ropeEnds(time), d = Math.hypot(end[0] - h[0], end[1] - h[1]), was = rope.was || [end[1], h[1]], fast = [(end[1] - was[0]) / ROPE_STEP, (h[1] - was[1]) / ROPE_STEP], before = rope.fast || fast;
    const tight = pullAt(time), hang = hangAt(time), c = mix(2.6, 6.5, tight), wave = (n - 1) ** 2 * c * c, pull = 8 * c * c * hang * d;
    const push = fast.map((v, k) => 0.6 * clamp(d / S, 0, 1) * clamp((v - before[k]) / ROPE_STEP, -30 * S, 30 * S)), dt = ROPE_STEP / 2; rope.was = [end[1], h[1]]; rope.fast = fast;   // push: as its ends speed up, its middle follows late
    for (let half = 0; half < 2; half += 1) {
      for (let i = 1; i < n - 1; i += 1) sagV[i] += (wave * (sag[i - 1] - 2 * sag[i] + sag[i + 1]) + pull - mix(3.6, 11, tight) * sagV[i] - mix(push[0], push[1], i / (n - 1))) * dt;
      for (let i = 1; i < n - 1; i += 1) sag[i] += sagV[i] * dt;
    }
  }
  /** How long the way from the ring on the card to her hip is: straight, or round the card's corner (px). */
  function wayRound(ring, h, top, side) {
    if (h[1] >= top || h[0] >= side) return Math.hypot(ring[0] - h[0], ring[1] - h[1]); return Math.hypot(ring[0] - side, ring[1] - top) + Math.hypot(side - h[0], top - h[1]);
  }
  /** One step once it is slack: a chain that hangs from her hip to the ring on the card, only a little longer than its way; and when it has come off, one that she draws in at her hip. It never lies over the card. */
  function hangRope(time) {
    const R = plan.rope, S = st.S, n = rope.n, dt = ROPE_STEP, { x, y, ox, oy } = rope, [ring, h] = ropeEnds(time), on = time < R.tOff; rope.hip = h;
    if (!rope.free) {   // it keeps the speed that it had
      rope.free = true; const [e0, h0] = ropeEnds(R.tSlack - 2 * dt), [e1, h1] = ropeEnds(R.tSlack - dt); layRope(ropeEnds(R.tSlack));
      for (let i = 0; i < n; i += 1) { const f = i / (n - 1); ox[i] = x[i] - mix(e1[0] - e0[0], h1[0] - h0[0], f); oy[i] = y[i] - mix(e1[1] - e0[1], h1[1] - h0[1], f) - rope.sagV[i] * dt; }
    }
    const o = cardOffset(time), top = st.card.top + o.dy - 0.03 * S, side = st.card.right + o.dx + 0.02 * S;
    if (on) { const want = ROPE.spare * wayRound(ring, h, top, side); rope.lenOff = rope.len = Math.max(want, Math.min(rope.len, want + (rope.len - want) * Math.exp(-dt / 0.12))); }
    else rope.len = rope.lenOff * (1 - smooth((time - R.tOff) / (R.tIn - R.tOff)) ** 0.85);
    const seg = Math.max(rope.len / (n - 1), 1e-4), keep = on ? 0.985 : 0.95, g = (on ? 1 : 0.3) * st.g;
    for (let i = 0; i < n; i += 1) { const vx = (x[i] - ox[i]) * keep, vy = (y[i] - oy[i]) * keep; ox[i] = x[i]; oy[i] = y[i]; x[i] += vx; y[i] += vy + g * dt * dt; }
    const held = (i) => i === n - 1 || (on && i === 0), pin = () => { x[n - 1] = h[0]; y[n - 1] = h[1]; if (on) { x[0] = ring[0]; y[0] = ring[1]; } }; pin();
    const beside = () => { for (let i = 0; i < n - 1; i += 1) if (y[i] > top && x[i] < side) { if (y[i] - top < side - x[i] && y[i] - top < 0.12 * S) y[i] = top; else x[i] = side; } };   // (over its corner, or beside it)
    const link = (i, k, want, much) => { const dx = x[k] - x[i], dy = y[k] - y[i], l = Math.sqrt(dx * dx + dy * dy) || 1e-9; if (much < 1 && l >= want) return; const wi = held(i) ? 0 : 1, wk = held(k) ? 0 : 1, w = wi + wk; if (!w) return; const f = (much * (l - want)) / l / w; x[i] += dx * f * wi; y[i] += dy * f * wi; x[k] -= dx * f * wk; y[k] -= dy * f * wk; };
    for (let it = 0; it < 14; it += 1) {
      for (let j = 0; j < n - 1; j += 1) { const i = it % 2 ? n - 2 - j : j; link(i, i + 1, seg, 1); }
      for (let k = 2; k < 9; k += 3) for (let i = 0; i < n - k; i += 1) link(i, i + k, (k === 2 ? 1.985 : k === 5 ? 4.75 : 7) * seg, 0.3);   // it does not kink
      beside(); pin();
    }
    rope.hip = h; rope.hook = ring;
  }
  /** For drawing: its points from the hook to her hip; ring: the ring on the card (k: how much of it still shows); clip: the ring on her belt; fade: 1 … 0. */
  function ropeView(time) {
    if (!rope) return null;
    const R = plan.rope, c = ringAt(time), n = rope.n, a = time >= R.tSlack ? actorAt(time) : null, h = a && a.hips ? hipAt(a) : rope.hip, dx = h[0] - rope.hip[0], dy = h[1] - rope.hip[1], on = time >= R.tSlack && time < R.tOff && rope.hook, ex = on ? c[0] - rope.hook[0] : 0, ey = on ? c[1] - rope.hook[1] : 0;
    let { x, y } = rope; if (dx || dy || ex || ey) { const f = (i) => (i / (n - 1)) ** 2; x = x.map((v, i) => v + dx * f(i) + ex * f(n - 1 - i)); y = y.map((v, i) => v + dy * f(i) + ey * f(n - 1 - i)); }   // (its own clock is a moment behind the picture's)
    return { x, y, n, len: rope.len, ring: { x: c[0], y: c[1], k: 1 - smoothstep(R.tOff + 0.06, R.tOff + 0.32, time) }, clip: 1 - smoothstep(R.tIn - 0.02, R.tIn + 0.12, time),
      shown: time < R.tIn, fade: rope.fade === null ? 1 : clamp(1 - (time - rope.fade) / 0.25, 0, 1) };
  }

  // ---- the hanging root. Before she comes it moves in the wind; while she holds it, it moves as her way on it was worked out; from the moment she lets it go it
  // is free: it swings on, and its movement dies away into the wind's.
  const twistAt = (time) => 0.7 * plan.twistAt(0.8 * time + 9) + 0.5;
  function makeRoot(time = null) {   // (without wind it hangs down, neither to the left nor to the right)
    const th = time === null ? st.hang.calm : plan.rootAng(time);
    return shapeRoot({ q: { th: Float64Array.from(th), om: new Float64Array(LINKS), e: 0, ed: 0 }, held: 0, free: false, wound: 0, spin: 0, view: { len: st.hang.len, grip: plan.swing.s1, pts: Array.from({ length: LINKS + 1 }, () => ({ x: 0, y: 0 })), twist: 0 } }, null);
  }
  /** Its line on screen; the part above her hands is a little longer while it gives under her. */
  function shapeRoot(rt, time) {
    const { q, view } = rt, a = st.hang.len / LINKS, held = rt.held * st.S; let [x, y] = plan.P0; view.pts[0].x = x; view.pts[0].y = y;
    for (let i = 0; i < LINKS; i += 1) { const l = a + q.e * clamp(held - i * a, 0, a); x += l * Math.sin(q.th[i]); y += l * Math.cos(q.th[i]); view.pts[i + 1].x = x; view.pts[i + 1].y = y; }
    view.twist = time === null ? 0 : twistAt(time) + rt.wound; return rt;
  }
  /** How it moves at a moment of the intro before she lets it go. */
  const rootState = (time) => (time >= plan.tCatch ? plan.swing.rootOf(time - plan.tCatch) : { th: plan.rootAng(time), e: 0, held: 0 });
  function stepRoot(step0, time) {
    const rt = root, gone = plan.tRel; let dt = step0;
    if (!rt.free && !finished && time < gone) { const o = rootState(time); rt.q.th = o.th; rt.q.e = o.e; rt.held = o.held; }
    else {
      if (!rt.free) { rt.free = true; rt.q.room = 0; if (!finished) { const o = plan.swing.letGo(); rt.q = o.q; rt.held = o.held; rt.gone = gone; dt = Math.max(1e-4, time - gone); } }
      // It swings on as far as its speed takes it, and comes back by its own weight; its swings get smaller, not cut short.
      rt.q.room = rt.gone === undefined ? 0 : (1 - smoothstep(0.5, 4, time - rt.gone));
      plan.root.step(rt.q, dt, plan.rootAng(time), null);
    }
    // It also twists a little as she takes it and as she lets it go, and turns back.
    rt.spin += (-30 * rt.wound - (rt.free ? 1.3 : 2.4) * rt.spin) * step0; rt.wound += rt.spin * step0;
    shapeRoot(rt, time);
  }
  /** The intro ends in the middle (the form is used): the root goes on from where it is, a little calmer. */
  function freeRoot(time) {
    const rt = root; if (rt.free) return;
    if (time < plan.tRel) { const h = 1 / 240, a = rootState(Math.max(0, time - h)).th, b = rootState(time).th; rt.q = { th: Float64Array.from(b), om: Float64Array.from(b, (v, i) => (0.6 * (v - a[i])) / h), e: rt.q.e, ed: 0 }; }
    rt.free = true;
  }

  function fire(e) {
    switch (e.type) {
      case 'grab': root.spin += 2.1; break;
      case 'release': root.spin -= 2.6; break;
      case 'ropeStart': if (hasTow()) startRope(t); break;
      case 'ropeTaut': shake(); break;
      case 'cardStart': cardBurst('start'); break;
      case 'cardStop': cardBurst('stop'); break;
      case 'dust': puff(e.x, e.y, e.n, e.side || 0); break;
      case 'edgeGrab': puff(e.x - 0.04 * st.S, e.y - 0.02 * st.S, 2, 1); break;
      case 'seated': finished = true; break;
      default: break;
    }
  }
  function puff(x, y, n, sideDir) {
    const S = st.S;
    for (let i = 0; i < n; i += 1) {
      const a = sideDir === 0 ? Math.PI + rand() * Math.PI : sideDir < 0 ? Math.PI * (1.0 + rand() * 0.5) : Math.PI * (1.5 + rand() * 0.5);
      const v = (0.12 + rand() * 0.3) * S;
      particle(particles, { kind: 'dust', x: x + (rand() - 0.5) * 0.12 * S, y: y - rand() * 0.01 * S, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5, life: 0.6 + rand() * 0.5, size: (0.05 + rand() * 0.05) * S });
      if (i % 2 === 0) particle(particles, { kind: 'grit', x: x + (rand() - 0.5) * 0.1 * S, y, vx: Math.cos(a) * v * 1.4, vy: -(0.2 + rand() * 0.3) * S, life: 0.4 + rand() * 0.3, size: (0.01 + rand() * 0.008) * S });
    }
  }

  /** The rope snaps tight: it shivers, and a few drops fly off. */
  function shake() {
    if (!rope) return;
    const S = st.S;
    for (let i = 1; i < rope.n - 1; i += 1) { const f = i / (rope.n - 1); rope.sagV[i] -= S * (1.5 * Math.sin(3 * Math.PI * f) + 0.9 * Math.sin(5 * Math.PI * f)); }
    for (let k = 0; k < 12; k += 1) { const i = 4 + Math.floor(rand() * (rope.n - 8)); if (rope.x[i] > 0) particle(particles, { kind: 'splash', x: rope.x[i], y: rope.y[i], vx: (rand() - 0.4) * 0.25 * S, vy: -(0.05 + rand() * 0.2) * S, life: 0.4 + rand() * 0.25, size: (0.01 + rand() * 0.007) * S }); }
  }

  // ---- the card dragged through the undergrowth: soil crumbs, dust, a few leaves, wet soil droplets, faint streaks
  function cardBox(time) { const o = cardOffset(time), c = st.card; return { L: c.left + o.dx, R: c.right + o.dx, T: c.top + o.dy, B: Math.min(st.H + 0.02 * st.S, c.bottom + o.dy) }; }
  function cardBurst(kind) {
    if (!hasTow()) return;
    const S = st.S, b = cardBox(t); if (b.R < 0.3 * S) return;   // (not while it is still outside the screen)
    const xMin = Math.max(b.L, 0), xMax = Math.max(xMin + 0.3 * S, b.R);
    for (let i = 0; i < (kind === 'start' ? 6 : 4); i += 1) {
      const a = Math.PI * (1.1 + rand() * 0.5), v = (0.3 + rand() * 0.4) * S;
      particle(particles, { kind: 'splash', x: mix(xMin, xMax, 0.1 + 0.5 * rand()), y: b.B - rand() * 0.03 * S, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + rand() * 0.25, size: (0.016 + rand() * 0.012) * S });
    }
    for (let i = 0; i < (kind === 'start' ? 5 : 3); i += 1) {
      particle(particles, { kind: 'leaf', x: mix(xMin, xMax, rand()), y: b.B - rand() * 0.05 * S,
        vx: (rand() - 0.65) * 0.5 * S, vy: -(0.1 + rand() * 0.25) * S, life: 1.6 + rand() * 0.9, size: (0.06 + rand() * 0.035) * S, rot: rand() * 6.28, spin: (rand() - 0.5) * 5, sway: rand() * 2, phase: rand() * 6.28 });
    }
    for (let i = 0; i < 6; i += 1) particle(particles, { kind: 'dust', x: mix(xMin, xMax, rand()), y: b.B - rand() * 0.04 * S, vx: (rand() - 0.5) * 0.2 * S, vy: -(0.05 + rand() * 0.08) * S, life: 0.9 + rand() * 0.6, size: (0.07 + rand() * 0.06) * S });
  }
  function emitTow(dt, time) {
    if (!hasTow() || cardSkip) return;
    const tow = plan.tow;
    if (time <= tow.t40 || time >= tow.tC + 0.05) return;
    const o0 = cardOffset(time - dt), o1 = cardOffset(time);
    const vx = (o1.dx - o0.dx) / dt, vy = (o1.dy - o0.dy) / dt;
    const speed = Math.hypot(vx, vy);
    if (speed < 1) return;
    const S = st.S, b = cardBox(time);
    if (b.R < 0) return;
    const rate = Math.min(speed / S, 4) * clamp((b.R - Math.max(b.L, 0)) / (0.8 * S), 0, 1);   // (as much of it as is on the screen)
    emitAcc.grit += rate * 18 * dt; emitAcc.dust += rate * 4 * dt; emitAcc.streak += rate * 3 * dt; emitAcc.leaf += rate * 1.8 * dt;
    const xL = Math.max(b.L, -0.05 * S);
    while (emitAcc.grit >= 1) {
      emitAcc.grit -= 1;
      const onLeft = rand() < 0.35 && b.L > 0;
      const x = onLeft ? b.L + rand() * 0.03 * S : mix(xL + 0.04 * S, b.R - 0.1 * S, Math.pow(rand(), 1.6));
      const y = onLeft ? mix(b.T, b.B, 0.45 + 0.55 * rand()) : b.B - rand() * 0.04 * S;
      particle(particles, { kind: 'grit', x, y, vx: -vx * 0.12 + (rand() - 0.5) * 0.25 * S, vy: (0.05 + rand() * 0.25) * S - vy * 0.1, life: 0.5 + rand() * 0.4, size: (0.012 + rand() * 0.011) * S });
    }
    while (emitAcc.dust >= 1) {
      emitAcc.dust -= 1;
      particle(particles, { kind: 'dust', x: mix(xL, xL + 0.5 * (b.R - xL), rand()), y: b.B - rand() * 0.06 * S, vx: -vx * 0.2 + (rand() - 0.5) * 0.1 * S, vy: -vy * 0.2 - (0.04 + rand() * 0.06) * S, life: 0.8 + rand() * 0.6, size: (0.07 + rand() * 0.07) * S });
    }
    while (emitAcc.leaf >= 1) {   // a leaf now and then, whirled up behind it
      emitAcc.leaf -= 1;
      particle(particles, { kind: 'leaf', x: mix(xL, b.R, Math.pow(rand(), 1.5)), y: b.B - rand() * 0.12 * S, vx: vx * (0.15 + 0.25 * rand()), vy: -(0.25 + rand() * 0.45) * S, life: 1.3 + rand() * 0.8, size: (0.05 + rand() * 0.03) * S, rot: rand() * 6.28, spin: (rand() - 0.5) * 6, sway: rand() * 2, phase: rand() * 6.28 });
    }
    while (emitAcc.streak >= 1) {
      emitAcc.streak -= 1;
      if (b.L < 0) continue;
      particle(particles, { kind: 'streak', x: b.L - rand() * 0.05 * S, y: mix(b.T, b.B, 0.2 + 0.7 * rand()), vx: vx * 0.35, vy: vy * 0.35, life: 0.22 + rand() * 0.12, size: (0.12 + rand() * 0.08) * S, rot: Math.atan2(vy, vx) });
    }
  }

  function step(dt) {
    t += dt;
    if (plan) {
      while (evIndex < plan.events.length && plan.events[evIndex].t <= t) { fire(plan.events[evIndex]); evIndex += 1; }
      if (root) stepRoot(dt, t);
      if (rope) stepRope(t);
      emitTow(dt, t);
    }
    stepParticles(particles, dt, st.S);
  }

  /** The wind in the root while she has not started yet. */
  function blow(dt) { plan.air.waited += dt; stepRoot(0, 0); }

  function update(frameDt) {
    const dt = Math.min(frameDt, 0.3);
    if (plan && !settled && !finished) {
      let rem = dt; while (rem > 1e-6) { const s = Math.min(1 / 240, rem); step(s); rem -= s; }
    }
    else {
      t += dt; stepParticles(particles, dt, st.S);
      if (rope && (rope.fade === null || t - rope.fade > 0.25)) rope = null;
      let rem = root ? dt : 0; while (rem > 1e-6) { const s = Math.min(1 / 240, rem); stepRoot(s, t); rem -= s; }   // the root never stands still: the wind goes on
    }
    // Seated: she looks at the field being typed in (away from a password), otherwise towards the pointer while it
    // moves; left alone she faces the viewer, with a small glance down at the form now and then.
    let yawT = 0, pitchT = 0;
    if (plan && st.seat) {
      const hx = st.seat.x, hy = st.card.top - 0.45 * st.S;
      if (!focus && !reaction && !skipped && !settled && finished && t - plan.tIdle < HI[1]) { yawT = 0; pitchT = 0; }   // saying hi: at the viewer
      else if (focus === 'identifier') { yawT = 0.04; pitchT = 0.2; }
      else if (focus === 'password') { yawT = -0.45; pitchT = 0.03; }
      else if (pointer && t - pointerT < 4) {
        yawT = clamp((pointer.x - hx) / (0.45 * st.W), -1, 1) * 0.32;
        pitchT = clamp((pointer.y - hy) / (0.6 * st.H), -0.6, 1) * 0.14;
      } else {
        const alone = t - plan.tIdle - 8, c = alone > 0 ? (alone % 9.5) / 9.5 : 1;   // (after her hi she first stays with the viewer for a while)
        pitchT = 0.07 * smoothstep(0.0, 0.08, c) * (1 - smoothstep(0.22, 0.32, c));
      }
      if (reaction) {
        const k = t - reaction.t0;
        if (reaction.kind === 'submit' && k < 1.6) { yawT = 0.05; pitchT = 0.22; }
        else if (reaction.kind === 'error' && k < 1.1) { yawT = 0.22 * Math.sin(k * 15) * (1 - k / 1.1); pitchT = 0.1; }
        else if (k > 1.6) reaction = null;
      }
    }
    // Her head follows softly. This is the exact answer of the spring, so it is the same at any number of pictures per second (added up in steps it ran away below about ten).
    const k = 10, left = Math.exp(-k * dt), ey = look.yaw - yawT, ep = look.pitch - pitchT, by = (look.vy + k * ey) * dt, bp = (look.vp + k * ep) * dt;
    look.yaw = yawT + (ey + by) * left; look.vy = (look.vy - k * by) * left;
    look.pitch = pitchT + (ep + bp) * left; look.vp = (look.vp - k * bp) * left;
  }

  function panelPhase(time) {
    if (!hasTow()) return 'centred';
    const tow = plan.tow;
    if (cardSkip || time >= tow.tHome) return 'centred';
    if (time < tow.t40) return 'hidden';
    if (time < tow.tEnter) return 'enter';
    if (time < tow.tC) return 'drag';
    return 'settle';
  }
  function phaseAt(time, actor) {
    if (!plan) return 'none';
    const i = segIndex(time);
    if (i < 0) return 'InteractiveSitIdle';
    return (actor && actor.phase) || plan.segs[i].phase;
  }

  /** The same pose, elsewhere on the screen. */
  function moved(a, dx, dy) {
    const to = (c) => (c.x === undefined ? c : { ...c, x: c.x + dx, y: c.y + dy });
    return { ...a, anchor: to(a.anchor), hips: [a.hips[0] + dx, a.hips[1] + dy], ik: (a.ik || []).map((c) => (c.next ? { ...to(c), next: to(c.next) } : to(c))) };
  }
  function frame() {
    const time = t;
    const a = actorAt(time);
    const off = cardOffset(time);
    const actor = !a || a.hidden ? null : cardSkip && a.seat && (off.dx || off.dy) ? moved(a, off.dx, off.dy) : a;
    return {
      t: time, phase: phaseAt(time, a), panel: panelPhase(time), actor, particles, stage: st, done: finished || !plan,
      root: root ? root.view : null,
      rope: ropeView(time),
      card: { dx: off.dx, dy: off.dy, tilt: off.tilt, moving: !!plan && (off.dx !== 0 || off.dy !== 0) },
    };
  }

  setup(stageIn);
  if (settled) goEnd();

  return {
    update, frame,
    /** Her model is there. She starts now, or a moment later, when the root has come round to where its swing and her jump end together. (now: as if it had: for tests.) */
    inTime(dt, now = false) {
      if (!plan || settled || finished || t > 0) return true;
      if (now) { plan.air.waited += (plan.air.ahead() * FRESH) / (2 * Math.PI); return true; }
      const ahead = (plan.air.ahead() * FRESH) / (2 * Math.PI);   // (s; if it is far from there, waiting does not help: the root's sway goes over into its swing during her jump)
      held += dt; return held >= START.most || ahead < 0.05 || ahead > 2.2 * START.most;
    },
    /** Her model is still loading: only the root moves. */
    wait(dt) { if (plan && !settled && !finished && t === 0) blow(dt); },
    get done() { return finished || !plan; },
    get stage() { return st; },
    get time() { return t; },
    get plan() { return plan; },
    /** The viewer started using the form: end the intro at once (she is seated, the card glides home). */
    skip() {
      if (!plan || finished || settled) return;
      const off = cardOffset(t), line = rope; freeRoot(t); const now = root;
      goEnd(); root = now;   // the root swings to rest from where it is
      if (line) { rope = line; rope.fade = t; }   // the rope fades away
      if (off.dx || off.dy) cardSkip = { t, dx: off.dx, dy: off.dy, tilt: off.tilt || 0 };
    },
    /** A card that only changes height keeps everything; a real viewport change re-plans and, once the intro runs, goes to its end. */
    setStage(next) {
      const resized = next.W !== st.W || next.H !== st.H || next.mode !== st.mode
        || Math.abs(next.card.left - st.card.left) > 1 || Math.abs(next.card.right - st.card.right) > 1 || Math.abs(next.card.top - st.card.top) > 1;
      if (!resized) { st.card = { ...next.card }; st.blocked = next.blocked; return; }
      const begun = t > 0 || finished; setup(next);
      if (begun || settled) goEnd();   // (a card that settles while the page is still loading does not cost the viewer the intro)
    },
    setFocus(kind) { focus = kind; },
    setPointer(p) { pointer = p; if (p) pointerT = t; },
    /** A small response to the form: 'submit' (a nod, a small raised hand) or 'error' (a slight shake of the head). */
    react(kind) { reaction = { kind, t0: t }; },
    seek(time) { while (t < time - 2e-6) update(Math.min(1 / 60, time - t)); },
    KIND,
  };
}
