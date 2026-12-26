// The living banyan root of the login intro: a flexible, woody root that moves in the wind by itself, takes the ranger's
// weight when she catches it, swings with her as one connected system, and goes on swinging when she lets go.
// Plain mechanics, no three.js and no DOM.
//
// The root is a chain of LINKS stiff pieces, fixed to the branch at its top. Each piece has its own weight; between the pieces
// it resists bending and always wants back to the curve it hangs in. She is a weight on two springy arms, held where her
// hands are, turning about them; the root gives a little in length too. All of it is one system of equations, so her weight
// moves the root and the root moves her. Lengths are in S (her standing height), masses in hers, angles in radians from straight
// down, + to the right; y points down; the origin is where the root leaves the branch.

export const LINKS = 18;
const N = LINKS;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** The whole root weighs this much of her; its stiffness against bending where it grows out of the branch and at its thin free end (it gets more
 * and more flexible on the way down); how fast bending dies away (s); the air's drag while she holds it and when it is free. */
const WOOD = { mass: 0.34, top: 1.15, tip: 0.035, fall: 1.7, damp: 0.1, air: 0.8, free: 4, rise: 140 };
/** Her body: how it resists turning about her hips; her hold on its angle, and how that is damped. Her arms: spring and damping. */
const HER = { turn: 0.05, hold: 1.3, calm: 0.45, arm: 95, armDamp: 11, straight: 0.475, hang: -0.1, wrist: 2.4, front: 0.1, touch: 1.6 };
/** The root and the branch it grows from give under her: how much (S) she stretches it just hanging, and the damping of that. */
const GIVE = { rest: 0.009, damp: 0.35 };

// ---------------------------------------------------------------- the wind

/** The breeze: one sway to the left, to the right and back (s); how much later the free end follows (radians of the sway). */
export const WIND = { period: 3.7, lag: 0.8 };
/** The root swings from far up: so it comes far out to the left, towards her. */
export const WIDE = { top: 0.26, tip: 0.46 };
/** How the wind turns the root at the part s (0 branch … 1 free end), as much to the left as to the right.
 * phase: where the sway is (0: furthest left, π: furthest right); T: a clock for the smaller, uneven movements on top of it. */
export function windTurn(s, phase, T, W = WIDE) {
  const gust = 0.88 + 0.12 * Math.sin(0.83 * T + 0.4);
  return -(W.top + (W.tip - W.top) * s ** 0.8) * gust * Math.cos(phase - WIND.lag * s * s) + windStir(s, T);
}
/** The smaller, uneven movements on top of the sway. */
export const windStir = (s, T) => 0.04 * s * Math.sin(4.2 * s - 2.9 * T + 1) + 0.025 * s * Math.sin(0.79 * T + 2) + 0.016 * s * s * Math.sin(5.3 * T);
/** Before she takes the root the breeze is fresher: one sway to and fro takes this long (s). Then it goes over into the slower one. */
export const FRESH = 2.7;
/** Where the sway is as she takes the root: it has just turned round on her side and starts to swing away from her, as she does. */
const CATCH_PHASE = 0.45;
/** The last swing to the left, before she comes, goes so much further than the others. */
export const FAR_LEFT = 1.8;
/** Where the sway is, seconds from the catch. */
export function windPhase(clock) { const a = 2 * Math.PI / FRESH, b = 2 * Math.PI / WIND.period, t = clamp(clock, 0, 1.2); return CATCH_PHASE + (clock < 0 ? a * clock : a * t + (b - a) * (t * t / 2.4) + b * (clock - t)); }
/** The sway before the catch, without the smaller movements: steady, to the right and to the left, as it was long before anyone looked; the last swing to the left goes further than the
 * others. Every part of the root follows a little later than the part above it. phase: as above (below nothing before the catch). */
export function windSway(s, phase, T, W = WIDE) {
  const p = phase - WIND.lag * s * s;
  return -(W.top + (W.tip - W.top) * s ** 0.8) * (0.88 + 0.12 * Math.sin(0.83 * T + 0.4)) * Math.cos(p) * (p > -Math.PI / 2 ? 1 + (FAR_LEFT - 1) * smoothstep(-1.5, -0.5, p) : 1);
}
/** How the wind twists it about its own length. */
export const windTwist = (T) => 0.3 * Math.sin(1.53 * T + 0.6) + 0.14 * Math.sin(2.75 * T + 2);

// ---------------------------------------------------------------- the mechanics

/** rest: the directions of the root's pieces as it hangs; len: its length (S); G: gravity (S / s²); part: its weight against a root of full length. */
export function makeLivingRoot(rest, len, G, part = 1) {
  const a = len / N, th0 = Float64Array.from(rest);
  const thick = (s) => 1 - 0.24 * s;
  const m = Float64Array.from({ length: N }, (_, i) => thick((i + 1) / N) ** 2), sum = m.reduce((x, y) => x + y, 0);
  for (let i = 0; i < N; i += 1) m[i] *= (WOOD.mass * part) / sum;
  const mu = new Float64Array(N); { let q = 0; for (let i = N - 1; i >= 0; i -= 1) { q += m[i]; mu[i] = q; } }
  const bend = (s) => WOOD.tip + (WOOD.top - WOOD.tip) * (1 - s) ** WOOD.fall, kb = Float64Array.from({ length: N }, (_, i) => bend(i / N) / a);   // kb[i]: between piece i - 1 (the branch, for the first) and piece i
  const M0 = new Float64Array(N + 1); for (let i = N - 1; i >= 0; i -= 1) M0[i] = M0[i + 1] - G * a * mu[i] * Math.sin(th0[i]);   // the bending it carries as it hangs at rest
  // Work space.
  const D = N + 3, A = Array.from({ length: D }, () => new Float64Array(D)), b = new Float64Array(D), sn = new Float64Array(N), cs = new Float64Array(N), Jx = new Float64Array(D), Jy = new Float64Array(D), blow = new Float64Array(N);

  /** The wind as a push on every piece: what would hold the free root at these directions. */
  function windPush(tw) {
    let next = 0;
    for (let i = N - 1; i >= 0; i -= 1) {
      const here = M0[i] + kb[i] * (tw[i] - (i ? tw[i - 1] : th0[0]) - (th0[i] - (i ? th0[i - 1] : th0[0])));
      blow[i] = G * a * mu[i] * Math.sin(tw[i]) + here - next; next = here;
    }
  }
  /**
   * One step. q: { th, om (the pieces' directions and how fast they turn), e, ed (stretch), ph, phd (line from her hands to her hips), h, hd (its length) }.
   * her: null, or { s, sd (where along the root she holds, and how fast her hands move up or down it), arm (how long she wants her arms), lean (her body's
   * angle from the root's line), drag, push: [x, y] }. load: null, or { s, f: [x, y] }: what her arms hand on to it at one place.
   */
  function step(q, dt, tw, her, load = null) {
    windPush(tw);
    const n = her ? D : N, { th, om } = q, held = her || load;
    for (let i = 0; i < N; i += 1) { sn[i] = Math.sin(th[i]); cs[i] = Math.cos(th[i]); }
    for (let i = 0; i < n; i += 1) { b[i] = 0; A[i].fill(0); }
    // The root's own weight and inertia.
    for (let i = 0; i < N; i += 1) {
      const high = Math.abs(th[i]) - (held ? 1 : Math.max(q.room || 0, th[i] > 0 ? 0.2 : 0.24)), rise = !held && high > 0 && th[i] * om[i] > 0 ? WOOD.rise * smoothstep(0, 0.3, high) : 0; let qi = -G * a * mu[i] * (sn[i] + (high > 0 ? (held ? 5 : th[i] > 0 ? 18 : 14) * high * Math.sign(th[i]) : 0)) + blow[i];   // (a heavy root does not fly up)
      for (let k = 0; k < N; k += 1) {
        const w = a * a * mu[i > k ? i : k], c = w * (cs[i] * cs[k] + sn[i] * sn[k]);
        if (k <= i) A[i][k] = c; b[i] += c * om[k];
        qi -= w * (sn[i] * cs[k] - cs[i] * sn[k]) * om[k] * om[k];
      }
      b[i] += dt * qi;
      A[i][i] += dt * (held ? (i * a > held.s + 0.1 ? held.trail || WOOD.air : WOOD.air) : WOOD.free + rise) * a * a * mu[i] * 2;   // the air (trail: on the part below her hands)
    }
    // Bending: a spring and a damper between neighbours, taken implicitly (steady at any stiffness).
    for (let i = 0; i < N; i += 1) {
      const t = M0[i] + kb[i] * (th[i] - (i ? th[i - 1] : th0[0]) - (th0[i] - (i ? th0[i - 1] : th0[0]))), k = kb[i] * (dt * dt + dt * WOOD.damp);
      b[i] -= dt * t; A[i][i] += k;
      if (i) { b[i - 1] += dt * t; A[i - 1][i - 1] += k; A[i][i - 1] -= k; }
    }
    if (load) { const x = clamp(load.s / a, 0, N - 1e-6), j = Math.floor(x); for (let i = 0; i <= j; i += 1) { const l = i < j ? a : (x - j) * a; b[i] += dt * l * (cs[i] * load.f[0] - sn[i] * load.f[1]); } }
    if (her) {
      const iE = N, iP = N + 1, iH = N + 2, x = clamp(her.s / a, 0, N - 1e-6), j = Math.floor(x), f = (x - j) * a, k1 = 1 + q.e, up = Math.sin(q.ph), cp = Math.cos(q.ph);
      let Cx = 0, Cy = 0, vx = 0, vy = 0, bx = 0, by = 0;
      for (let i = 0; i <= j; i += 1) {
        const l = i < j ? a : f; Cx += l * sn[i]; Cy += l * cs[i];
        Jx[i] = k1 * l * cs[i]; Jy[i] = -k1 * l * sn[i];
        bx += k1 * l * -om[i] * om[i] * sn[i] + 2 * q.ed * l * om[i] * cs[i]; by += k1 * l * -om[i] * om[i] * cs[i] - 2 * q.ed * l * om[i] * sn[i];
      }
      for (let i = j + 1; i < N; i += 1) { Jx[i] = 0; Jy[i] = 0; }
      bx += 2 * her.sd * om[j] * cs[j]; by -= 2 * her.sd * om[j] * sn[j];
      Jx[iE] = Cx; Jy[iE] = Cy; Jx[iP] = q.h * cp; Jy[iP] = -q.h * up; Jx[iH] = up; Jy[iH] = cp;
      bx += -q.h * q.phd * q.phd * up + 2 * q.hd * q.phd * cp; by += -q.h * q.phd * q.phd * cp - 2 * q.hd * q.phd * up;
      const vel = (i) => (i < N ? om[i] : i === iE ? q.ed : i === iP ? q.phd : q.hd);
      for (let i = 0; i < n; i += 1) { vx += Jx[i] * vel(i); vy += Jy[i] * vel(i); }
      const fx = -bx - her.drag * vx + her.push[0], fy = G - by - 0.4 * her.drag * vy + her.push[1];
      for (let i = 0; i < n; i += 1) {
        if (Jx[i] === 0 && Jy[i] === 0) continue;
        b[i] += Jx[i] * (vx + dt * fx) + Jy[i] * (vy + dt * fy);
        for (let k = 0; k <= i; k += 1) A[i][k] += Jx[i] * Jx[k] + Jy[i] * Jy[k];
      }
      // The root's give.
      const L2 = Cx * Cx + Cy * Cy, ke = (G / GIVE.rest) * L2, ce = 2 * GIVE.damp * Math.sqrt(G / GIVE.rest) * L2;
      A[iE][iE] += 0.02 * L2 + dt * dt * ke + dt * ce; b[iE] += 0.02 * L2 * q.ed - dt * ke * q.e;
      // Her arms: springy, and firm at full stretch.
      const over = q.h - HER.straight, ka = HER.arm + (over > 0 ? 500 : 0), want = her.arm + G / HER.arm;
      A[iH][iH] += dt * dt * ka + dt * HER.armDamp; b[iH] -= dt * (HER.arm * (q.h - Math.min(want, HER.straight + G / HER.arm)) + (over > 0 ? 500 * over : 0));
      // Between her two hands the root stays straight.
      for (let i = Math.max(1, j - 1); i <= Math.min(N - 1, j + 3); i += 1) {
        const near = Math.max(0, 1 - ((i * a - her.s - 0.07) / 0.14) ** 2), k = 6 * near * near; if (!k) continue;
        const kk = dt * dt * k + dt * 0.12 * k, t = k * (th[i] - th[i - 1]); b[i] -= dt * t; b[i - 1] += dt * t; A[i][i] += kk; A[i - 1][i - 1] += kk; A[i][i - 1] -= kk;
      }
      // And what she holds goes in line with her arms.
      for (let i = Math.max(0, j - 1); i <= Math.min(N - 1, j + 3); i += 1) {
        const near = Math.max(0, 1 - (((i + 0.5) * a - her.s - 0.06) / 0.13) ** 2), k = HER.wrist * (her.wrist ?? 1) * near * near; if (!k) continue;
        const kk = dt * dt * k + dt * 0.1 * k, t = k * (th[i] - q.ph); b[i] -= dt * t; b[iP] += dt * t; A[i][i] += kk; A[iP][iP] += kk; A[iP][i] -= kk;
      }
      // Below her hands the root lies along the front of her: it cannot pass through her to her back (her.side: which way she faces, faded out while she turns).
      if (her.side) for (let i = Math.max(1, j + 1); i < N; i += 1) {
        const d = (i + 0.5) * a - her.s - 0.1; if (d < 0 || d > 0.52) continue;
        const into = (q.ph + HER.front * her.side - th[i]) * Math.sign(her.side), k = HER.touch * Math.abs(her.side) * smoothstep(0, 0.1, d) * (1 - smoothstep(0.36, 0.52, d)) * smoothstep(-0.05, 0.08, into); if (!k) continue;
        const kk = dt * dt * k + dt * 0.12 * k, t = k * (th[i] - q.ph - HER.front * her.side); b[i] -= dt * t; b[iP] += dt * t; A[i][i] += kk; A[iP][iP] += kk; A[iP][i] -= kk;
      }
      // Her hold on her own angle: her wrists turn the root as much as the root turns her.
      const line = Math.atan2(Cx, Cy), kt = HER.hold * (her.hold ?? 1), ct = HER.calm * (her.hold ?? 1);
      A[iP][iP] += HER.turn + dt * dt * kt + dt * ct; b[iP] += HER.turn * q.phd - dt * kt * (q.ph - line - her.lean);
      A[j][j] += dt * dt * kt + dt * ct; b[j] += dt * kt * (q.ph - line - her.lean); A[iP][j] -= dt * dt * kt + dt * ct;
    }
    // Solve (Cholesky).
    for (let i = 0; i < n; i += 1) {
      const Ai = A[i];
      for (let k = 0; k <= i; k += 1) {
        const Ak = A[k]; let v = Ai[k]; for (let l = 0; l < k; l += 1) v -= Ai[l] * Ak[l];
        Ai[k] = i === k ? Math.sqrt(Math.max(v, 1e-12)) : v / Ak[k];
      }
    }
    for (let i = 0; i < n; i += 1) { let v = b[i]; for (let l = 0; l < i; l += 1) v -= A[i][l] * b[l]; b[i] = v / A[i][i]; }
    for (let i = n - 1; i >= 0; i -= 1) { let v = b[i]; for (let l = i + 1; l < n; l += 1) v -= A[l][i] * b[l]; b[i] = v / A[i][i]; }
    for (let i = 0; i < N; i += 1) { om[i] = b[i]; th[i] += dt * om[i]; }
    if (her) { q.ed = b[N]; q.phd = b[N + 1]; q.hd = b[N + 2]; q.e += dt * q.ed; q.ph += dt * q.phd; q.h += dt * q.hd; }
    else if (q.e || q.ed) { const w = 26; q.ed += (-w * w * q.e - 0.5 * w * q.ed) * dt; q.e += q.ed * dt; if (Math.abs(q.e) + Math.abs(q.ed) < 1e-5) { q.e = 0; q.ed = 0; } }
    return q;
  }
  /** The place s along the root (S) and its direction there. The root is stretched (e) down to where she holds it (held). */
  function placeAt(th, e, s, held = s) {
    const x = clamp(s / a, 0, N - 1e-6), j = Math.floor(x), f = x - j; let px = 0, py = 0;
    for (let i = 0; i <= j; i += 1) {
      const l = i < j ? a : f * a, k = l + e * clamp(held - i * a, 0, l); px += k * Math.sin(th[i]); py += k * Math.cos(th[i]);
    }
    const o = f < 0.5 ? Math.max(0, j - 1) : Math.min(N - 1, j + 1), w = Math.abs(f - 0.5), dir = th[j] * (1 - w) + th[o] * w;
    return { x: px, y: py, dir };
  }
  function velocityAt(q, s) {
    const x = clamp(s / a, 0, N - 1e-6), j = Math.floor(x), f = x - j; let vx = 0, vy = 0;
    for (let i = 0; i <= j; i += 1) { const l = i < j ? a : f * a; vx += l * Math.cos(q.th[i]) * q.om[i]; vy -= l * Math.sin(q.th[i]) * q.om[i]; }
    return [vx, vy];
  }
  return { a, len, rest: th0, step, placeAt, velocityAt };
}

// ---------------------------------------------------------------- her way on the root

const DT = 1 / 240;
const ARM = { reach: 0.43, easy: 0.445 };
/** The speed of her jump is taken up this fast (s): by her arms and by the root, which gives and bends. */
const SOAK = 0.15;
/** So much of what her legs do goes into her own body, the rest through her arms into the root. */
const HIPS = 0.5;
/** The root takes her to the right in one swing, as far as it goes; there she lets go and flies on to the tree, with the way that she has. ready: before she lets go she draws herself up in this time (s), her arms
 * so short then (S); soak: how much of the speed of her jump her arms and the root take up (one of these); limit: so far to the right the swing alone would take her (radians, one of these); pullAt: from this angle on
 * she draws herself up (one of these); near: she lets go there at the earliest (radians); ride: about so long she swings with it (s); air: she is so long in the air (s: at least, best, at most); push: with her arms and legs
 * she throws herself so much further than the swing alone would (S: at most); fast: her speed to the right as she lets go (S / s: at least). */
export const GO = { ready: 0.22, arm: 0.21, soak: [1, 2], limit: [0.95, 1.1, 1.25], pullAt: [0.2, 0.35, 0.5], near: 0.8, ride: 0.74, air: [0.34, 0.42, 0.56], push: 0.24, fast: 1.2 };

const copy = (q) => ({ ...q, th: Float64Array.from(q.th), om: Float64Array.from(q.om) });
/** Where a rising (then falling), smooth function is nothing: a few steps between two ends. */
function zero(f, x0, x1, n, near) {
  let a = x0, b = x1, fa = f(a), fb; if (Math.abs(fa) < near) return a; fb = f(b); if (Math.abs(fb) < near) return b;
  if (fa * fb > 0) return Math.abs(fa) < Math.abs(fb) ? a : b;
  let x = b, side = 0;
  for (let i = 0; i < n; i += 1) {   // (Illinois)
    x = (a * fb - b * fa) / (fb - fa); const y = f(x); if (Math.abs(y) < near) return x;
    if (y * fb > 0) { b = x; fb = y; if (side === 1) fa /= 2; side = 1; } else { a = x; fa = y; if (side === -1) fb /= 2; side = -1; }
  }
  return x;
}

/**
 * Her whole way, worked out before the intro starts, all of it to the right: from the catch on the root, with it to the right as far as it takes her, up to the moment she lets go for her leap to the tree.
 * root: makeLivingRoot; blow(t): its directions in the wind t seconds after the catch; hold: where she catches it (S along it); start: { ph, h } the line from her hands to her hips; arrive: her speed as her hands
 * close there (S / s); tree: { x, y: [from, to] } where her hips are as her feet meet the tree. All places are measured from where the root leaves the branch.
 */
export function planTravel({ root, blow, G, hold, start, arrive, tree }) {
  const list = [], wind = (k) => (list[k] ||= Float64Array.from(blow(k * DT)));
  const handOf = (q, s) => { const p = root.placeAt(q.th, q.e, s); return [p.x, p.y]; };
  const hipsOf = (q, s) => { const p = handOf(q, s); return [p[0] + q.h * Math.sin(q.ph), p[1] + q.h * Math.cos(q.ph)]; };
  const angOf = (p) => Math.atan2(p[0], p[1]);
  /** Her hands close on the root, which moves in the wind: her arms and body take up all the difference in speed, nothing jumps. */
  const begin = (() => {
    const w = wind(0), before = blow(-DT), { ph, h } = start, q = { th: Float64Array.from(w), om: Float64Array.from(w, (x, i) => (x - before[i]) / DT), e: 0, ed: 0, ph, h, phd: 0, hd: 0 };
    const g = root.velocityAt(q, hold), rx = arrive[0] - g[0], ry = arrive[1] - g[1], u = Math.sin(ph), c = Math.cos(ph); q.hd = rx * u + ry * c; q.phd = (rx * c - ry * u) / h; return q;
  })();
  /** She rides on it: ctl(x: s since the catch, hips) sets her body; until(x, hips, speed, k) ends it. */
  function ride(ctl, until, longest, keep) {
    const q = copy(begin), her = { s: hold, sd: 0, arm: ARM.easy, lean: 0, drag: 0, side: 1, push: [0, 0], legs: 0 }, frames = [], pushed = { s: hold, f: [0, 0] }; let k = 0, p = hipsOf(q, hold), v = arrive;
    if (keep) frames.push({ q: copy(q), hips: p });
    while (k < longest / DT) {
      ctl(her, k * DT, p);
      const g = angOf(p), w = her.legs * G; her.push = [HIPS * w * Math.cos(g), -HIPS * w * Math.sin(g)]; pushed.f = [(1 - HIPS) * w * Math.cos(g), -(1 - HIPS) * w * Math.sin(g)];   // (her legs drive the swing; her arms hand a part of that on to the root)
      root.step(q, DT, wind(k + 1), her, pushed); k += 1; const p2 = hipsOf(q, hold); v = [(p2[0] - p[0]) / DT, (p2[1] - p[1]) / DT]; p = p2;
      if (keep) frames.push({ q: copy(q), hips: p });
      if (until(k * DT, p, v, k)) break;
    }
    return { q, k, hips: p, v, frames };
  }
  /** Her flight to the tree if she let go now: how long it is, how much she has to throw herself further, how high she meets the tree; the most natural of these. */
  const flight = (p, v) => {
    let best = null;
    for (let tf = GO.air[0]; tf <= GO.air[2] + 1e-9; tf += 0.02) {
      const push = tree.x - p[0] - v[0] * tf, y = p[1] + v[1] * tf + 0.5 * G * tf * tf, miss = Math.max(0, tree.y[0] - y, y - tree.y[1]), low = Math.max(0, y - tree.y[0] - 0.2);
      const cost = 12 * miss + 1.5 * low * low + 9 * push * push + 40 * Math.max(0, Math.abs(push) - GO.push) + 10 * (tf - GO.air[1]) ** 2;
      if (!best || cost < best.cost) best = { cost, tf, push, y, miss };
    }
    return best;
  };
  /** drag, work (how hard her legs help), pullAt: as above (pullAt nothing: she does not draw herself up, but swings to the limit). until: nothing, to look for the best moment to let go, or that moment, to keep every step up to it. */
  const out = (drag, work, pullAt, until = 0) => {
    let up = null, pick = null;
    const r = ride((her, x, p) => {
      if (up === null && x > 0.18 && pullAt !== null && angOf(p) > pullAt) up = x; const pull = up === null ? 0 : smoothstep(0, GO.ready, x - up);
      her.drag = drag * Math.exp(-x / SOAK); her.lean = HER.hang * smoothstep(0.18, 0.5, x) * (1 - pull); her.arm = mix(mix(ARM.reach, ARM.easy, smoothstep(0.06, 0.3, x)), GO.arm, pull); her.legs = work * smoothstep(0.05, 0.24, x) * (1 - 0.6 * pull); her.side = 1 - pull;
    }, (x, p, v, k) => {
      if (until) return k === until;
      if (up !== null && x - up > 0.12 && k % 3 === 0) { const f = flight(p, v), a = angOf(p), cost = f.cost + 14 * Math.max(0, GO.near - a) ** 2 + 5 * Math.max(0, GO.fast - v[0]) ** 2 + 8 * (x - GO.ride) ** 2; if (!pick || cost < pick.cost) pick = { ...f, cost, k, v, ang: a }; }
      return x > 0.25 && v[0] < 0;
    }, 1.6, !!until);
    return until || pullAt === null ? r : pick;
  };
  let best = null;
  for (const drag of GO.soak) for (const far of GO.limit) {
    const work = zero((w) => angOf(out(drag, w, null).hips) - far, 0, 1.4, 6, 0.01);
    for (const pullAt of GO.pullAt) { const f = out(drag, work, pullAt); if (!f) continue; const cost = f.cost + 0.3 * work * work; if (!best || cost < best.cost) best = { ...f, cost, drag, work, pullAt, far }; }
  }
  const go = out(best.drag, best.work, best.pullAt, best.k), end = go.frames[go.frames.length - 1];
  return { ...best, DT, Ts: go.k * DT, hold, frames: go.frames.map((f) => { const g = handOf(f.q, hold); return { th: f.q.th, e: f.q.e, hips: f.hips, ph: Math.atan2(f.hips[0] - g[0], f.hips[1] - g[1]) }; }), leave: { q: end.q, held: hold } };
}
