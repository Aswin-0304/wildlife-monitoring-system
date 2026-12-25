import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { computeStage, createIntro, HIP } from './forestIntro.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createDrawWindow, STEPS } from './drawWindow.js';
import { createSoftEdges } from './softEdges.js';
import { createQuality, drawnByProcessor, loadLighter } from './sceneQuality.js';
import { getRangerActor, loadRangerModel, RANGER_HEIGHT } from './rangerActor.js';
import { dropRangerFile, rangerArrival } from './rangerFile.js';

/** Lighter lists of triangles for her model, for computers that need them. */
const LIGHT_URL = '/models/zovive-ranger-light.bin';

// Back layer (WebGL, below the glass card): the painted forest with its banyan on the right, the banyan root she swings
// on, floating motes. Front layer (WebGL, above the card): the ranger (the rigged GLB character), the green
// pulling rope with its hook and rings, soft contact shadows, soil / dust / leaves. The card itself is ordinary page content;
// the scene only moves it (a CSS transform) to the centre while the rope pulls it.
// Both canvases ignore pointer events.

const BG_ASPECT = 1672 / 941;
const BG_SIZE = [1672, 941];
const WORLD_HEIGHT = 6;
// Underside of the painted banyan branch across the top right (image px, left to right): the hanging root grows out of it.
const BRANCH_UNDERSIDE = [[800, 45], [900, 62], [1000, 85], [1060, 120], [1100, 150], [1150, 160], [1200, 166], [1250, 166], [1300, 163], [1350, 160], [1400, 170], [1500, 185], [1672, 195]];

// The left edge of the big roots of the banyan on the right (image px, from above): there her feet meet the tree.
const TREE_EDGE = [[1382, 157], [1383, 192], [1381, 226], [1379, 261], [1375, 296], [1374, 313], [1378, 350], [1377, 383], [1377, 418], [1367, 435], [1362, 453], [1361, 470], [1354, 505], [1349, 522], [1338, 575], [1310, 620], [1280, 690]];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function seeded(seed) {
  let value = seed >>> 0;
  return () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296; };
}
const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- textures

// The hanging root: the bark of the approved Concept C, straightened, with see-through edges.
const ROOT_URL = '/images/login-root-c2.webp';
/** How it hangs in the picture (image px), from where it leaves the branch to its free end. */
const ROOT_LINE = [[1158.21, 71.41], [1156.13, 91.8], [1152.66, 112.51], [1148.03, 132.48], [1142.08, 152.61], [1134.95, 172.36], [1126.92, 191.22], [1117.64, 210.05], [1107.36, 228.36], [1096.47, 245.73], [1084.57, 263.03], [1072.33, 279.47], [1059.26, 295.91], [1045.71, 311.95], [1032.04, 327.23], [1017.63, 342.5], [1002.83, 357.4], [988.07, 371.63], [972.74, 385.98], [957.65, 399.85], [942.13, 414.0], [926.66, 428.2], [911.67, 442.18], [896.52, 456.73], [881.68, 471.59]];
/** Its strip: length (its last fibres reach past the end of the line) and width, in root lengths; rows it is drawn with. */
const STRIP_LONG = 1.06, STRIP_WIDE = 0.0960, ROOT_ROWS = 140, ROOT_WIDTH = 0.0505;
/** The root is shorter than its strip: it shows the lower part of it (from this part of it on), so that its bark is as large as in the picture. */
const STRIP_FROM = 0.15;
/** Where it grows out of the branch: the root is a little thicker there (flare) and several strands of it spread over the branch's bark and sink into it, as on the painted roots beside it.
 * deep: how far down from its beginning it leaves the bark (a part of the way to the branch's lower edge). STRANDS: [where its end lies in the bark, from there: to the right, up; its thickness;
 * where it joins the root: how far below, how far from its middle], all in thicknesses of the root (low, and to the right along the branch: she sits before it in the end, and nothing may stand up behind her hat). */
const GROW = { deep: 0.5, flare: 0.3 };
const STRANDS = [[3.3, 0.35, 0.3, 2.2, 0.35], [2.4, 0.6, 0.36, 1.9, 0.26], [1.5, 0.55, 0.42, 1.6, 0.16], [0.6, 0.62, 0.46, 1.5, 0.05], [-0.25, 0.7, 0.42, 1.6, -0.12], [-1.2, 0.35, 0.36, 1.8, -0.28]];
const STRAND_ROWS = 26;
/** The part of the picture round the branch (image px: left, top, width, height) that the root is matched to: its light, and what of it stays in front of them. */
const PLATE = [760, 0, 640, 320];

/**
 * Her face covers about forty pixels of the screen, its picture 2048: so far reduced, brows, lids and lips lose the contrast that they have in the picture. The shader gives it back: where a place is darker or
 * lighter than what lies round it, it is drawn a little more so. Only light and dark, never the colour; nothing is added that is not in her own picture. And her skin takes a little less light, so that it is not pale.
 */
const CLEAR = { bias: -0.5, round: 2.5, more: 1.1, skin: 0.9, room: 0.38 };
function clearSkin(material, face) {
  material.color.multiplyScalar(CLEAR.skin); material.envMapIntensity = CLEAR.room; if (!face) return;   // (her neck and ears only take the same light)
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec4 skin = texture2D(map, vMapUv, ${CLEAR.bias.toFixed(2)}); vec3 weigh = vec3(0.2126, 0.7152, 0.0722);
      float here = dot(skin.rgb, weigh), around = dot(texture2D(map, vMapUv, ${(CLEAR.bias + CLEAR.round).toFixed(2)}).rgb, weigh);
      diffuseColor *= vec4(skin.rgb * clamp(1.0 + ${CLEAR.more.toFixed(2)} * (here - around) / max(here, 0.02), 0.45, 1.35), skin.a);`);
  };
  material.customProgramCacheKey = () => 'clearSkin';
}

// Soft round shadow.
function blobTexture() {
  const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.45, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

// Smooth arc-length parameterised path through points (Catmull-Rom), built into reusable buffers. build(pts, n,
// [px, py]) takes n points (and an optional point put before them); at(s, o) fills o = { x, y, tx, ty }.
function makePath(maxPts) {
  const cap = (maxPts + 1) * 3 + 2;
  const sx = new Float64Array(maxPts + 2), sy = new Float64Array(maxPts + 2);
  const xs = new Float64Array(cap), ys = new Float64Array(cap), cum = new Float64Array(cap);
  let count = 0, total = 1;
  return {
    get total() { return total; },
    build(pts, n, px, py) {
      let N = 0;
      if (px !== undefined) { sx[0] = px; sy[0] = py; N = 1; }
      for (let i = 0; i < n && N < sx.length; i += 1, N += 1) { sx[N] = pts[i].x; sy[N] = pts[i].y; }
      count = 0;
      for (let i = 0; i < N - 1; i += 1) {
        const i0 = i > 0 ? i - 1 : 0, i3 = i + 2 < N ? i + 2 : N - 1;
        for (let k = 0; k < 3; k += 1) {
          const t = k / 3, t2 = t * t, t3 = t2 * t;
          xs[count] = 0.5 * (2 * sx[i] + (-sx[i0] + sx[i + 1]) * t + (2 * sx[i0] - 5 * sx[i] + 4 * sx[i + 1] - sx[i3]) * t2 + (-sx[i0] + 3 * sx[i] - 3 * sx[i + 1] + sx[i3]) * t3);
          ys[count] = 0.5 * (2 * sy[i] + (-sy[i0] + sy[i + 1]) * t + (2 * sy[i0] - 5 * sy[i] + 4 * sy[i + 1] - sy[i3]) * t2 + (-sy[i0] + 3 * sy[i] - 3 * sy[i + 1] + sy[i3]) * t3);
          count += 1;
        }
      }
      xs[count] = sx[N - 1]; ys[count] = sy[N - 1]; count += 1;
      cum[0] = 0;
      for (let i = 1; i < count; i += 1) { const ddx = xs[i] - xs[i - 1], ddy = ys[i] - ys[i - 1]; cum[i] = cum[i - 1] + Math.sqrt(ddx * ddx + ddy * ddy); }
      total = cum[count - 1] || 1;
      return this;
    },
    at(s, o) {
      const target = clamp(s, 0, total);
      let lo = 0, hi = count - 1;
      while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= target) lo = mid; else hi = mid; }
      const span = cum[hi] - cum[lo] || 1, k = (target - cum[lo]) / span;
      o.x = xs[lo] + (xs[hi] - xs[lo]) * k; o.y = ys[lo] + (ys[hi] - ys[lo]) * k; o.tx = (xs[hi] - xs[lo]) / span; o.ty = (ys[hi] - ys[lo]) / span;
      return o;
    },
  };
}

// ---------------------------------------------------------------- tubes

// The pulling rope as a flat band that always faces the viewer; its round shape, its three twisted strands and its uneven outline are drawn by ropeFragment.
function createRope(scene, sections, material, renderOrder) {
  const geometry = new THREE.BufferGeometry(), n = (sections + 1) * 2, indices = [], set = (name, size) => geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage));
  set('position', 3); set('across', 1); set('along', 2); set('side', 2);
  for (let i = 0; i < sections; i += 1) { const j = i * 2; indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); }
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, material); mesh.frustumCulled = false; mesh.renderOrder = renderOrder; mesh.visible = false; mesh.userData = { sections }; scene.add(mesh); return mesh;
}
/** sample(t, o) fills o = { x, y, z, tx, ty (its direction, y up), q (how far along it), end (how far from its other end) } for t in [0, 1]; R: its radius; q and end are kept in radii. */
const bandPoint = { x: 0, y: 0, z: 0, tx: 1, ty: 0, q: 0, end: 0 };
function writeRope(mesh, R, sample) {
  const { position, across, along, side } = mesh.geometry.attributes, { sections } = mesh.userData, o = bandPoint, wide = 1.4;
  for (let i = 0; i <= sections; i += 1) {
    sample(i / sections, o);
    const l = Math.sqrt(o.tx * o.tx + o.ty * o.ty) || 1, nx = -o.ty / l, ny = o.tx / l;
    for (let k = 0; k < 2; k += 1) {
      const j = i * 2 + k, w = k ? wide : -wide;
      position.array[j * 3] = o.x + nx * w * R; position.array[j * 3 + 1] = o.y + ny * w * R; position.array[j * 3 + 2] = o.z;
      across.array[j] = w; along.array[j * 2] = o.q; along.array[j * 2 + 1] = o.end; side.array[j * 2] = nx; side.array[j * 2 + 1] = ny;
    }
  }
  position.needsUpdate = true; across.needsUpdate = true; along.needsUpdate = true; side.needsUpdate = true;
}

// ---------------------------------------------------------------- shaders

// The hanging root (login-root-c2.webp), drawn along the moving root at the picture's own scale, with soft shade where she holds on.
// Up in the branch it goes over into the painted bark: it takes on the light of the picture there, bright leaves, moss and bark of the picture stay in front of it, and it fades out.
const plateGlsl = /* glsl */`
  uniform sampler2D uPlate;     // the picture round the branch
  uniform vec4 uPlateAt;        // where it is: left, bottom, 1 / width, 1 / height (scene units)
  vec4 intoBranch(vec4 c, float deep, float top) {
    vec2 p = (vWorld - uPlateAt.xy) * uPlateAt.zw;
    vec3 sharp = texture2D(uPlate, p).rgb, soft = texture2D(uPlate, p, 4.0).rgb;
    float light = dot(soft, vec3(0.2126, 0.7152, 0.0722)), own = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)), here = dot(sharp, vec3(0.2126, 0.7152, 0.0722));
    vec3 tone = c.rgb * mix(vec3(1.0), soft / max(light, 0.004), 0.16) * clamp(light / 0.05, 0.5, 1.15);
    c.rgb = mix(c.rgb, tone, deep * 0.85);
    float over = smoothstep(0.14, 0.34, here) * deep;                       // what is bright in the picture lies in front
    float bark = smoothstep(0.0, 1.0, top * 1.3 - 0.3 + 1.3 * (own - 0.05));   // it does not end in a line: its ridges reach further than its furrows
    c.a *= (1.0 - 0.9 * over) * mix(1.0, bark, step(top, 0.999));
    return c;
  }
`;
const rootVertex = /* glsl */`
  attribute float shade;        // how far it is twisted here (radians)
  attribute vec2 grow;          // up in the branch: how deep (0 … 1), and how much of it is still there (0 … 1)
  varying float vShade;
  varying vec2 vGrow;
  varying vec2 vUv;
  varying vec2 vWorld;
  void main() {
    vUv = uv; vShade = shade; vGrow = grow;
    vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xy;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const rootFragment = /* glsl */`
  uniform sampler2D map;
  uniform float uShow;          // fades in while the page opens
  uniform vec4 uHold[3];        // her hands and body: x, y, radius, strength of the shade
  varying float vShade;
  varying vec2 vGrow;
  varying vec2 vUv;
  varying vec2 vWorld;
  ${plateGlsl}
  void main() {
    vec4 bark = texture2D(map, vUv);
    // Twisted about its own length: its outline stays, the bark on its round side turns past (most in the middle, not at the edges).
    float half0 = mix(0.19, 0.27, vUv.y), side = clamp((vUv.x - 0.5) / half0, -1.0, 1.0);
    vec4 turned = texture2D(map, vec2(vUv.x + half0 * sin(vShade) * (1.0 - side * side), vUv.y));
    vec3 c = mix(bark.rgb, turned.rgb, smoothstep(0.5, 0.95, turned.a)) * (1.0 + 0.1 * vShade * side);
    float a = bark.a * uShow;
    if (vGrow.x > 0.001) { vec4 g = intoBranch(vec4(c, a), vGrow.x, vGrow.y); c = g.rgb; a = g.a; }
    for (int i = 0; i < 3; i++) {
      vec2 d = (vWorld - uHold[i].xy) / max(uHold[i].z, 0.001);
      c *= 1.0 - uHold[i].w * exp(-dot(d, d));
    }
    if (a < 0.01) discard;
    gl_FragColor = vec4(c, a);
    #include <colorspace_fragment>
  }
`;
// The strands by which it holds in the branch, and their soft shade on the branch's bark.
const strandVertex = /* glsl */`
  attribute vec4 look;          // across it (-1 … 1), how much of it shows, how deep in the branch, 1: only its shade
  varying vec4 vLook;
  varying vec2 vUv;
  varying vec2 vWorld;
  void main() {
    vUv = uv; vLook = look; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xy;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const strandFragment = /* glsl */`
  uniform sampler2D map;
  uniform float uShow;
  varying vec4 vLook;
  varying vec2 vUv;
  varying vec2 vWorld;
  ${plateGlsl}
  void main() {
    float e = vLook.x;
    if (vLook.w > 0.5) {   // (its shade falls on the bark, not on the bright leaves in front of it)
      float here = dot(texture2D(uPlate, (vWorld - uPlateAt.xy) * uPlateAt.zw).rgb, vec3(0.2126, 0.7152, 0.0722));
      gl_FragColor = vec4(0.004, 0.006, 0.003, uShow * vLook.y * (1.0 - smoothstep(0.1, 1.0, abs(e))) * (1.0 - smoothstep(0.1, 0.24, here))); if (gl_FragColor.a < 0.01) discard; return;
    }
    vec4 bark = texture2D(map, vUv); float l = dot(bark.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 c = mix(vec3(0.086, 0.071, 0.05), bark.rgb, 0.62) * (1.1 - 0.5 * smoothstep(-0.2, 0.9, e) - 0.25 * smoothstep(0.4, 1.0, -e));   // round, lit from the left; its knots are smaller than the root's
    float a = uShow * (1.0 - smoothstep(0.55, 0.85, abs(e) - 1.3 * (l - 0.08)));                       // an uneven edge
    vec4 g = intoBranch(vec4(c, a), vLook.z, vLook.y); if (g.a < 0.01) discard;
    gl_FragColor = g;
    #include <colorspace_fragment>
  }
`;
// The part of the root she holds, once more on her own canvas and at the depth of her hands, so that it runs between them
// and in front of her: the same root at the same place. It fades in above her hands and is never drawn over the card.
const heldFragment = rootFragment.replace('i < 3', 'i < 2').replace('void main() {', `uniform vec4 uFade;    // fades in from y = x down to y = y (scene units); z: strength
  uniform vec4 uCard;    // the card's box in scene units (left, bottom, right, top)
  uniform vec2 uHalf;    // half the screen, scene units
  void main() {
    if (vWorld.x > uCard.x && vWorld.x < uCard.z && vWorld.y > uCard.y && vWorld.y < uCard.w) discard;`)
  .replace('gl_FragColor = vec4(c, a);', `a *= uFade.z * smoothstep(uFade.x, uFade.y, vWorld.y);
    // the page's light shade lies over the back canvas, not this one
    vec2 scr = vWorld / (2.0 * uHalf) + 0.5; vec3 cs = pow(max(c, 0.0), vec3(1.0 / 2.2));
    cs = mix(cs, vec3(2.0, 12.0, 9.0) / 255.0, scr.y < 0.42 ? mix(0.16, 0.0, scr.y / 0.42) : mix(0.0, 0.1, (scr.y - 0.42) / 0.58));
    vec4 ah = scr.x < 0.6 ? mix(vec4(2.0, 14.0, 10.0, 0.12), vec4(3.0, 19.0, 14.0, 0.08), scr.x / 0.6) : mix(vec4(3.0, 19.0, 14.0, 0.08), vec4(4.0, 18.0, 13.0, 0.14), (scr.x - 0.6) / 0.4);
    c = pow(mix(cs, ah.rgb / 255.0, ah.a), vec3(2.2));
    gl_FragColor = vec4(c, a);`);
// The pulling rope: three olive-green strands laid round each other, each spun of finer yarns the other way round, matte like natural fibre; dark in the
// furrows between them, a little light from above. At both ends it is bound with a few turns of darker twine.
const ropeVertex = /* glsl */`
  attribute float across;       // -1 … 1: from its one edge to the other (a little more, for its uneven outline)
  attribute vec2 along;         // from its end on the card, from its end at her harness (in its own radii)
  attribute vec2 side;          // where its edge is, on the screen
  varying float vAcross;
  varying vec2 vAlong;
  varying vec2 vSide;
  void main() { vAcross = across; vAlong = along; vSide = side; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const ropeFragment = /* glsl */`
  uniform float uFade;          // 1 … 0 as it goes
  uniform float uFront;         // so much of it shows, from her harness on (radii)
  uniform float uSoft;          // how soft that front is (radii)
  uniform float uShade;         // 1: only its shade
  varying float vAcross;
  varying vec2 vAlong;
  varying vec2 vSide;
  float chance(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float grain(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(chance(i), chance(i + vec2(1.0, 0.0)), f.x), mix(chance(i + vec2(0.0, 1.0)), chance(i + vec2(1.0, 1.0)), f.x), f.y); }
  void main() {
    float x = vAcross, q = vAlong.x, px = max(fwidth(x), 0.001), shows = uFade * (1.0 - smoothstep(uFront - uSoft, uFront, vAlong.y));
    if (uShade > 0.5) { float a = 0.34 * shows * (1.0 - smoothstep(0.35, 1.35, abs(x))); if (a < 0.004) discard; gl_FragColor = vec4(0.0, 0.012, 0.006, a); return; }
    float edge = -1.0, z = -2.0; vec3 n = vec3(0.0, 0.0, 1.0), wood = vec3(0.0);
    float turn = q * 0.92;      // one turn in about seven radii
    for (int i = 0; i < 3; i++) {
      float a = turn + float(i) * 2.0943951, cx = 0.52 * sin(a), cz = 0.52 * cos(a), r = 0.485 + 0.02 * (grain(vec2(q * 0.35, float(i) * 7.0)) - 0.5), dx = (x - cx) / r;
      edge = max(edge, r - abs(x - cx));
      if (abs(dx) >= 1.0) continue;
      float up = sqrt(1.0 - dx * dx), here = cz + r * up; if (here < z) continue;
      z = here;
      vec3 lay = normalize(vec3(0.478 * cos(a), 1.0, -0.478 * sin(a)));   // the way this strand runs
      n = vec3(dx, 0.0, up); n = normalize(n - lay * dot(n, lay));
      float round = asin(clamp(dx, -1.0, 1.0)), yarn = round * 1.5 + q * 2.1 + float(i) * 1.7, ridge = 0.5 + 0.5 * cos(6.2831853 * yarn);
      n = normalize(n + 0.34 * vec3(-sin(6.2831853 * yarn), 0.0, 0.0) * up);
      float tone = grain(vec2(q * 0.8 + float(i) * 13.0, round * 2.2)), hair = grain(vec2(q * 5.0 + yarn * 3.0, round * 9.0 + float(i) * 5.0));
      wood = mix(vec3(0.068, 0.106, 0.044), vec3(0.150, 0.208, 0.086), 0.55 * tone + 0.45 * ridge);   // muted olive green
      wood = mix(wood, vec3(0.29, 0.33, 0.18), 0.3 * smoothstep(0.62, 0.95, hair));                        // paler, dry fibres
      wood *= 0.8 + 0.2 * ridge;
    }
    // The binding at both ends.
    float bind = max(smoothstep(0.5, 0.7, q) * (1.0 - smoothstep(4.0, 4.2, q)), smoothstep(0.9, 1.1, vAlong.y) * (1.0 - smoothstep(4.8, 5.0, vAlong.y)));
    if (bind > 0.5) {
      float at = (q < 5.0 ? q : vAlong.y) / 0.62, w = fract(at) * 2.0 - 1.0, wide = 1.2 + 0.06 * sqrt(max(0.0, 1.0 - w * w)); edge = wide - abs(x); float s = clamp(x / wide, -1.0, 1.0);
      z = sqrt(max(0.0, 1.0 - s * s)); n = normalize(vec3(s, 0.75 * w, z + 0.15)); wood = mix(vec3(0.05, 0.052, 0.026), vec3(0.115, 0.112, 0.058), grain(vec2(floor(at) * 3.0, x * 2.0))) * (0.45 + 0.55 * sqrt(max(0.0, 1.0 - w * w)));
    }
    float cover = smoothstep(0.0, 1.3 * px, edge) * shows; if (cover < 0.01) discard;
    vec2 run = vec2(vSide.y, -vSide.x); vec3 N = normalize(vec3(n.x * vSide + n.y * run, max(n.z, 0.0)));
    float furrow = mix(0.3, 1.0, smoothstep(0.12, 0.8, z)), sun = max(0.0, dot(N, normalize(vec3(0.38, 0.8, 0.46)))), sky = 0.5 + 0.5 * N.y;
    vec3 light = vec3(1.5, 1.4, 1.1) * sun + mix(vec3(0.16, 0.2, 0.13), vec3(0.62, 0.72, 0.58), sky);
    vec3 c = wood * light * furrow + 0.018 * vec3(1.0, 0.95, 0.75) * pow(max(0.0, dot(N, normalize(vec3(0.2, 0.42, 0.88)))), 9.0) * furrow;
    gl_FragColor = vec4(c, cover);
    #include <colorspace_fragment>
  }
`;
// Soil crumbs, dust puffs, tumbling leaves, wet soil droplets and faint motion streaks.
const particleVertex = /* glsl */`
  attribute float aSize;
  attribute float aAlpha;
  attribute float aKind;
  attribute float aRot;
  attribute float aTone;
  varying float vAlpha;
  varying float vKind;
  varying float vRot;
  varying float vTone;
  void main() {
    vAlpha = aAlpha; vKind = aKind; vRot = aRot; vTone = aTone;
    gl_PointSize = aSize;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const particleFragment = /* glsl */`
  varying float vAlpha;
  varying float vKind;
  varying float vRot;
  varying float vTone;
  void main() {
    vec2 q0 = gl_PointCoord - 0.5;
    q0.y = -q0.y;
    float c = cos(vRot), s = sin(vRot);
    vec2 q = vec2(c * q0.x + s * q0.y, -s * q0.x + c * q0.y);
    float r = length(q0);
    vec4 col;
    if (vKind < 0.5) {            // dust
      float a = exp(-14.0 * r * r) * (1.0 - smoothstep(0.3, 0.5, r)) * vAlpha * 0.22;   // a soft breath of damp dust
      col = vec4(mix(vec3(0.30, 0.31, 0.21), vec3(0.42, 0.42, 0.30), vTone), a);
    } else if (vKind < 1.5) {     // soil crumb
      if (max(abs(q.x), abs(q.y) * 1.25) > 0.3) discard;
      col = vec4(mix(vec3(0.045, 0.033, 0.018), vec3(0.11, 0.08, 0.045), vTone), vAlpha);
    } else if (vKind < 2.5) {     // leaf
      float t = clamp(q.x + 0.5, 0.0, 1.0);
      float hw = 0.2 * sin(3.14159 * pow(t, 0.8));
      if (abs(q.y) > hw || abs(q.x) > 0.5) discard;
      vec3 g = mix(vec3(0.16, 0.3, 0.1), vec3(0.45, 0.55, 0.18), vTone);
      g = mix(g, vec3(0.5, 0.4, 0.16), step(0.82, vTone) * 0.6);   // the odd dry leaf
      g *= 0.85 + 0.3 * (1.0 - abs(q.y) / max(hw, 0.001));
      g = mix(g, g * 1.3, 1.0 - smoothstep(0.0, 0.03, abs(q.y)));
      col = vec4(g, vAlpha);
    } else if (vKind < 3.5) {     // wet soil droplet
      float a = 1.0 - smoothstep(0.32, 0.42, r);
      if (a < 0.02) discard;
      vec3 d = vec3(0.035, 0.05, 0.03) + 0.3 * (1.0 - smoothstep(0.0, 0.12, length(q0 - vec2(-0.1, 0.1))));
      col = vec4(d, a * vAlpha * 0.8);
    } else {                      // motion streak
      float a = (1.0 - smoothstep(0.25, 0.5, abs(q.x))) * (1.0 - smoothstep(0.02, 0.07, abs(q.y)));
      col = vec4(0.82, 0.8, 0.68, a * vAlpha * 0.22);
    }
    if (col.a < 0.005) discard;
    gl_FragColor = col;
    #include <colorspace_fragment>
  }
`;

// ---------------------------------------------------------------- scene

export default function LoginCanopyScene({ cardRef, reducedMotion, skipIntro = false, resting = false, onCardReveal, onComplete }) {
  const canvasRef = useRef(null);
  const frontRef = useRef(null);
  const callbacks = useRef({ onCardReveal, onComplete, reducedMotion, skipIntro, resting });
  callbacks.current = { onCardReveal, onComplete, reducedMotion, skipIntro, resting };

  useEffect(() => {
    const canvas = canvasRef.current, front = frontRef.current;
    if (!canvas || !front) return undefined;
    let renderer, frontRenderer, raf = 0, disposed = false;
    const still = callbacks.current.reducedMotion;
    // Low-power devices (data saver, ≤ 2 GB memory or ≤ 2 cores) get the finished scene: she is already seated and the
    // card is in place; the page renders at 1× pixel density.
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    const lowPower = Boolean(nav.connection?.saveData || (nav.deviceMemory && nav.deviceMemory <= 2) || (nav.hardwareConcurrency && nav.hardwareConcurrency <= 2));
    // The scene is drawn at the screen's own density. Where pictures take too long, first her triangles get lighter and the
    // layer with the root coarser; she herself stays sharp (sceneQuality.js). The animation always runs on real time.
    const qaFlags = import.meta.env?.DEV ? new URLSearchParams(window.location.search) : null;
    const processor = drawnByProcessor(), quality = createQuality({ start: processor || lowPower ? 3 : 1, finest: 0, lighter: processor || lowPower, fixed: qaFlags?.get('introLevel') ?? null });
    // Where the processor draws, her outline is smoothed in one small step after drawing (softEdges.js); the root and the rope have soft edges of their own.
    const byHand = processor && qaFlags?.get('introEdges') !== 'card';
    /** The screen's own pixels to a CSS px (up to 2): asked for again whenever the page changes, as it follows the zoom and the screen the window is on. */
    const screenDpr = () => Math.min(window.devicePixelRatio || 1, 2);
    const cardEl = cardRef.current;
    // The scene owns the card's position from here on (the page placed it where the intro begins).
    const wentHome = cardEl?.dataset.introCard === 'home';   // the form was used before this scene had loaded
    if (cardEl) cardEl.dataset.introCard = 'scene';
    let unready = true;   // until all of her is ready to be drawn she is not shown: drawing her for the first time would hold up the page (and somebody typing)
    const scene = new THREE.Scene(), frontScene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, 0.1, 40);
    camera.position.set(0, 0, 10);
    const frontCamera = camera.clone();   // the same view, of which only her window is drawn (drawWindow.js)
    // Back: the root under the canopy light. Front: the ranger, lit like the forest around her — warm light through
    // the canopy from above and in front, a cool green rim from behind, soft green bounce from below.
    scene.add(new THREE.HemisphereLight('#e2f1d6', '#22372a', 1.5));
    const backKey = new THREE.DirectionalLight('#ffe8c2', 1.7); backKey.position.set(-2.5, 4, 6); scene.add(backKey);
    // Lights on her (front canvas only): sun key, a soft front fill that keeps her face, hands and uniform readable, and
    // two rims from behind that lift her silhouette off the dark forest.
    const frontHemi = new THREE.HemisphereLight('#e9f3de', '#46553a', 1.75); frontScene.add(frontHemi);
    const key = new THREE.DirectionalLight('#ffe4bd', 2.6); key.position.set(2.2, 4, 3.5); frontScene.add(key);
    const fill = new THREE.DirectionalLight('#fff6ea', 1.45); fill.position.set(-0.4, 0.9, 5); frontScene.add(fill);       // soft front fill: face, arms, hands
    const rim = new THREE.DirectionalLight('#e2f8cf', 2.9); rim.position.set(-3, 2, -4); frontScene.add(rim);             // green-gold rim from behind
    const rim2 = new THREE.DirectionalLight('#ffe9c8', 1.7); rim2.position.set(3.5, 1.5, -3); frontScene.add(rim2);

    const world = { halfW: 5, halfH: WORLD_HEIGHT / 2, bgW: 10, bgH: 6, bgX: 0, ppu: 100, left: 0, top: 0, W: 1, H: 1 };
    const disposables = [];
    const ready = { bg: false, actor: null };

    // The forest itself is not drawn here: the canvases are transparent and the page's picture shows through them at full
    // resolution, also when the scene steps its own resolution down on slower computers.
    const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true; disposables.push(blank);
    const rootMaterial = new THREE.ShaderMaterial({
      uniforms: { map: { value: blank }, uShow: { value: 0 }, uPlate: { value: blank }, uPlateAt: { value: new THREE.Vector4(0, 0, 1, 1) },
        uHold: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] } },
      vertexShader: rootVertex, fragmentShader: rootFragment, transparent: true, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide,
    });
    rootMaterial.toneMapped = false; disposables.push(rootMaterial);
    const strandMaterial = new THREE.ShaderMaterial({ uniforms: rootMaterial.uniforms, vertexShader: strandVertex, fragmentShader: strandFragment, transparent: true, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide });
    strandMaterial.toneMapped = false; disposables.push(strandMaterial);
    let rootLoaded = 0;   // when it and the piece of the forest picture it grows out of are there: it fades in with the forest
    const rootReady = new THREE.TextureLoader().loadAsync(ROOT_URL).then((texture) => {
      if (disposed) { texture.dispose(); return; }
      texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8; disposables.push(texture); rootMaterial.uniforms.map.value = texture;
    }).catch(() => {});

    // The hanging root, behind the glass, and the part of it she holds, in front of her.
    const hanging = (() => {
      const geometry = new THREE.BufferGeometry();
      [['position', 3], ['uv', 2], ['shade', 1], ['grow', 2]].forEach(([name, size]) => geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array((ROOT_ROWS + 1) * 2 * size), size).setUsage(THREE.DynamicDrawUsage)));
      geometry.setIndex(Array.from({ length: ROOT_ROWS }, (_, i) => [2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3]).flat());
      const mesh = new THREE.Mesh(geometry, rootMaterial); mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.position.z = -5.4; scene.add(mesh);
      const material = new THREE.ShaderMaterial({
        uniforms: { ...rootMaterial.uniforms, uFade: { value: new THREE.Vector4(1, 0, 0, 0) }, uCard: { value: new THREE.Vector4(0, 0, 0, 0) }, uHalf: { value: new THREE.Vector2(5, 3) } },
        vertexShader: rootVertex, fragmentShader: heldFragment, transparent: true, side: THREE.DoubleSide,
      });
      material.toneMapped = false; disposables.push(material);
      const held = new THREE.Mesh(geometry, material); held.frustumCulled = false; held.renderOrder = 2; held.visible = false; frontScene.add(held);
      // Its strands in the branch: first their shade on the bark (behind the root), then the strands (over it).
      const strands = (behind) => {
        const g = new THREE.BufferGeometry(), count = STRANDS.length + (behind ? 1 : 0), row = STRAND_ROWS + 1;
        [['position', 3], ['uv', 2], ['look', 4]].forEach(([name, size]) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * row * 2 * size), size).setUsage(THREE.DynamicDrawUsage)));
        g.setIndex(Array.from({ length: count }, (_, k) => Array.from({ length: STRAND_ROWS }, (__, i) => [0, 2, 1, 1, 2, 3].map((v) => 2 * (k * row + i) + v))).flat(2));
        const m = new THREE.Mesh(g, strandMaterial); m.frustumCulled = false; m.renderOrder = behind ? 1 : 3; m.position.z = -5.4; scene.add(m); return m;
      };
      return { mesh, held, path: null, shade: strands(true), strands: strands(false), at: null };
    })();
    function drawHeldRoot({ held }, hold, stage, off) {
      held.visible = !!hold && hold.front > 0.01 && actorState.visible;
      if (!held.visible) return;
      held.position.z = wr(hold.z * stage.S);
      const c = stage.card, u = held.material.uniforms;
      u.uFade.value.set(wy(hold.y - 0.34 * stage.S), wy(hold.y - 0.2 * stage.S), hold.front, 0);
      u.uCard.value.set(wx(c.left + off.dx), wy(c.bottom + off.dy), wx(c.right + off.dx), wy(c.top + off.dy)); u.uHalf.value.set(world.halfW, world.halfH);
    }
    // Soft contact shadows where she stands or sits on the card.
    // The green pulling rope, its soft shade, its steel hook, the ring on the card's right border and the one on her harness.
    const ropeLook = (shade) => new THREE.ShaderMaterial({ vertexShader: ropeVertex, fragmentShader: ropeFragment, transparent: true, depthWrite: !shade, forceSinglePass: true, side: THREE.DoubleSide, uniforms: { uFade: { value: 1 }, uFront: { value: 1e6 }, uSoft: { value: 1 }, uShade: { value: shade ? 1 : 0 } } });
    const ropeMaterial = ropeLook(false), ropeShadowMaterial = ropeLook(true), ropeMesh = createRope(frontScene, 128, ropeMaterial, 18), ropeShadow = createRope(frontScene, 128, ropeShadowMaterial, 17);
    const steel = new THREE.MeshStandardMaterial({ color: '#4b4f43', roughness: 0.5, metalness: 0.7, transparent: true }), steelCard = steel.clone();
    const part = (group, geometry, material, order) => { const m = new THREE.Mesh(geometry, material); m.renderOrder = order; m.frustumCulled = false; group.add(m); return m; };
    const cardRing = new THREE.Group(), hook = new THREE.Group(), beltRing = new THREE.Group(); [cardRing, hook, beltRing].forEach((g) => { g.visible = false; frontScene.add(g); });
    part(cardRing, new THREE.CapsuleGeometry(0.42, 0.95, 6, 16), steelCard, 19).position.set(-1.08, 0, 0);
    part(cardRing, new THREE.TorusGeometry(0.8, 0.2, 10, 24), steelCard, 19).rotation.set(0, 0.45, 0);
    { const m = part(hook, new THREE.TorusGeometry(0.62, 0.17, 10, 24), steel, 20); m.scale.set(1.35, 0.85, 1); m.position.set(0.5, 0, 0); part(hook, new THREE.CylinderGeometry(0.5, 0.5, 0.9, 12), steel, 20).rotation.z = Math.PI / 2; hook.children[1].position.set(1.65, 0, 0); }
    part(beltRing, new THREE.TorusGeometry(0.72, 0.19, 10, 24), steel, 20);
    const blob = blobTexture(); disposables.push(blob);
    const shadowMaterial = new THREE.MeshBasicMaterial({ map: blob, color: '#000000', transparent: true, opacity: 0.4, depthWrite: false });
    const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMaterial);
    contactShadow.renderOrder = 16; contactShadow.visible = false; frontScene.add(contactShadow);
    const legShadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMaterial.clone());
    legShadow.renderOrder = 15; legShadow.visible = false; frontScene.add(legShadow);
    // Seated: a small soft shade on the card's edge under each hand, and one on the card behind each lower leg and each boot.
    const limbShades = ['Left', 'Right'].flatMap((side) => ['hand', 'shin', 'boot'].map((part) => { const m = new THREE.Mesh(contactShadow.geometry, shadowMaterial.clone()); m.renderOrder = 15; m.visible = false; m.userData = { side, part }; frontScene.add(m); return m; })); let seatShade = 0;

    const moteCount = 54, moteGeometry = new THREE.BufferGeometry(), motePositions = new Float32Array(moteCount * 3);
    const moteSeed = seeded(3);
    for (let i = 0; i < moteCount; i += 1) { motePositions[i * 3] = (moteSeed() - 0.5) * 12; motePositions[i * 3 + 1] = (moteSeed() - 0.48) * 5.5; motePositions[i * 3 + 2] = -4.1 + moteSeed() * 1.2; }
    const moteBase = motePositions.slice();
    moteGeometry.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const motes = new THREE.Points(moteGeometry, new THREE.PointsMaterial({ color: '#d4f3a8', size: 0.026, transparent: true, opacity: 0.4, depthWrite: false }));
    motes.renderOrder = 4; scene.add(motes);

    // Particles.
    const MAX_P = 220;
    const pGeometry = new THREE.BufferGeometry();
    const pAttr = (name, size) => pGeometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(MAX_P * size), size).setUsage(THREE.DynamicDrawUsage));
    pAttr('position', 3); pAttr('aSize', 1); pAttr('aAlpha', 1); pAttr('aKind', 1); pAttr('aRot', 1); pAttr('aTone', 1);
    const pMaterial = new THREE.ShaderMaterial({ vertexShader: particleVertex, fragmentShader: particleFragment, transparent: true, depthTest: false, depthWrite: false });
    pMaterial.toneMapped = false;
    const particlePoints = new THREE.Points(pGeometry, pMaterial);
    particlePoints.frustumCulled = false; particlePoints.renderOrder = 50; frontScene.add(particlePoints);
    const KIND = { dust: 0, grit: 1, leaf: 2, splash: 3, streak: 4 };

    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !byHand, powerPreference: 'high-performance' });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      frontRenderer = new THREE.WebGLRenderer({ canvas: front, alpha: true, antialias: !byHand, powerPreference: 'high-performance' });
      frontRenderer.outputColorSpace = THREE.SRGBColorSpace;
      frontRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      frontRenderer.toneMappingExposure = 1.05;
      frontRenderer.setClearColor(0x000000, 0);
      // A soft, neutral environment for her materials (skin, fabric, leather, metal) to reflect.
      let light = null;
      const surround = () => {
        const pmrem = new THREE.PMREMGenerator(frontRenderer), room = new RoomEnvironment(), made = pmrem.fromScene(room, 0.04);
        light?.dispose(); light = made; frontScene.environment = made.texture; room.dispose?.(); pmrem.dispose();
      };
      surround(); disposables.push({ dispose: () => light?.dispose() });
      // If the browser takes the graphics away for a moment (a driver restarts, the computer changes its graphics card), three.js sends everything again afterwards; only this light has to be made anew.
      front.addEventListener('webglcontextrestored', surround); disposables.push({ dispose: () => front.removeEventListener('webglcontextrestored', surround) });
    } catch {
      // No WebGL: the card glides straight to the centre and the page carries on without the scene.
      dropRangerFile();
      if (cardEl) { cardEl.style.transition = 'transform .45s cubic-bezier(.2,.7,.2,1)'; cardEl.style.transform = ''; delete cardEl.dataset.introCard; }
      callbacks.current.onCardReveal?.(); callbacks.current.onComplete?.();
      return () => {};
    }

    // The intro starts once the page's own forest picture and the root are there.
    const plate = canvas.parentElement?.querySelector('.auth-forest-plate');
    const plateTexture = () => {   // the part of it round the branch, for the root's upper end
      if (disposed || !plate?.naturalWidth) return;
      const piece = document.createElement('canvas'); piece.width = 1024; piece.height = 512; const k = 1024 / PLATE[2];   // (the whole picture is drawn, whichever of its sizes the browser took)
      piece.getContext('2d').drawImage(plate, -PLATE[0] * k, -PLATE[1] * k, BG_SIZE[0] * k, BG_SIZE[1] * k);
      const texture = new THREE.CanvasTexture(piece); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4; disposables.push(texture); rootMaterial.uniforms.uPlate.value = texture;
    };
    Promise.resolve(plate?.decode()).then(plateTexture).catch(() => {}).then(() => rootReady).finally(() => { ready.bg = true; rootLoaded = performance.now(); });

    // The ranger: the rigged GLB character (Phase 7: Phase 6's body and uniform with eyes, eyelids, five-finger hands,
    // backpack and binoculars; Phase 6 if it cannot load). Downloaded once per page session; the same instance is reused
    // when the login page mounts again.
    let actor = null;
    loadRangerModel().then((gltf) => {
      if (disposed) return;
      actor = getRangerActor(gltf, { anisotropy: Math.min(frontRenderer.capabilities.getMaxAnisotropy(), 4) });
      // The front lights were set for the previous ranger's very dark textures; with Phase 6's true-colour albedo they
      // washed the uniform out (shirt #556B2F rendered #aabe6c, black harness as olive grey). Same lights, lower
      // exposure on the front canvas only (ranger, rope; the forest behind is untouched): lit cloth now reads
      // about 1.5x its palette colour (shirt #809846, hat #507247, boots #77513d), as a sunlit figure should.
      if (!actor.legacy) frontRenderer.toneMappingExposure = 0.68;
      actor.meshes.forEach((mesh) => {
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((material) => {
          if (!actor.legacy) {
            // Phase 6: the baked textures and PBR values are the final look; only how much of the room environment they
            // reflect is set here (skin a little less than cloth, leather and metal, as before).
            // Eyes and lens glass reflect the room a little more: a living catchlight in her eyes.
            // Lashes and brow hairs barely reflect it (as fine hair they read grey otherwise).
            material.envMapIntensity = /Skin|Lips|Lid/.test(material.name) ? 0.45 : /Eye$|Glass/.test(material.name) ? 1.1
              : /Lashes|Brow/.test(material.name) ? 0.15 : 0.6;
            // Lips and brows a touch deeper than in the Blender file, so her smile and brows read at page size
            // (Phase 7b face: natural rose lips, dark brown brows). Phase 7d lips carry their own texture (soft border,
            // darker corners); a flat tint is only the fallback for an older model without it.
            if (/_(Face|Head)_Skin$/.test(material.name)) clearSkin(material, /Face/.test(material.name));
            // Her eyes keep their own dark brown: shining less, they stand out from the white at this size. (One small light in them stays.)
            if (/Iris/.test(material.name)) { material.envMapIntensity = 0.3; material.color.multiplyScalar(0.55); }
            if (/Sclera/.test(material.name)) material.envMapIntensity = 0.7;
            if (material.name === 'ZOVIVE_Lips') { if (!material.map) material.color.set('#a3524f'); material.roughness = 0.42; }
            if (material.name === 'ZOVIVE_Brows') material.color.set('#2f2015');
            if (material.name === 'ZOVIVE_MouthLine') material.color.set('#3a1614');
            return;
          }
          // Skin: the export multiplies the skin texture by a deep orange; a lighter, more natural tan reads better in
          // the forest light (same texture, same detail).
          if (material.name === 'Skin') material.color.setRGB(0.72, 0.47, 0.33);
          // Uniform shirt: the export lost its olive tint (#536B3D in her settings) and came out near-black; restore
          // it (keeping the fabric's normal map) so the uniform reads against the forest.
          if (material.name === 'Uniform shirt') { material.map = null; material.color.set('#5b7044'); material.needsUpdate = true; }
          if (material.name === 'Skin') material.roughness = 0.74;
          if (material.normalMap && /pants|shirt|Backpack|Boot|belt|straps/i.test(material.name)) material.normalScale.set(1.4, 1.4);
          material.envMapIntensity = /Skin|Eyes/.test(material.name) ? 0.45 : 0.6;
        });
      });
      // Both pairs of sunglasses off, so her eyes (and where she looks) can be seen.
      actor.meshes.forEach((mesh) => { if (/Aviators|Sunglasses/.test(mesh.material?.name || '')) mesh.visible = false; });
      // The green rope coil on her hip and the carabiner it hangs from stay hidden: the pulling rope comes from the ring on her belt (Phase 7e fills the hip under
      // them, so nothing opens up).
      actor.meshes.forEach((mesh) => { if (/(^|_)(Rope|Carabiner_Metal)$/.test(mesh.material?.name || '')) mesh.visible = false; });
      // Thin hairs, seen from both sides, are drawn once and not twice (that also made three.js look up their shaders again in every picture).
      actor.meshes.forEach((mesh) => { mesh.material.forceSinglePass = true; });
      actor.setVisible(false);
      frontScene.add(actor.root);
      ready.actor = true;
    }).catch(() => { ready.actor = false; });

    // ------------------------------------------------------------ px ↔ world
    const wx = (px) => px / world.ppu - world.halfW;
    const wy = (py) => world.halfH - py / world.ppu;
    const wr = (r) => r / world.ppu;
    const sx = (x) => (x + world.halfW) * world.ppu;
    const sy = (y) => (world.halfH - y) * world.ppu;

    // ------------------------------------------------------------ layout from the DOM
    let intro = null, dpr = 1;
    // The card's resting box (layout position, ignoring the tow transform) and how far it is shifted right now.
    const measureCard = () => {
      const card = cardRef.current, parent = card?.offsetParent;
      if (!card || !parent || !card.offsetWidth || !card.offsetHeight) return null;
      const box = parent.getBoundingClientRect();
      const left = box.left + card.offsetLeft - world.left, top = box.top + card.offsetTop - world.top;
      const now = card.getBoundingClientRect();
      return { left, top, right: left + card.offsetWidth, bottom: top + card.offsetHeight, shiftX: now.left - world.left - left, shiftY: now.top - world.top - top };
    };
    // Text and controls near the top of the card: her seated legs hang over empty glass instead.
    const measureBlocked = (cardBox) => {
      const card = cardRef.current;
      if (!card || !cardBox) return [];
      const out = [];
      const reach = cardBox.top + 0.45 * (cardBox.bottom - cardBox.top);
      const push = (r) => {
        const rr = { left: r.left - world.left - cardBox.shiftX, right: r.right - world.left - cardBox.shiftX, top: r.top - world.top - cardBox.shiftY, bottom: r.bottom - world.top - cardBox.shiftY };
        if (r.width && r.height && rr.top < reach) out.push(rr);
      };
      const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent.trim()) continue;
        range.selectNodeContents(node);
        [...range.getClientRects()].forEach(push);
      }
      card.querySelectorAll('input, button, select, textarea, .auth-encryption, .auth-eyebrow').forEach((el) => { if (el.offsetParent) push(el.getBoundingClientRect()); });
      return out;
    };
    // Places of the picture on screen (px), from the backdrop's placement.
    const onScreen = (pts) => {
      const u2x = (u) => sx(world.bgX - world.bgW / 2 + u * world.bgW);
      const v2y = (v) => sy(world.bgH / 2 - v * world.bgH);
      return pts.map(([x, y]) => [u2x(x / BG_SIZE[0]), v2y(y / BG_SIZE[1])]);
    };

    /** Where a root grows out of the branch, on this screen (px): the place (x, y) where it leaves the bark, how far down the root that is (from, S px), where the branch ends below it (edge),
     * from where on it hangs quite freely (free: above her hands), its thickness and the branch's slope there. Above that place it does not move. */
    function growth(len, grip, stage) {
      const top = stage.root, { calm } = stage.hang, b = stage.branch;
      const under = (x) => { let i = 1; while (i < b.length - 1 && x > b[i][0]) i += 1; const p = b[i - 1], q = b[i]; return mix(p[1], q[1], clamp((x - p[0]) / (q[0] - p[0]), 0, 1)); };
      const edge = Math.max(0.03 * stage.S, under(top.x) - top.y), from = GROW.deep * edge, a = len / calm.length, line = [[top.x, top.y]];
      for (let i = 0; i < 6; i += 1) { const p = line[i]; line.push([p[0] + a * Math.sin(calm[i]), p[1] + a * Math.cos(calm[i])]); }
      const at = (s) => { const i = Math.min(5, Math.floor(s / a)), f = s / a - i; return [mix(line[i][0], line[i + 1][0], f), mix(line[i][1], line[i + 1][1], f)]; }, p = at(from), thick = ROOT_WIDTH * stage.hang.full;
      return { key: `${top.x}:${top.y}:${len}:${grip}`, x: p[0], y: p[1], at, from, edge, free: Math.max(from + 1.2 * thick, Math.min(grip - 0.09 * stage.S, 0.62 * stage.S)), thick, slope: (under(p[0] + 2 * thick) - under(p[0] - 2 * thick)) / (4 * thick) };
    }

    // The root along its simulated line: its strip of bark, bent with it.
    const tmpP = { x: 0, y: 0, tx: 0, ty: 0 }, tmpQ = { x: 0, y: 0, tx: 0, ty: 1 };
    /** A place on the root as it is drawn: fixed where it grows out of the branch, below that more and more where its movement takes it. */
    function onRoot(R, s, o) {
      const G = R.at, path = R.path;
      path.at(clamp(s / R.len, 0, 1) * path.total, o); const l = Math.sqrt(o.tx * o.tx + o.ty * o.ty) || 1; o.tx /= l; o.ty /= l;
      if (s >= G.free) return o;
      if (s <= G.from) { const p = G.at(Math.max(0, s)), q = G.at(Math.max(0, s) + 1); o.x = p[0]; o.y = p[1] + Math.min(0, s); o.tx = q[0] - p[0]; o.ty = q[1] - p[1]; return o; }
      const u = (s - G.from) / (G.free - G.from), k = 1 - u * u * (3 - 2 * u), dk = (-6 * u * (1 - u)) / (G.free - G.from);
      o.x += R.dx * k; o.y += R.dy * k; o.tx += R.dx * dk; o.ty += R.dy * dk; const m = Math.sqrt(o.tx * o.tx + o.ty * o.ty) || 1; o.tx /= m; o.ty /= m;
      return o;
    }
    function drawRoot(R, { len: L, pts: pts0, twist = 0, grip: free = L }, stage, hold) {
      if (!R.path) R.path = makePath(pts0.length + 2);
      R.path.build(pts0, pts0.length); R.len = L;
      if (!R.at || R.at.stage !== stage) { R.at = growth(L, free, stage); R.at.stage = stage; }
      const G = R.at; R.path.at((G.from / L) * R.path.total, tmpP); R.dx = G.x - tmpP.x; R.dy = G.y - tmpP.y;
      const g = R.mesh.geometry.attributes, wide = STRIP_WIDE * stage.hang.full, out = hold?.out || 0, pos = g.position.array, uv = g.uv.array, sh = g.shade.array, gr = g.grow.array, S = stage.S, grip = hold ? hold.low ?? hold.s : L, first = STRIP_FROM;
      const head = Math.min(G.from, 0.9 * G.thick);   // it fades out over this length above the place where it leaves the bark
      for (let i = 0; i <= ROOT_ROWS; i += 1) {
        const k = i / ROOT_ROWS, s = k * STRIP_LONG * L, past = Math.max(0, s - L);
        onRoot(R, Math.min(s, L), tmpP);
        const x = tmpP.x + tmpP.tx * past, y = tmpP.y + tmpP.ty * past, nx = tmpP.ty, ny = -tmpP.tx;   // to its right when it hangs down
        const fore = wr(out * S * smoothstep(0.13 * S, 0.24 * S, s - grip));   // between her arms at her hands, below them it hangs on the viewer's side of her
        const d = (s - G.from) / G.thick, flare = 1 + GROW.flare * (d < 0 ? 1 : Math.exp(-((d / 1.5) ** 1.6)));
        for (let side = 0; side < 2; side += 1) {
          const j = i * 2 + side, w = (side - 0.5) * wide * flare;
          pos[j * 3] = wx(x + nx * w); pos[j * 3 + 1] = wy(y + ny * w); pos[j * 3 + 2] = fore;
          uv[j * 2] = 1 - side; uv[j * 2 + 1] = (1 - k) * (1 - first); sh[j] = twist * k;
          gr[j * 2] = 1 - smoothstep(G.from, Math.max(G.edge, G.from + 0.5 * G.thick) + 0.6 * G.thick, s); gr[j * 2 + 1] = smoothstep(G.from - 0.55 * head, G.from + (side ? 0.6 : 1) * G.thick, s);   // (it sinks softly into the thin end of the branch)
        }
      }
      g.position.needsUpdate = true; g.uv.needsUpdate = true; g.shade.needsUpdate = true; g.grow.needsUpdate = true;
      drawStrands(R, stage);
    }
    /** The strands: each from its end in the branch's bark, along the branch and down into the root; and their shade, with that of the root itself where it hangs before the branch. */
    function drawStrands(R, stage) {
      const G = R.at, U = G.thick, list = STRANDS, long = STRIP_LONG * R.len, high = 1.05 * G.from + 0.45 * U;   // (high: no strand begins above the branch)
      const ribbon = (mesh, k, n, point, width, look) => {
        const g = mesh.geometry.attributes, pos = g.position.array, uv = g.uv.array, lk = g.look.array;
        for (let i = 0; i <= n; i += 1) {
          const t = i / n; point(t, tmpQ); const l = Math.sqrt(tmpQ.tx * tmpQ.tx + tmpQ.ty * tmpQ.ty) || 1, nx = tmpQ.ty / l, ny = -tmpQ.tx / l, w = width(t), q = look(t);
          for (let side = 0; side < 2; side += 1) {
            const j = (k * (n + 1) + i) * 2 + side, e = side * 2 - 1;
            pos[j * 3] = wx(tmpQ.x + nx * w * e); pos[j * 3 + 1] = wy(tmpQ.y + ny * w * e); pos[j * 3 + 2] = 0;
            uv[j * 2] = q.u + 0.13 * e; uv[j * 2 + 1] = q.v; lk[j * 4] = e; lk[j * 4 + 1] = q.show; lk[j * 4 + 2] = q.deep; lk[j * 4 + 3] = q.shade;
          }
        }
      };
      list.forEach(([px, up, w, down, off], k) => {
        const x0 = G.x + px * U, y0 = G.y - Math.min(up * U, high) + px * U * G.slope; onRoot(R, G.from + down * U, tmpP);
        const x3 = tmpP.x + tmpP.ty * off * U, y3 = tmpP.y - tmpP.tx * off * U, reach = 0.75 * down * U + 0.2 * up * U, x2 = x3 - tmpP.tx * reach, y2 = y3 - tmpP.ty * reach, x1 = x0 + 0.62 * (G.x + 0.6 * off * U - x0), y1 = y0 + 0.3 * (y2 - y0) + 0.12 * U;
        const curve = (ox, oy) => (t, o) => {
          const a = 1 - t, b0 = a * a * a, b1 = 3 * a * a * t, b2 = 3 * a * t * t, b3 = t * t * t, wave = 0.07 * U * Math.sin(9 * t + 2.1 * k) * Math.sin(Math.PI * t);
          o.tx = 3 * (a * a * (x1 - x0) + 2 * a * t * (x2 - x1) + t * t * (x3 - x2)); o.ty = 3 * (a * a * (y1 - y0) + 2 * a * t * (y2 - y1) + t * t * (y3 - y2));
          const l = Math.sqrt(o.tx * o.tx + o.ty * o.ty) || 1; o.x = b0 * x0 + b1 * x1 + b2 * x2 + b3 * x3 + (o.ty / l) * wave + ox; o.y = b0 * y0 + b1 * y1 + b2 * y2 + b3 * y3 - (o.tx / l) * wave + oy;
        };
        const width = (t) => 0.5 * w * U * (0.42 + 0.7 * smoothstep(0, 0.6, t) - 0.3 * smoothstep(0.75, 1, t)), length = Math.hypot(x3 - x0, y3 - y0) * 1.08, v0 = 0.8 - 0.083 * ((k * 3) % 7);
        const show = (t) => smoothstep(0, 0.58, t) * (1 - smoothstep(0.66, 1, t));
        ribbon(R.strands, k, STRAND_ROWS, curve(0, 0), width, (t) => ({ u: 0.44 + 0.035 * (k % 3), v: v0 - (t * length) / long, show: show(t), deep: 1 - smoothstep(0.45, 1, t) * smoothstep(G.edge - G.from, G.edge - G.from + U, down * U), shade: 0 }));
        ribbon(R.shade, k, STRAND_ROWS, curve(0.1 * U, 0.17 * U), (t) => 1.7 * width(t), (t) => ({ u: 0, v: 0, show: 0.34 * show(t), deep: 0, shade: 1 }));
      });
      // The root's own shade on the branch, down to the branch's lower edge.
      ribbon(R.shade, list.length, STRAND_ROWS, (t, o) => { onRoot(R, mix(G.from - 0.3 * U, Math.max(G.edge, G.from + 0.4 * U), t), o); o.x += 0.2 * U; o.y += 0.16 * U; }, () => 0.85 * U,
        (t) => ({ u: 0, v: 0, show: 0.55 * smoothstep(0, 0.35, t) * (1 - smoothstep(0.75, 1, t)), deep: 0, shade: 1 }));
      [R.strands, R.shade].forEach((m) => { ['position', 'uv', 'look'].forEach((n) => { m.geometry.attributes[n].needsUpdate = true; }); });
    }

    // ------------------------------------------------------------ the card's position
    let appliedCard = { dx: null, dy: null, turn: null }; const cardRest = { x: 0, y: 0 };
    function placeCard(off) {
      const card = cardRef.current;
      if (!card) return;
      const dx = Math.round(off.dx * 10) / 10, dy = Math.round(off.dy * 10) / 10, turn = Math.round((off.tilt || 0) * 1e5) / 1e5;
      if (dx === appliedCard.dx && dy === appliedCard.dy && turn === appliedCard.turn) return;
      appliedCard = { dx, dy, turn };
      card.style.transition = 'none';
      // It always stands on whole pixels of the screen, also while it moves: so its type and lines stay sharp (at a display scaling of 125 %, say, its centred place lies between two of them).
      const D = window.devicePixelRatio || 1, x = Math.round((cardRest.x + dx) * D) / D - cardRest.x, y = Math.round((cardRest.y + dy) * D) / D - cardRest.y;
      card.style.transform = Math.abs(x) > 1e-3 || Math.abs(y) > 1e-3 || turn ? `translate(${x.toFixed(4)}px, ${y.toFixed(4)}px)${turn ? ` rotate(${turn}rad)` : ''}` : '';
      card.classList.toggle('auth-card-towed', !!(dx || dy || turn));
    }

    // ------------------------------------------------------------ the ranger
    const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), vP = new THREE.Vector3(), vT = new THREE.Vector3();
    const vS1 = new THREE.Vector3(), vS2 = new THREE.Vector3();
    const LIMB_END = { leftArm: 'LeftHand', rightArm: 'RightHand', leftLeg: 'LeftFoot', rightLeg: 'RightFoot' };
    const contactProbe = import.meta.env.DEV && /[?&](introAt|rangerClip)=/.test(window.location.search) ? [] : null;
    const hipLocal = new THREE.Vector3(...HIP);
    const actorState = { hip: null, k: 1, visible: false, lastT: null, smile: 0, brow: 0, react: null };
    // Blinks every 2.6–5 s (a fixed, irregular rhythm on the intro's own clock, so a frame looks the same when replayed):
    // the lids close in 70 ms, stay shut 40 ms and open over 150 ms.
    const BLINK_GAPS = [2.6, 3.7, 3.1, 4.4, 2.8, 3.5, 5.0, 3.0];
    const BLINK_CYCLE = BLINK_GAPS.reduce((a, b) => a + b, 0);
    const blinkAt = (t) => {
      if (!(t > 0.9)) return 0;
      let s0 = 0.9 + Math.floor((t - 0.9) / BLINK_CYCLE) * BLINK_CYCLE;
      for (let i = 0; i < BLINK_GAPS.length && s0 + BLINK_GAPS[i] <= t; i += 1) s0 += BLINK_GAPS[i];
      const u = t - s0;
      if (u < 0.07) { const x = u / 0.07; return x * x; }
      if (u < 0.11) return 1;
      if (u < 0.26) { const x = (u - 0.11) / 0.15; return 1 - x * (2 - x); }
      return 0;
    };
    // Her expression through the intro (smile, raised brows): alert in the leap and the flip, focused on the root,
    // pleased once she lands and sits. Eyes: up the root while she climbs.
    const EXPRESSION = {
      RunIn: [0.25, 0.25], JumpIn: [0.25, 0.35], JumpAirborne: [0.3, 0.45], RootCatch: [0.2, 0.3], Hanging: [0.25, 0.2], SwingRight: [0.35, 0.2],
      LeapToTree: [0.3, 0.35], TreePush: [0.25, 0.4], FlipToCard: [0.4, 0.35],
      LandingPrep: [0.4, 0.25], LandingAbsorb: [0.55, 0.1], SitDown: [0.7, 0.05], Sit: [0.8, 0.05], InteractiveSitIdle: [0.8, 0.05], Greeting: [1, 0.3],
    };
    function driveFace(desc, frame, dt) {
      if (!actor?.hasFace) return;
      const now = performance.now();
      let [smileT, browT] = EXPRESSION[desc.phase || frame?.phase] || [0.6, 0.05];
      // Brows alive: a slow, slight lift and settle (and a little more when she glances up), never fixed.
      const tt = intro?.time ?? 0;
      browT += 0.06 * Math.max(0, Math.sin(tt * 0.9)) + 0.04 * Math.max(0, -(desc.tweaks?.eyePitch || 0));
      const r = actorState.react;
      if (r && now - r.t < 1600) {
        if (r.kind === 'submit') { smileT = 0.85; browT = 0.35; } else if (r.kind === 'error') { smileT = 0; browT = 0.45; }
      }
      const k = dt > 0 ? 1 - Math.exp(-dt * 5) : 1;
      actorState.smile += (smileT - actorState.smile) * k; actorState.brow += (browT - actorState.brow) * k;
      actor.expression({ blink: still ? 0 : blinkAt(intro?.time ?? 0), smile: actorState.smile, brow: actorState.brow });
    }
    const LIMB_JOINTS = { leftArm: ['LeftArm', 'LeftForeArm', 'LeftHand'], rightArm: ['RightArm', 'RightForeArm', 'RightHand'], leftLeg: ['LeftUpLeg', 'LeftLeg', 'LeftFoot'], rightLeg: ['RightUpLeg', 'RightLeg', 'RightFoot'] };
    // A planted boot keeps its own level (or a given heel lift) whatever the shin above it does.
    const flatSole = { set: false, left: new THREE.Quaternion(), right: new THREE.Quaternion() };
    const qS1 = new THREE.Quaternion(), qS2 = new THREE.Quaternion(), qS3 = new THREE.Quaternion(), X_AXIS = new THREE.Vector3(1, 0, 0), Y_UP = new THREE.Vector3(0, 1, 0), Z_AXIS = new THREE.Vector3(0, 0, 1);
    /** Keep a planted boot flat: on level ground, or (wall) against the tree on the right, its toes up. */
    function plantSole(side, w, heel, yaw, wall) {
      if (!(w > 0)) return;
      const foot = actor.bones[side === 'left' ? 'LeftFoot' : 'RightFoot'];
      qS1.setFromAxisAngle(Y_UP, wall ? Math.PI / 2 : yaw).multiply(qS2.setFromAxisAngle(X_AXIS, heel)).multiply(flatSole[side]);
      if (wall) qS1.premultiply(qS2.setFromAxisAngle(Z_AXIS, Math.PI / 2));
      foot.parent.getWorldQuaternion(qS3);
      foot.quaternion.slerp(qS3.invert().multiply(qS1), w); foot.updateMatrixWorld(true);
    }
    /** Let both hands sink at the wrist by this angle, so the palms lie on the card's edge. */
    function dropHands(a, right = 1) {
      actor.world('LeftArm', vS1); actor.world('RightArm', vS2); vS1.sub(vS2).normalize(); vS2.set(0, 1, 0); vS1.cross(vS2).normalize();   // her forward
      ['LeftHand', 'RightHand'].forEach((n, i) => {
        const b = actor.bones[n];
        b.getWorldQuaternion(qS1); b.parent.getWorldQuaternion(qS2);
        b.quaternion.copy(qS2.invert().multiply(qS3.setFromAxisAngle(vS1, i ? a * right : -0.4 * a)).multiply(qS1)); b.updateMatrixWorld(true);
      });
    }
    /** Swing the ponytail's bones away from her back by these angles, about her own left-right axis. */
    function swingTail(angles) {
      actor.world('LeftArm', vS1); actor.world('RightArm', vS2); vS1.sub(vS2).normalize();
      angles.forEach((a, i) => {
        const b = actor.bones[`ZOVIVE_Ponytail_0${i + 1}`];
        if (!b || !a) return;
        b.getWorldQuaternion(qS1); b.parent.getWorldQuaternion(qS2);
        b.quaternion.copy(qS2.invert().multiply(qS3.setFromAxisAngle(vS1, a)).multiply(qS1)); b.updateMatrixWorld(true);
      });
    }
    /** Her raised right hand, open, its palm to the viewer; tilt: how far the fingers lean to the right on screen (radians). */
    const mP0 = new THREE.Matrix4(), mP1 = new THREE.Matrix4(), vP1 = new THREE.Vector3(), vP2 = new THREE.Vector3(), vP3 = new THREE.Vector3();
    const PALM_SIDE = new THREE.Vector3(0.12, 0, 0.99);   // where her knuckle joints' line points when the broad palm faces the viewer (they sit in depth in her hand)
    function showPalm(w, tilt) {
      const arm = actor.bones.RightForeArm, hand = actor.bones.RightHand;
      if (!actor.bones.RightHandIndex1 || !actor.bones.RightHandPinky1) return;
      const basis = (m, up, side) => { vP3.crossVectors(side, up).normalize(); vP2.crossVectors(up, vP3).normalize(); return m.makeBasis(vP2, up, vP3); };
      const now = () => { actor.world('RightHand', vS1); actor.world('RightHandMiddle1', vP1).sub(vS1).normalize(); actor.world('RightHandIndex1', vP2).sub(actor.world('RightHandPinky1', vS2)); return vP1; };
      // Half of the turn comes from the forearm, as it does in a real arm; the rest from the wrist.
      now(); actor.world('RightForeArm', vT); const line = vS1.clone().sub(vT).normalize(), a = vP2.clone().addScaledVector(line, -vP2.dot(line)).normalize(), b = PALM_SIDE.clone(); b.addScaledVector(line, -b.dot(line)).normalize();
      const twist = Math.atan2(vT.crossVectors(a, b).dot(line), a.dot(b));
      arm.getWorldQuaternion(qS1); arm.parent.getWorldQuaternion(qS2); arm.quaternion.copy(qS2.invert().multiply(qS3.setFromAxisAngle(line, 0.5 * twist * w)).multiply(qS1)); arm.updateMatrixWorld(true);
      now(); basis(mP0, vP1, vP2.clone());
      basis(mP1, vP1.set(Math.sin(tilt), Math.cos(tilt), 0.08).normalize(), vS2.copy(PALM_SIDE));
      qS1.setFromRotationMatrix(mP1).multiply(qS2.setFromRotationMatrix(mP0).invert());   // from how it is to how it should be
      hand.getWorldQuaternion(qS3); qS1.multiply(qS3); qS3.slerp(qS1, w); hand.parent.getWorldQuaternion(qS2); hand.quaternion.copy(qS2.invert().multiply(qS3)); hand.updateMatrixWorld(true);
      // Fingers straight, a little apart, the tips just leaning forward.
      for (const [name, a, c] of [['Thumb', 0.75, 0.25], ['Index', 0.03, 0.06], ['Middle', 0, 0.05], ['Ring', -0.06, 0.07], ['Pinky', -0.12, 0.1]]) for (let j = 1; j < 4; j += 1) {
        const f = actor.bones[`RightHand${name}${j}`], tip = actor.bones[`RightHand${name}${j + 1}`]; if (!f || !tip || (name === 'Thumb' && j === 1)) continue;
        f.getWorldPosition(vP1); tip.getWorldPosition(vP2).sub(vP1).normalize(); vP3.set(Math.sin(tilt + a), Math.cos(tilt + a), c * j).normalize();
        f.getWorldQuaternion(qS1); f.parent.getWorldQuaternion(qS2); qS3.setFromUnitVectors(vP2, vP3).multiply(qS1); qS1.slerp(qS3, w); f.quaternion.copy(qS2.invert().multiply(qS1)); f.updateMatrixWorld(true);
      }
    }
    /** Close a hand round the root: the fist turns towards the root's line (as far as a wrist does) and its hollow, not her wrist, goes to the point. */
    const vF = new THREE.Vector3(), vG = new THREE.Vector3(), vH = new THREE.Vector3();
    function fistAt(side, out) { actor.world(`${side}HandMiddle1`, out); actor.world(`${side}HandMiddle3`, vH); return out.add(vH).multiplyScalar(0.5); }
    function grasp(c, goal, pole) {
      const side = c.limb === 'leftArm' ? 'Left' : 'Right', hand = actor.bones[`${side}Hand`], w = c.w ?? 1, f = c.fist * smoothstep(0.2, 1, w);
      if (!actor.bones[`${side}HandMiddle3`] || !actor.bones[`${side}HandPinky1`]) { actor.reach(c.limb, goal, pole, w, false); return; }
      const start = actor.world(`${side}Hand`, new THREE.Vector3()).clone();
      vG.lerpVectors(start, goal, w); actor.reach(c.limb, vG, pole, 1, false);
      const free = hand.quaternion.clone();
      const off = new THREE.Vector3(), chain = [...LIMB_JOINTS[c.limb].slice(0, 2).map((j) => actor.bones[j]), hand], best = { err: Infinity, q: chain.map((b) => b.quaternion.clone()) };
      for (let n = 0; n < 60; n += 1) {
        // the turn of the wrist, anew for the arm as it is now
        hand.quaternion.copy(free); hand.updateMatrixWorld(true);
        actor.world(`${side}HandIndex1`, vF); actor.world(`${side}HandPinky1`, vG); vF.sub(vG).normalize();   // the fist's own line, thumb side up
        vG.set(-c.along[0], c.along[1], 0);
        const angle = vF.angleTo(vG);
        if (angle > 1e-3) {
          vH.crossVectors(vF, vG).normalize(); hand.getWorldQuaternion(qS1); hand.parent.getWorldQuaternion(qS2);
          hand.quaternion.copy(qS2.invert().multiply(qS3.setFromAxisAngle(vH, 0.75 * (1 - Math.exp(-angle / 0.75)) * f)).multiply(qS1)); hand.updateMatrixWorld(true);
        }
        fistAt(side, vF);
        if (n > 0 && w === 1) {
          const err = vF.distanceTo(goal); if (err < 0.0015) break;
          if (err < best.err) { best.err = err; chain.forEach((b, i) => best.q[i].copy(b.quaternion)); }
          if (n === 59) { chain.forEach((b, i) => b.quaternion.copy(best.q[i])); chain[0].updateMatrixWorld(true); break; }   // (between two ways to bend the wrist: the closest it came)
        } else if (n === 59) break;
        actor.world(`${side}Hand`, vG); vF.sub(vG); off.lerp(vF, n ? (n < 8 ? 0.6 : n < 20 ? 0.3 : 0.12) : 1);   // (gentler and gentler: a sharply bent arm turns the hand a lot)
        actor.reach(c.limb, vG.copy(goal).addScaledVector(off, -f).sub(start).multiplyScalar(w).add(start), pole, 1, false);
      }
    }
    /**
     * Hold a root as a hand does: her palm lies on its bark, with the thumb upwards, and each finger bends round it, joint by joint, just as far as the bark lets it; the thumb goes round the other way.
     * c.round: { z: the depth of the root's middle, r: how far from it her palm lies (S) }; c.along: the root's direction; c.fist: 0.3 her hand is open … 1 closed; goal: the place in the middle of the
     * root. On its way to a root her hand is open, its fingers only a little bent (wide: radians). The hand goes on in the direction of her forearm and turns to the root only as far as a wrist can; half of the turn about her arm comes from the forearm.
     */
    const HOLD = { palm: 0.016, at: 0.74, finger: 0.0095, wrist: 0.85, twist: 0.55, bend: [1.25, 1.5, 1], open: 0.03, wide: [0.05, 0.3, 0.5] }, FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
    const hU = new THREE.Vector3(), hF = new THREE.Vector3(), hA = new THREE.Vector3(), hM = new THREE.Vector3(), hP = new THREE.Vector3(), hT = new THREE.Vector3(), hC = new THREE.Vector3(), hW = new THREE.Vector3(), hS = new THREE.Vector3(), hD = new THREE.Vector3(), hE = new THREE.Vector3(), hG = new THREE.Vector3(), hQ = new THREE.Quaternion(), holdMiss = { Left: 0, Right: 0 };
    /** Turn a bone in the world: by q, w of it. */
    const turnBone = (bone, q, w) => { bone.getWorldQuaternion(qS1); bone.parent.getWorldQuaternion(qS2); qS3.copy(q).multiply(qS1); qS1.slerp(qS3, w); bone.quaternion.copy(qS2.invert().multiply(qS1)); bone.updateMatrixWorld(true); };
    /** Her hand's own frame: along its middle (m), towards the thumb (t). */
    const handFrame = (side, m, t) => { actor.world(`${side}Hand`, hG); actor.world(`${side}HandMiddle1`, m).sub(hG).normalize(); actor.world(`${side}HandIndex1`, t).sub(actor.world(`${side}HandPinky1`, hG)); t.addScaledVector(m, -t.dot(m)).normalize(); };
    function holdRoot(c, goal, pole, yaw, S) {
      const side = c.limb === 'leftArm' ? 'Left' : 'Right', own = side === 'Right' ? 1 : -1, B = actor.bones, hand = B[`${side}Hand`], fore = B[`${side}ForeArm`], w = c.w ?? 1, shut = clamp((c.fist - 0.3) / 0.7, 0, 1), k = actorState.k;
      const r = wr(c.round.r * S), start = actor.world(`${side}Hand`, hS).clone(); goal.z = wr(c.round.z * S) + (goal.z - wr((c.round.z + 0.015) * S)) * (1 - shut);
      const palm = actor.world(`${side}HandMiddle1`, hG).distanceTo(start);
      hU.set(-c.along[0], c.along[1], 0).normalize(); hC.copy(goal).addScaledVector(hF.set(Math.sin(yaw), 0, Math.cos(yaw)), -0.5 * palm);
      for (let n = 0; n < 7; n += 1) {
        hW.lerpVectors(start, hC, w); actor.reach(c.limb, hW, pole, 1, false);
        actor.world(`${side}Hand`, hA).sub(actor.world(`${side}ForeArm`, hG)).normalize();   // her forearm
        hF.set(Math.sin(yaw), 0, Math.cos(yaw)).addScaledVector(hA, 0.9).addScaledVector(hU, -(0.9 * hA.dot(hU))); hF.addScaledVector(hU, -hF.dot(hU)).normalize();   // straight round the root, away from her
        hP.crossVectors(hU, hF).multiplyScalar(own);   // where her palm looks
        const angle = hA.angleTo(hF), turn = angle < 1e-3 ? 1 : (HOLD.wrist * (1 - Math.exp(-angle / HOLD.wrist))) / angle;
        hM.copy(hA).multiplyScalar(Math.sin((1 - turn) * angle)).addScaledVector(hF, Math.sin(turn * angle)); hM.addScaledVector(hP, -hM.dot(hP)).normalize();
        hD.copy(goal).addScaledVector(hP, -(r + HOLD.palm * k + HOLD.open * wr(S) * (1 - shut))).addScaledVector(hM, -HOLD.at * palm);   // her wrist, so that her palm lies on the bark
        if (n) hC.lerp(hD, 0.75); else hC.copy(hD);
      }
      hW.lerpVectors(start, hC, w); actor.reach(c.limb, hW, pole, 1, false);
      const to = smoothstep(0.2, 1, w); hT.crossVectors(hM, hP).multiplyScalar(own);
      // The turn about her arm: from the forearm, then the wrist.
      actor.world(`${side}Hand`, hA).sub(actor.world(`${side}ForeArm`, hG)).normalize(); handFrame(side, hD, hE);
      const flat = (v) => v.addScaledVector(hA, -v.dot(hA)).normalize(), e0 = flat(hE.clone()), e1 = flat(hT.clone()), twist = Math.atan2(hG.crossVectors(e0, e1).dot(hA), e0.dot(e1));
      turnBone(fore, hQ.setFromAxisAngle(hA, HOLD.twist * twist), to); holdMiss.twist = twist;
      handFrame(side, hD, hE); mP0.makeBasis(hD, hE, hG.crossVectors(hD, hE)); mP1.makeBasis(hM, hT, hG.crossVectors(hM, hT));
      turnBone(hand, hQ.setFromRotationMatrix(mP1).multiply(qS3.setFromRotationMatrix(mP0).invert()), to);
      handFrame(side, hD, hE); actor.world(`${side}Hand`, hG).addScaledVector(hD, HOLD.at * palm);   // where the middle of her palm came to
      holdMiss[side] = hG.distanceTo(hD.copy(goal).addScaledVector(hP, -(r + HOLD.palm * k + HOLD.open * wr(S) * (1 - shut)))) * world.ppu;
      // Her fingers.
      const does = smoothstep(0.5, 1, w), R = r + HOLD.finger * k; if (does <= 0) return;
      const far = (v) => { hE.copy(v).sub(goal); return hE.addScaledVector(hU, -hE.dot(hU)).length(); };
      const dir = (a) => hD.copy(hM).multiplyScalar(Math.cos(a)).addScaledVector(hP, Math.sin(a));
      for (const name of FINGERS) {
        actor.world(`${side}Hand${name}1`, hW); let bent = -0.2;
        for (let j = 1; j < 4; j += 1) {
          const bone = B[`${side}Hand${name}${j}`], next = B[`${side}Hand${name}${j + 1}`]; if (!bone || !next) break;
          bone.getWorldPosition(vS1); next.getWorldPosition(vS2); const L = vS1.distanceTo(vS2), most = bent + HOLD.bend[j - 1]; let a = j > 1 ? bent - 0.05 : bent;
          while (a < most && far(hG.copy(hW).addScaledVector(dir(a), L)) > R) a += 0.04;
          bent = a; a = mix(HOLD.wide[j - 1], a, shut);
          turnBone(bone, hQ.setFromUnitVectors(vS2.sub(vS1).normalize(), dir(a)), does); hW.addScaledVector(dir(bent), L);
        }
      }
      // Her thumb: up along the root and round its other side.
      for (let j = 1; j < 4; j += 1) {
        const bone = B[`${side}HandThumb${j}`], next = B[`${side}HandThumb${j + 1}`]; if (!bone || !next) break;
        bone.getWorldPosition(vS1); next.getWorldPosition(vS2); const L = vS1.distanceTo(vS2); far(vS1); hE.normalize(); const out = hE.clone();
        hT.crossVectors(hU, out).normalize(); if (hT.dot(hF) > 0) hT.negate(); const along = hT.clone().multiplyScalar(0.8).addScaledVector(hU, 0.6);
        let q = 0.7; const aim = () => hC.copy(along).addScaledVector(out, q).normalize(); while (q > -1.2 && far(hG.copy(vS1).addScaledVector(aim(), L)) > R + 0.002 * k) q -= 0.05;
        vS2.sub(vS1).normalize(); const angle = vS2.angleTo(aim()); turnBone(bone, hQ.setFromUnitVectors(vS2, aim()), does * (0.35 + 0.65 * shut) * Math.min(1, [0.45, 0.6, 0.7][j - 1] / Math.max(angle, 1e-3)));
      }
    }
    function driveActor(desc, stage, frame, dt = 0) {
      if (!actor) return;
      if (!desc) { actor.setVisible(false); actorState.visible = false; actorState.hip = null; return; }
      actor.setVisible(true); actorState.visible = true;
      if (desc.soles && !flatSole.set) {
        // How her boots sit on level ground (Ranger_Idle), in her own frame: used to keep planted boots flat (below).
        actor.pose([{ clip: 'Ranger_Idle', t: 1.2 }]);
        actor.root.quaternion.identity(); actor.root.updateMatrixWorld(true);
        actor.bones.LeftFoot.getWorldQuaternion(flatSole.left); actor.bones.RightFoot.getWorldQuaternion(flatSole.right); flatSole.set = true;
      }
      actor.pose(desc.layers);
      const tw = desc.tweaks || {}, fiveFingers = !!(actor.bones.LeftHandMiddle3 && actor.bones.RightHandMiddle3 && actor.bones.LeftHandPinky1 && actor.bones.RightHandPinky1);
      if (tw.legSwing !== undefined) {
        const s = tw.legSwing, fwd = Math.max(0, s), back = Math.max(0, -s);
        const hip = 0.18 + 0.62 * fwd - 0.28 * back, knee = 0.22 + 0.55 * back + 0.18 * fwd;
        actor.turn('LeftUpLeg', 'x', hip * 1.06); actor.turn('RightUpLeg', 'x', hip * 0.94);
        actor.turn('LeftLeg', 'x', -knee * 0.94); actor.turn('RightLeg', 'x', -knee * 1.08);
      }
      if (tw.sitLegs) {
        // Seated on the edge: knees a little closer together than the chair clip (relaxed, not pressed), lower legs
        // hanging a little forward.
        const a = tw.sitLegs;
        actor.turn('LeftUpLeg', 'z', -0.17 * a); actor.turn('RightUpLeg', 'z', 0.17 * a);
        actor.turn('LeftLeg', 'x', 0.1 * a); actor.turn('RightLeg', 'x', 0.1 * a);
        // Arms in a little so her hands rest on her thighs.
        actor.turn('LeftArm', 'z', -0.21 * a); actor.turn('RightArm', 'z', 0.21 * a);
        actor.turn('LeftArm', 'x', 0.08 * a); actor.turn('RightArm', 'x', 0.08 * a);
      }
      if (tw.tuck) {
        // In the air: knees drawn up.
        actor.turn('LeftUpLeg', 'x', 0.85 * tw.tuck); actor.turn('RightUpLeg', 'x', 0.75 * tw.tuck);
        actor.turn('LeftLeg', 'x', -1.25 * tw.tuck); actor.turn('RightLeg', 'x', -1.1 * tw.tuck);
      }
      if (tw.climbLegs) {
        // Climbing the root: knees up, boots brought in to clamp it (inverse kinematics then puts them on it).
        actor.turn('LeftUpLeg', 'x', 0.9 * tw.climbLegs); actor.turn('RightUpLeg', 'x', 0.8 * tw.climbLegs);
        actor.turn('LeftLeg', 'x', -1.3 * tw.climbLegs); actor.turn('RightLeg', 'x', -1.2 * tw.climbLegs);
      }
      if (tw.shrug) { actor.turn('LeftShoulder', 'z', -tw.shrug); actor.turn('RightShoulder', 'z', tw.shrug); }
      if (tw.shrugL) actor.turn('LeftShoulder', 'z', -tw.shrugL);
      if (tw.shrugR) actor.turn('RightShoulder', 'z', tw.shrugR);
      if (tw.foot) { actor.turn('LeftFoot', 'x', tw.foot); actor.turn('RightFoot', 'x', 0.85 * tw.foot); }
      if (actor.hasEyes) {
        // Phase 7: her eyes lead where she looks (the head follows); climbing, they look up the root at the next hold.
        const climbing = desc.phase === 'ClimbRoot' ? -0.22 : 0;
        actor.look(0.6 * (tw.eyeYaw || 0), 0.6 * (tw.eyePitch || 0) + climbing);
      } else if (tw.eyeYaw || tw.eyePitch) {
        ['LeftEye', 'RightEye'].forEach((n) => { actor.turn(n, 'z', -0.5 * (tw.eyeYaw || 0)); actor.turn(n, 'x', -0.6 * (tw.eyePitch || 0)); });
      }
      if (tw.legL) actor.turn('LeftLeg', 'x', tw.legL);
      if (tw.legR) actor.turn('RightLeg', 'x', tw.legR);
      if (tw.breathe) { actor.turn('Spine1', 'x', 0.012 * tw.breathe); actor.turn('Spine2', 'x', 0.008 * tw.breathe); }
      if (desc.seat && !still) {
        // Seated: small, natural head movements (a slight tilt and nod), on the intro's clock.
        const tt = intro?.time ?? 0;
        actor.turn('Head', 'z', 0.035 * Math.sin(tt * 0.75) + 0.015 * Math.sin(tt * 1.9 + 1));
        actor.turn('Head', 'x', 0.02 * Math.sin(tt * 1.3 + 0.5));
      }
      if (tw.sway) actor.turn('Spine', 'z', tw.sway);
      if (tw.headYaw || tw.headPitch) {
        actor.turn('Neck', 'y', 0.35 * (tw.headYaw || 0)); actor.turn('Head', 'y', 0.65 * (tw.headYaw || 0));
        actor.turn('Neck', 'x', 0.35 * (tw.headPitch || 0)); actor.turn('Head', 'x', 0.65 * (tw.headPitch || 0));
      }
      if (tw.hangLegs) {
        // Hanging: legs relaxed under her weight — knees a little bent (one more than the other), toes pointing down.
        const a = tw.hangLegs;
        actor.turn('LeftUpLeg', 'x', 0.1 * a); actor.turn('RightUpLeg', 'x', 0.22 * a);
        actor.turn('LeftLeg', 'x', -0.22 * a); actor.turn('RightLeg', 'x', -0.4 * a);
        actor.turn('LeftFoot', 'x', 0.45 * a); actor.turn('RightFoot', 'x', 0.38 * a);
      }
      if (tw.spine) { actor.turn('Spine', 'x', 0.4 * tw.spine); actor.turn('Spine1', 'x', 0.35 * tw.spine); actor.turn('Spine2', 'x', 0.25 * tw.spine); }
      if (tw.turns) for (const [n, ax, an] of tw.turns) actor.turn(n, ax, an);
      if (tw.gripL || tw.gripR) actor.grip?.(tw.gripL || 0, tw.gripR || 0);
      const k = (stage.S / world.ppu) / RANGER_HEIGHT;
      actorState.k = k;
      const a = desc.anchor, a2 = desc.anchor2;
      actor.place({
        yaw: desc.yaw || 0, roll: -(desc.roll || 0), k, z: 0,
        anchor: { joint: a.joint, at: vA.set(wx(a.x), wy(a.y), 0) },
        anchor2: a2 && a2.w > 0 ? { joint: a2.joint, at: vB.set(wx(a2.x), wy(a2.y), 0), w: a2.w } : null,
      });
      // Hanging (or reaching to hang): her shoulders go exactly one arm's length below the grip along her body, so both
      // hands can close on the root at full but natural stretch — the contact is then exact (no floating, no stretching).
      if (desc.hang && (desc.hang.w ?? 1) > 0 && actor.metrics) {
        const h = desc.hang, w = h.w ?? 1;
        actor.world('LeftArm', vS1); actor.world('RightArm', vS2);
        // With the hands spread in depth (see the IK below) part of the arm's reach goes into depth: reach on screen is less.
        const spread = desc.ik?.[0]?.spread || 0, dz = Math.abs(vS1.z - vS2.z) * 0.5 * spread, R = actor.metrics.armReach * k * 0.965;
        const reachW = Math.sqrt(Math.max(0, R * R - dz * dz));
        vS1.add(vS2).multiplyScalar(0.5);
        const tx = wx(h.wrist[0]) + Math.sin(h.phi) * reachW, ty = wy(h.wrist[1]) - Math.cos(h.phi) * reachW;
        actor.root.position.x += (tx - vS1.x) * w; actor.root.position.y += (ty - vS1.y) * w;
        actor.root.updateMatrixWorld(true);
      }
      // Climbing over the top edge: her boots never sink into the glass.
      if (desc.keepAbove) {
        actor.world('LeftFoot', vC); let lx = sx(vC.x), ly = sy(vC.y) + 0.048 * stage.S;
        actor.world('RightFoot', vC); let rx = sx(vC.x), ry = sy(vC.y) + 0.048 * stage.S;
        // A boot fully on inverse kinematics ends at its target: test that, not where the clip pose puts it.
        if (desc.ik) for (const c of desc.ik) {
          if ((c.w ?? 1) < 0.99) continue;
          if (c.limb === 'leftLeg') { lx = c.x; ly = c.y + 0.048 * stage.S; } else if (c.limb === 'rightLeg') { rx = c.x; ry = c.y + 0.048 * stage.S; }
        }
        let lift = 0;
        if (lx < desc.keepAbove.x) lift = Math.max(lift, ly - desc.keepAbove.y);
        if (rx < desc.keepAbove.x) lift = Math.max(lift, ry - desc.keepAbove.y);
        if (lift > 0) { actor.root.position.y += wr(lift); actor.root.updateMatrixWorld(true); }
      }
      // Contacts: hands on the root or the card's edge, boots on the root, hands on the edge beside her when seated.
      if (desc.ik) {
        for (const c of desc.ik) {
          if ((c.w ?? 1) <= 0) continue;
          vP.set(c.pole[0], c.pole[1], c.pole[2]);
          vT.set(wx(c.x), wy(c.y), 0);
          let keep = true;
          if (c.to) { actor.world(c.to, vC); vT.set(vC.x + wr(c.dx || 0), vC.y - wr(c.dy || 0), vC.z); keep = false; }
          if (c.next) {
            // On the way from this contact to the next one (the card's edge, level with her hips).
            actor.world('Hips', vC); const n = c.next; vT.lerp(vS1.set(wx(n.x), wy(n.y), vC.z), n.k); vT.y += wr(n.lift || 0); vP.lerp(vS1.set(n.pole[0], n.pole[1], n.pole[2]), n.k);
          }
          if (c.out) {
            // Sideways, away from her body: the hand travels round the outside of the leg.
            actor.world('RightArm', vS1); actor.world('LeftArm', vS2); vS1.sub(vS2).setY(0).normalize();
            vT.addScaledVector(vS1, (c.limb === 'rightArm' ? 1 : -1) * wr(c.out)); if (keep) { actor.world(LIMB_END[c.limb], vC); vT.z += vC.z; keep = false; }
          }
          if (c.depth === 'hips') { actor.world('Hips', vC); vT.z = vC.z + wr((c.dz || 0) * stage.S); keep = false; }
          if (c.z !== undefined) { vT.z = wr(c.z * stage.S); keep = false; }   // on the root itself, at its depth
          if (c.spread) {
            // Hand out beyond its shoulder in depth (a wider grip): target depth = shoulder + (shoulder - body centre) x spread.
            actor.world(c.limb === 'leftArm' ? 'LeftArm' : 'RightArm', vS1); actor.world(c.limb === 'leftArm' ? 'RightArm' : 'LeftArm', vS2);
            vT.z = vS1.z + (vS1.z - vS2.z) * 0.5 * c.spread; keep = false;
          }
          if (c.ease) {
            // Soft limit near full stretch: the elbow keeps a little bend and never snaps straight.
            const [U, M, E] = LIMB_JOINTS[c.limb]; actor.world(U, vS1); actor.world(M, vS2); actor.world(E, vC);
            const L = vS1.distanceTo(vS2) + vS2.distanceTo(vC), d = vT.distanceTo(vS1) / L;
            if (d > 0.92) vT.sub(vS1).multiplyScalar((0.92 + 0.07 * (1 - Math.exp((0.92 - d) / 0.07))) / d).add(vS1);
          }
          if (c.soft && (c.w ?? 1) < 1) {
            // Partly weighted contact: the knee / elbow keeps the bend of the pose as the contact lets go, so it never flips.
            const [U, M, E] = LIMB_JOINTS[c.limb];
            actor.world(U, vS1); actor.world(E, vS2); vS1.lerp(vS2, 0.5); actor.world(M, vC).sub(vS1);
            if (vC.lengthSq() > 1e-10) vP.normalize().multiplyScalar(c.w).addScaledVector(vC.normalize(), 1 - c.w);
          }
          if (c.round && fiveFingers) holdRoot(c, vT, vP, desc.yaw || 0, stage.S); else if (c.fist > 0 && !keep) grasp(c, vT, vP); else actor.reach(c.limb, vT, vP, c.w ?? 1, keep);
        }
        // Dev check: how far each fully weighted hand / boot ended up from its contact point (screen px).
        if (contactProbe) {
          contactProbe.length = 0;
          for (const c of desc.ik) {
            if ((c.w ?? 1) < 0.999) continue;
            if (c.fist < 0.999) continue;
            if (c.round && fiveFingers) { contactProbe.push([c.limb, Math.round(holdMiss[c.limb === 'leftArm' ? 'Left' : 'Right'] * 10) / 10]); continue; }
            if (c.fist) fistAt(c.limb === 'leftArm' ? 'Left' : 'Right', vC); else actor.world(LIMB_END[c.limb], vC);
            contactProbe.push([c.limb, Math.round(Math.hypot(sx(vC.x) - c.x, sy(vC.y) - c.y) * 10) / 10]);
          }
        }
      }
      if (desc.soles) { ['left', 'right'].forEach((side) => { const [w, heel, wall] = desc.soles[side]; plantSole(side, w, heel, desc.yaw || 0, wall); }); }
      if (desc.tweaks?.handDrop) dropHands(desc.tweaks.handDrop, desc.hi ? 1 - desc.hi.w : 1);
      if (desc.hi) showPalm(desc.hi.w, desc.hi.tilt);
      if (desc.tweaks?.tail) swingTail(desc.tweaks.tail);
      // Phase 7: the face, then the gear and hair swinging behind her movements (after every contact is placed).
      driveFace(desc, frame, dt);
      actor.secondary?.(dt);
      actor.bones.Hips.localToWorld(vC.copy(hipLocal));   // the ring on her belt, at her right hip
      actorState.hip = [sx(vC.x), sy(vC.y), vC.z];
    }
    // The pulling rope along its points, from its hook to the ring on her belt: its last part is laid exactly to her hip as it is drawn, at the
    // depth of her hip (on the side her right hip is on), and comes forward from there.
    const ropePts = Array.from({ length: 64 }, () => ({ x: 0, y: 0 })), ropePath = makePath(64);
    function drawRope(rope, stage) {
      const on = !!rope && !!actorState.hip;
      ropeMesh.visible = ropeShadow.visible = hook.visible = on && rope.shown && rope.len > 0.03 * stage.S; cardRing.visible = on && rope.ring.k > 0.01; beltRing.visible = on && rope.clip > 0.02;
      if (!on) return;
      const S = stage.S, h = actorState.hip, R = Math.max(2.4, 0.0168 * S), size = wr(Math.max(3, 0.0185 * S)), hz = h[2] + wr(0.012 * S), n = rope.n;
      steel.opacity = rope.fade; steelCard.opacity = rope.ring.k * rope.fade;
      beltRing.position.set(wx(h[0]), wy(h[1]), hz); beltRing.scale.setScalar(size * rope.clip);
      cardRing.position.set(wx(rope.ring.x), wy(rope.ring.y), 0.2); cardRing.scale.setScalar(size);
      if (!ropeMesh.visible) return;
      const ex = h[0] - rope.x[n - 1], ey = h[1] - rope.y[n - 1];
      for (let i = 0; i < n; i += 1) { const w = i / (n - 1); ropePts[i].x = rope.x[i] + ex * w; ropePts[i].y = rope.y[i] + ey * w; }
      const built = ropePath.build(ropePts, n), L = built.total, near = 0.5 * S, depth = (d) => mix(wr(0.1 * S), hz, 1 - smoothstep(0.1 * S, near, d));
      const tip = Math.min(0.036 * S, 0.5 * L);   // (the rope begins behind its hook)
      const lay = (dx, dy, back) => (t, o) => { const q = tip + t * (L - tip); built.at(q, tmpP); o.x = wx(tmpP.x + dx); o.y = wy(tmpP.y + dy); o.z = depth(L - q) - back; o.tx = tmpP.tx; o.ty = -tmpP.ty; o.q = (q - tip) / R; o.end = (L - q) / R; };
      [ropeMaterial, ropeShadowMaterial].forEach((m) => { m.uniforms.uFade.value = rope.fade; m.uniforms.uSoft.value = Math.max(1, (0.02 * L) / R); m.uniforms.uFront.value = 1e6; });
      writeRope(ropeMesh, wr(R), lay(0, 0, 0)); writeRope(ropeShadow, wr(1.25 * R), lay(0.4 * R, 1.1 * R, wr(0.6 * R)));
      // Its hook is on its end, in the ring on the card; then it comes back with the rope.
      built.at(0, tmpP); const hx = tmpP.x, hy = tmpP.y; built.at(tip, tmpP);
      hook.position.set(wx(hx), wy(hy), depth(L) + 0.02); hook.rotation.z = Math.atan2(-(tmpP.y - hy), tmpP.x - hx); hook.scale.setScalar(size * 0.8);
    }
    function drawShadows(desc, stage, cardOff, dt = 0) {
      limbShades.forEach((m) => { m.visible = false; });
      if (desc && actor && desc.treeFeet) {
        // Boots on the banyan root: a soft contact shadow on the bark under them.
        contactShadow.visible = true; legShadow.visible = false;
        contactShadow.position.set(wx(desc.treeFeet[0]), wy(desc.treeFeet[1] + 0.004 * stage.S), -0.6);
        contactShadow.scale.set(wr(0.26 * stage.S), wr(0.045 * stage.S), 1);
        shadowMaterial.opacity = 0.32;
        return;
      }
      if (desc && actor && desc.anchor?.joint === 'origin' && Math.abs(desc.anchor.y - stage.ground) < 2 && !(desc.anchor2?.w > 0.5)) {
        // Running on the forest floor.
        actor.world('Hips', vC);
        contactShadow.visible = true; legShadow.visible = false;
        contactShadow.position.set(vC.x, wy(stage.ground + 0.006 * stage.S), -0.6);
        contactShadow.scale.set(wr(0.42 * stage.S), wr(0.06 * stage.S), 1);
        shadowMaterial.opacity = 0.32;
        return;
      }
      const onCard = desc && actor && (desc.seat || (desc.anchor?.joint !== 'hands' && Math.abs((desc.anchor2?.w ? desc.anchor2.y : desc.anchor.y) - (stage.card.top + cardOff.dy)) < 2));
      if (!onCard) { contactShadow.visible = false; legShadow.visible = false; seatShade = 0; return; }
      const S = stage.S, top = stage.card.top + cardOff.dy;
      actor.world('Hips', vC);
      const hx = sx(vC.x);
      contactShadow.visible = true;
      contactShadow.position.set(wx(hx), wy(top + 0.004 * S), -0.6);
      contactShadow.scale.set(wr((desc.seat ? 0.5 : 0.36) * S), wr(0.05 * S), 1);
      seatShade = desc.seat ? (dt ? Math.min(1, seatShade + dt / 0.3) : 1) : 0;   // (they come softly as she sits down)
      shadowMaterial.opacity = 0.22 + 0.2 * seatShade;
      legShadow.visible = !!desc.seat;
      if (desc.seat) {
        legShadow.position.set(wx(hx + 0.03 * S), wy(top + 0.17 * S), -0.6);
        legShadow.scale.set(wr(0.42 * S), wr(0.34 * S), 1);
        legShadow.material.opacity = 0.11;
        limbShades.forEach((m) => {
          const { side, part } = m.userData; m.visible = true; m.rotation.z = 0;
          if (part === 'hand') {
            actor.world(`${side}HandMiddle1`, vS1); const near = clamp(1 - Math.abs(sy(vS1.y) - top) / (0.09 * S), 0, 1);   // (only while the hand is on the edge, not while she waves)
            m.position.set(vS1.x, wy(top + 0.006 * S), -0.6); m.scale.set(wr(0.17 * S), wr(0.036 * S), 1); m.material.opacity = 0.5 * seatShade * Math.min(1, near * 2);
          } else {
            actor.world(`${side}Leg`, vS1); actor.world(`${side}Foot`, vS2); const dx = vS2.x - vS1.x, dy = vS2.y - vS1.y;
            if (part === 'shin') { m.position.set((vS1.x + vS2.x) / 2 + wr(0.022 * S), (vS1.y + vS2.y) / 2 - wr(0.012 * S), -0.6); m.rotation.z = Math.atan2(dx, -dy); m.scale.set(wr(0.2 * S), Math.hypot(dx, dy) * 1.5, 1); m.material.opacity = 0.34 * seatShade; }
            else { m.position.set(vS2.x + wr(0.02 * S), vS2.y - wr(0.062 * S), -0.6); m.scale.set(wr(0.2 * S), wr(0.17 * S), 1); m.material.opacity = 0.42 * seatShade; }
          }
        });
      }
    }

    // ------------------------------------------------------------ dev-only clip check
    // /login?rangerClip=Ranger_Run[&clipAt=0.3][&clipYaw=0.6][&clipSpeed=1]: the intro is skipped and the named clip
    // plays (looped, or frozen at clipAt seconds) in the real page, on the forest floor beside the card (Sitting: on the
    // card's top edge). window.__zoviveIntro.qa(clip, at, yaw) switches it without reloading.
    const qaParams = import.meta.env.DEV ? new URLSearchParams(window.location.search) : null;
    const qa = qaParams?.has('rangerClip') ? {
      clip: qaParams.get('rangerClip'), at: qaParams.has('clipAt') ? Number(qaParams.get('clipAt')) : null,
      yaw: Number(qaParams.get('clipYaw') ?? 0.6), speed: Number(qaParams.get('clipSpeed') ?? 1), skipped: false,
    } : null;
    const camZoom = qaParams?.has('camZoom') ? Number(qaParams.get('camZoom')) : 0;
    const camFocus = qaParams?.get('camFocus') || 'Hips';
    const camLift = Number(qaParams?.get('camLift') ?? 0);
    function qaActor(time, stage) {
      const S = stage.S, c = stage.card;
      const d = Math.max(1e-3, actor?.duration(qa.clip) || 1);
      const t = qa.at !== null ? qa.at : ((time / 1000) * qa.speed) % d;
      if (/Sit/.test(qa.clip)) {
        const x = stage.seat?.x ?? (c.left + c.right) / 2, y = c.top - 0.057 * S;
        return { layers: [{ clip: qa.clip, t, loop: qa.at === null }], yaw: qa.yaw, anchor: { joint: 'Hips', x, y }, hips: [x, y], seat: true };
      }
      const x = Math.max(0.45 * S, c.left - 0.8 * S);
      return { layers: [{ clip: qa.clip, t, loop: qa.at === null }], yaw: qa.yaw, anchor: { joint: 'origin', x, y: stage.ground }, hips: [x, stage.ground - 0.5 * S] };
    }

    // ------------------------------------------------------------ frame
    function renderFrame(time) {
      if (!intro) return null;
      const frame = intro.frame();
      const stage = intro.stage;
      if (qa && stage.S) frame.actor = qaActor(time, stage);
      if (unready) frame.actor = null;
      // Dev-only review camera (?camZoom=4&camFocus=Head&camLift=0.05): zooms onto one of her joints for close-up
      // screenshots; the page itself (DOM card) is not zoomed.
      if (camZoom > 0 && actor) {
        if (actorState.visible) { actor.world(camFocus, vC); camera.position.set(vC.x, vC.y + camLift * actorState.k, 10); }
        camera.zoom = camZoom; camera.updateProjectionMatrix();
      }
      if (rootLoaded) rootMaterial.uniforms.uShow.value = still ? 1 : clamp((performance.now() - rootLoaded) / 450, 0, 1);
      const held = frame.actor?.hold; hanging.mesh.visible = hanging.shade.visible = hanging.strands.visible = !!frame.root;
      if (frame.root) drawRoot(hanging, frame.root, stage, held);
      placeCard(frame.card);
      // Time since the last drawn frame, for her secondary motion (0 on the first frame and in reduced motion).
      const fdt = actorState.lastT === null || !time ? 0 : (time - actorState.lastT) / 1000;
      actorState.lastT = time || null;
      driveActor(frame.actor, stage, frame, fdt);
      shadeHold(frame.actor, stage, fdt);
      drawHeldRoot(hanging, held, stage, frame.card);
      drawRope(frame.rope, stage);
      drawShadows(frame.actor, stage, frame.card, fdt);

      // Particles.
      const pList = frame.particles;
      const at = pGeometry.attributes;
      const pp = at.position.array, ps = at.aSize.array, pa = at.aAlpha.array, pk = at.aKind.array, pr = at.aRot.array, pt = at.aTone.array;
      const pn = Math.min(MAX_P, pList.length);
      for (let i = 0; i < pn; i += 1) {
        const p = pList[i], k = clamp(p.life / p.max, 0, 1);
        if (p.tone === undefined) p.tone = (Math.sin(i * 12.9898 + p.max * 78.233) * 43758.5453) % 1;
        pp[i * 3] = wx(p.x); pp[i * 3 + 1] = wy(p.y); pp[i * 3 + 2] = 1;
        const grow = p.kind === 'dust' ? 2.2 - 1.2 * k : 1;
        ps[i] = p.size * dpr * grow;
        pa[i] = p.kind === 'dust' ? k * 0.8 * Math.min(1, (1 - k) * 6) : p.kind === 'leaf' ? Math.min(1, k * 3) : p.kind === 'streak' ? k : Math.min(1, k * 2);
        pk[i] = KIND[p.kind] ?? 0;
        pr[i] = p.rot || 0;
        pt[i] = Math.abs(p.tone);
      }
      pGeometry.setDrawRange(0, pn);
      ['position', 'aSize', 'aAlpha', 'aKind', 'aRot', 'aTone'].forEach((n) => { at[n].needsUpdate = true; });

      const positions = moteGeometry.attributes.position;
      for (let i = 0; i < moteCount; i += 1) {
        positions.array[i * 3] = moteBase[i * 3] + Math.sin(time * 0.00021 + i) * 0.08;
        positions.array[i * 3 + 1] = moteBase[i * 3 + 1] + Math.sin(time * 0.0006 + i * 1.7) * 0.05;
      }
      positions.needsUpdate = true;
      renderer.render(scene, camera);
      if (frameWindow(frame, stage)) { frontRenderer.render(frontScene, frontCamera); if (softEdges && actorState.visible) smoothHer(); }
      else if (frontShown) frontRenderer.clear();
      castShadow(frame, stage);
      return frame;
    }

    /** The glass card takes her shadow from this picture (ForestGlass.jsx): only while something of the front layer is over the card, and once more to clear it. Where the processor draws, a soft
     *  shadow in every second picture is enough, and in every third while she sits. */
    let shaded = false, turn = 0;
    function castShadow(frame, stage) {
      const c = stage.card, dx = frame.card?.dx || 0, dy = frame.card?.dy || 0, [w, h, l, t] = frontWindow.at;
      const over = !!c && w > 0 && c.right + dx > 0 && c.left + dx < world.W && l / dpr < c.right + dx && (l + w) / dpr > c.left + dx && t / dpr < c.bottom + dy && (t + h) / dpr > c.top + dy - 8;
      turn += 1; if (over === shaded && (!over || (processor && turn % (intro?.done ? 3 : 2)))) return;
      shaded = over; front.dispatchEvent(new Event('ranger-drawn', { bubbles: true }));
    }
    /** Her window: round everything that the front layer shows in this picture. */
    const frontWindow = createDrawWindow(front, frontRenderer, { step: processor ? STEPS.few : STEPS.bold, whole: !!qaFlags?.has('introWhole') }), PAD = { Head: 0.2, HeadTop_End: 0.16, Spine: 0.27, Spine1: 0.27, Spine2: 0.27, Hips: 0.2 }, softEdges = byHand && qaFlags?.get('introEdges') !== 'none' ? createSoftEdges(frontRenderer) : null, her = [0, 0, 0, 0]; let frontShown = false;
    function frameWindow(frame, stage) {
      const S = stage.S || 0, W = frontWindow; W.clear();
      if (actor && actorState.visible) {
        for (const name in actor.bones) { const e = actor.bones[name].matrixWorld.elements; W.add(sx(e[12]), sy(e[13]), (PAD[name] ?? 0.11) * S); }
        W.box(her);
        if (contactShadow.visible) { W.add(sx(contactShadow.position.x), sy(contactShadow.position.y), 0.5 * contactShadow.scale.x * world.ppu); }
        limbShades.forEach((m) => { if (m.visible) W.add(sx(m.position.x), sy(m.position.y), 0.5 * Math.max(m.scale.x, m.scale.y) * world.ppu); });
        if (legShadow.visible) W.add(sx(legShadow.position.x), sy(legShadow.position.y), 0.5 * legShadow.scale.x * world.ppu);
        if (hanging.held.visible) for (const p of frame.root.pts) if (p.y > frame.actor.hold.y - 0.45 * S) W.add(p.x, p.y, 0.07 * S);
      }
      if (ropeMesh.visible) { const r = 0.05 * S + 4; for (let i = 0; i < frame.rope.n; i += 1) W.add(ropePts[i].x, ropePts[i].y, r); }
      if (cardRing.visible) W.add(frame.rope.ring.x, frame.rope.ring.y, 0.06 * S + 6);
      const count = Math.min(MAX_P, frame.particles.length); for (let i = 0; i < count; i += 1) { const p = frame.particles[i]; W.add(p.x, p.y, 1.2 * p.size + 2); }
      frontCamera.position.copy(camera.position); frontCamera.zoom = camera.zoom;
      const any = W.place(frontCamera, world.W, world.H, dpr, screenDpr()); frontShown ||= any; return any;
    }
    function smoothHer() {   // (her box in the drawing: its size in steps, so that the copy is not made anew in every picture)
      const [cw, ch, ox, oy] = frontWindow.at, x0 = Math.max(0, Math.floor(her[0] * dpr - ox)), x1 = Math.min(cw, Math.ceil(her[2] * dpr - ox)), y0 = Math.max(0, Math.floor(her[1] * dpr - oy)), y1 = Math.min(ch, Math.ceil(her[3] * dpr - oy));
      if (x1 <= x0 || y1 <= y0) return;
      const w = Math.min(cw, Math.ceil((x1 - x0) / 64) * 64), h = Math.min(ch, Math.ceil((y1 - y0) / 64) * 64), x = Math.min(x0, cw - w), y = Math.min(y0, ch - h);
      softEdges.smooth(x, ch - y - h, w, h);
    }

    /** Shade on the bark where she holds the root: under each hand, and softly along her body. */
    let holdShade = 0;
    function shadeHold(desc, stage, dt) {
      const hold = rootMaterial.uniforms.uHold.value, target = desc?.hang && actor && actorState.visible ? desc.hang.w ?? 1 : 0;
      holdShade += (target - holdShade) * Math.min(1, dt * 14);
      if (actor && actorState.visible) ['LeftHand', 'RightHand', 'Spine2'].forEach((name, i) => {
        actor.world(name, vC); const r = wr((i < 2 ? 0.075 : 0.26) * stage.S);
        hold[i].set(vC.x + 0.25 * r, vC.y - 0.3 * r, r, (i < 2 ? 0.62 : 0.3) * holdShade);   // away from the light: down and to the right
      });
      else hold.forEach((h) => { h.w = 0; });
    }

    let viewKey = '', stale = true, measured = 0;
    function relayout() {
      const card = measureCard();
      if (!card) return;
      const key2 = `${world.W}x${world.H}:${Math.round(card.left)}:${Math.round(card.top)}:${Math.round(card.right)}:${Math.round(card.bottom)}`;
      if (key2 === viewKey) return;
      viewKey = key2; cardRest.x = card.left + world.left; cardRest.y = card.top + world.top; appliedCard.dx = null;
      const field = cardRef.current?.querySelector('.auth-field');
      const inputTop = field ? field.getBoundingClientRect().top - world.top - card.shiftY : undefined;
      const box = { left: card.left, top: card.top, right: card.right, bottom: card.bottom };
      const stage = computeStage({ W: world.W, H: world.H, card: box, blocked: measureBlocked(card), inputTop, branch: onScreen(BRANCH_UNDERSIDE), rootLine: onScreen(ROOT_LINE), tree: onScreen(TREE_EDGE) });
      // The intro starts from wherever the page put the card; if it is already home (the scene arrived late or the form
      // was used first) there is no tow this time.
      if (!intro && stage.offset) stage.offset = Math.abs(card.shiftX) < 1 && Math.abs(card.shiftY) < 1 ? { dx: 0, dy: 0 } : { dx: card.shiftX, dy: card.shiftY };
      if (!intro) intro = createIntro(stage, { settled: still || callbacks.current.skipIntro || !(stage.offset.dx || stage.offset.dy) }), wentHome && intro.skip();
      else intro.setStage(stage);
    }

    /** The layer with the root: as large as the page, its pixels exactly on those of the screen. */
    let backDpr = 1;
    function sizeBack() {
      const w = Math.ceil(world.W * backDpr), h = Math.ceil(world.H * backDpr);
      renderer.setPixelRatio(backDpr); renderer.setSize((w + 0.01) / backDpr, (h + 0.01) / backDpr, false);
      canvas.style.width = `${w / backDpr}px`; canvas.style.height = `${h / backDpr}px`;
      camera.setViewOffset(world.W * backDpr, world.H * backDpr, 0, 0, w, h);
    }
    /** Her triangles as fine as the level asks for, and how fine each layer is drawn. */
    const lighter = new Map(); let light = false;
    function refine() {
      const q = quality.now;
      if (lighter.size && q.light !== light) { light = q.light; lighter.forEach((l, mesh) => mesh.geometry.setIndex(light ? l.less : l.full)); }
      const was = dpr; dpr = q.front(screenDpr()); const back = q.back(screenDpr());
      if (back !== backDpr) { backDpr = back; sizeBack(); }
      return was !== dpr;
    }

    const resize = () => {
      const rect = (canvas.parentElement || canvas).getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      world.left = rect.left; world.top = rect.top; world.W = rect.width; world.H = rect.height;
      world.ppu = rect.height / WORLD_HEIGHT;
      world.halfW = rect.width / world.ppu / 2;
      const width = world.halfW * 2;
      world.bgW = Math.max(width, WORLD_HEIGHT * BG_ASPECT);
      world.bgH = world.bgW / BG_ASPECT;
      world.bgX = -(world.bgW - width) * 0.34;
      { const w = (PLATE[2] / BG_SIZE[0]) * world.bgW, h = (PLATE[3] / BG_SIZE[1]) * world.bgH; rootMaterial.uniforms.uPlateAt.value.set(world.bgX - world.bgW / 2 + (PLATE[0] / BG_SIZE[0]) * world.bgW, world.bgH / 2 - (PLATE[1] / BG_SIZE[1]) * world.bgH - h, 1 / w, 1 / h); }
      camera.left = -world.halfW; camera.right = world.halfW; camera.top = world.halfH; camera.bottom = -world.halfH;
      frontCamera.left = camera.left; frontCamera.right = camera.right; frontCamera.top = camera.top; frontCamera.bottom = camera.bottom;
      dpr = quality.now.front(screenDpr()); backDpr = quality.now.back(screenDpr()); sizeBack();
      // The picture under the canvas is cropped to exactly the area this scene was laid out on.
      const overflow = world.bgW - width;
      if (plate) plate.style.objectPosition = overflow > 1e-3 ? `${((0.5 - world.bgX / overflow) * 100).toFixed(3)}% 50%` : '50% 50%';
      viewKey = '';
      relayout();
      if (still) renderFrame(0);
    };

    callbacks.current.onCardReveal?.();
    const observer = new ResizeObserver(resize); observer.observe(canvas.parentElement || canvas);
    const cardObserver = new ResizeObserver(() => { stale = true; }); if (cardEl) { cardObserver.observe(cardEl); if (cardEl.offsetParent) cardObserver.observe(cardEl.offsetParent); }
    if (cardRef.current) observer.observe(cardRef.current);
    resize();

    // Using the form ends the intro at once (no waiting for the animation); seated, she looks at the field in use and,
    // otherwise, follows the pointer a little.
    const card = cardRef.current;
    const finishNow = () => intro?.skip();
    const onFocus = (event) => {
      const el = event.target;
      intro?.setFocus(el?.type === 'password' || el?.autocomplete === 'current-password' ? 'password' : el?.tagName === 'INPUT' && el.type !== 'checkbox' ? 'identifier' : null);
      finishNow();
    };
    const onBlur = () => intro?.setFocus(null);
    const onPointer = (event) => intro?.setPointer({ x: event.clientX - world.left, y: event.clientY - world.top });
    const onLeave = () => intro?.setPointer(null);
    card?.addEventListener('pointerdown', finishNow);
    // A click anywhere skips the intro too (the card may still be off screen), and she reacts to the form.
    const screenEl = card?.closest('main');
    screenEl?.addEventListener('pointerdown', finishNow);
    const form = card?.querySelector('form');
    const onSubmit = () => { intro?.react('submit'); actorState.react = { kind: 'submit', t: performance.now() }; };
    form?.addEventListener('submit', onSubmit);
    const errorWatch = new MutationObserver(() => {
      if (card?.querySelector('.auth-error[role="alert"]:not(.auth-connection)')) { intro?.react('error'); actorState.react = { kind: 'error', t: performance.now() }; }
    });
    if (card) errorWatch.observe(card, { childList: true, subtree: true });
    card?.addEventListener('focusin', onFocus);
    card?.addEventListener('focusout', onBlur);
    window.addEventListener('pointermove', onPointer, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);

    const params = import.meta.env.DEV ? new URLSearchParams(window.location.search) : null;
    const debugJoints = () => {
      if (!actor || !actorState.visible) return null;
      const out = {};
      ['Head', 'HeadTop_End', 'Hips', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot', 'LeftLeg', 'RightLeg', 'LeftToe_End', 'RightToe_End', 'LeftForeArm', 'RightForeArm', 'Spine2'].forEach((n) => {
        actor.world(n, vC); out[n] = [Math.round(sx(vC.x)), Math.round(sy(vC.y))];
      });
      return out;
    };
    if (params?.has('introAt') || qa) {
      window.__zoviveIntro = {
        frame: () => intro?.frame(), stage: () => intro?.stage, time: () => intro?.time, world, ready, joints: debugJoints, hip: () => actorState.hip,
        info: () => ({ back: { ...renderer.info.memory, ...renderer.info.render, programs: renderer.info.programs?.length }, front: { ...frontRenderer.info.memory, ...frontRenderer.info.render, programs: frontRenderer.info.programs?.length } }),
        programs: () => [...(frontRenderer.info.programs || []).map((pr) => `front ${pr.name} ${pr.cacheKey.slice(0, 160)}`), ...(renderer.info.programs || []).map((pr) => `back ${pr.name} ${pr.cacheKey.slice(0, 160)}`)],
        ranger: () => actor && {
          legacy: actor.legacy, ankle: actor.ankle, clips: Object.fromEntries(Object.values(actor.clips).map((c) => [c.name, +c.duration.toFixed(3)])),
          morphs: actor.morphMeshes.map((m) => [m.material.name, Array.from(m.morphTargetInfluences, (v) => +v.toFixed(3))]),
          materials: actor.meshes.map((m) => ({ name: m.material.name, type: m.material.type, map: !!m.material.map?.image, size: m.material.map?.image ? [m.material.map.image.width, m.material.map.image.height] : null,
            mr: !!m.material.metalnessMap?.image, sheen: m.material.sheen ?? null, env: m.material.envMapIntensity, morphTargets: m.geometry.morphAttributes.position?.length || 0, vertices: m.geometry.attributes.position.count })),
        },
        qa: qa ? (clip, at = null, yaw = qa.yaw) => { qa.clip = clip; qa.at = at; qa.yaw = yaw; } : null,
        contacts: () => contactProbe && contactProbe.slice(),
        // Light tuning: { hemi, key, fill, rim, rim2, exposure, env, envSkin } (front scene: the ranger, the rope).
        tune: (o = {}) => {
          [['hemi', frontHemi], ['key', key], ['fill', fill], ['rim', rim], ['rim2', rim2]].forEach(([n, l]) => { if (o[n] !== undefined) l.intensity = o[n]; });
          if (o.exposure !== undefined) frontRenderer.toneMappingExposure = o.exposure;
          if (actor && (o.env !== undefined || o.envSkin !== undefined)) actor.meshes.forEach((m) => { m.material.envMapIntensity = /Skin/.test(m.material.name) ? (o.envSkin ?? m.material.envMapIntensity) : (o.env ?? m.material.envMapIntensity); });
          return { hemi: frontHemi.intensity, key: key.intensity, fill: fill.intensity, rim: rim.intensity, rim2: rim2.intensity, exposure: frontRenderer.toneMappingExposure };
        },
      };
    }

    let completed = false;
    const complete = () => { if (!completed) { completed = true; callbacks.current.onComplete?.(); } };
    const allReady = () => ready.bg && ready.actor !== null;
    // Compile the shaders and upload her textures before she first appears, so nothing stalls a frame.
    let warmed = false;
    const warmUp = () => {
      if (warmed) return;
      warmed = true;
      if (actor) {
        actor.setVisible(true);
        { const restore = showAll(frontScene); frontRenderer.compile(frontScene, camera); restore(); }
        actor.setVisible(true);
        // Upload her textures now, not on the frame she first appears.
        actor.meshes.forEach((mesh) => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((material) => {
          Object.values(material).forEach((value) => { if (value && value.isTexture) frontRenderer.initTexture(value); });
        }));
        actor.setVisible(false);
      }
      { const restore = showAll(scene); renderer.compile(scene, camera); restore(); }
      // Then draw everything once to the real canvases, clipped to a single pixel: that uploads her vertex buffers and
      // morph targets, and makes the browser's graphics layer (ANGLE on Windows) finish each shader for the screen.
      // Without it the first frames of the leap and the first dust each stalled 40–350 ms.
      const prime = (r, sc) => {
        const restore = showAll(sc), culled = [];
        sc.traverse((o) => { if (o.isMesh || o.isPoints) { culled.push([o, o.frustumCulled]); o.frustumCulled = false; } });
        r.setScissorTest(true); r.setScissor(0, 0, 1, 1); r.render(sc, camera); r.setScissorTest(false);
        culled.forEach(([o, c]) => { o.frustumCulled = c; }); restore();
      };
      if (actor) actor.setVisible(true);
      prime(frontRenderer, frontScene); prime(renderer, scene);
      if (actor) actor.setVisible(false);
    };
    // The same, without blocking the page: her shaders compile in parallel (KHR_parallel_shader_compile) while the card
    // still waits off-screen; the intro starts once they are ready. (Synchronous compiling stalled the main thread for
    // up to 0.8 s when the login page mounted again after signing out.)
    let warmState = 'idle';
    // three.js compiles only visible objects: show everything (rope, rings, shadows, particles, roots) for the compile,
    // then restore, so no shader is compiled mid-animation (those were 50–270 ms stalls).
    const showAll = (sc) => { const hidden = []; sc.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } }); return () => hidden.forEach((o) => { o.visible = false; }); };
    const warmUpAsync = () => {
      if (warmState !== 'idle' || !actor) return;
      warmState = 'compiling';
      actor.setVisible(true);
      const restoreFront = showAll(frontScene), restoreBack = showAll(scene);
      const pending = Promise.all([frontRenderer.compileAsync(frontScene, camera), renderer.compileAsync(scene, camera)]);
      restoreFront(); restoreBack();
      actor.setVisible(false);
      // Drawing something for the first time can take a tenth of a second (the graphics layer finishes its shader), and she is
      // made of forty parts: each is drawn once by itself, clipped to a single pixel, a few in every frame.
      const done = async () => {
        const items = []; frontScene.traverse((o) => { if (o.isMesh || o.isPoints) items.push(o); });
        while (items.length && !disposed) {
          await new Promise((k) => { requestAnimationFrame(k); });
          if (disposed) return;
          actor.setVisible(true);
          const restore = showAll(frontScene), all = []; frontScene.traverse((o) => { if (o.isMesh || o.isPoints) all.push(o); });
          all.forEach((o) => o.layers.disable(0));
          frontRenderer.setScissorTest(true); frontRenderer.setScissor(0, 0, 1, 1);
          for (const t0 = performance.now(); items.length && performance.now() - t0 < 8;) {
            const one = items.shift(), culled = one.frustumCulled;
            one.layers.enable(0); one.frustumCulled = false; frontRenderer.render(frontScene, camera); one.frustumCulled = culled; one.layers.disable(0);
          }
          frontRenderer.setScissorTest(false);
          all.forEach((o) => o.layers.enable(0)); restore(); actor.setVisible(false);
        }
        // The lighter lists: needed at once where the processor draws; elsewhere they are fetched meanwhile, in case they are needed.
        const lists = loadLighter(LIGHT_URL, THREE).then((lessOf) => { if (!disposed && actor) { actor.meshes.forEach((mesh) => { const less = lessOf(mesh); if (less) lighter.set(mesh, { full: mesh.geometry.index, less }); }); refine(); } });
        if (processor) await Promise.race([lists, new Promise((k) => { setTimeout(k, 1500); })]);
        if (!disposed) { warmUp(); warmState = 'done'; }
      };
      pending.then(done, done);
    };
    if (still) {
      complete();
      const settle = () => { if (disposed) return; if (allReady()) warmUpAsync(); unready = !(allReady() && (!actor || warmState === 'done')); renderFrame(0); if (unready) raf = requestAnimationFrame(settle); };
      raf = requestAnimationFrame(settle);
    } else {
      const debugAt = params?.has('introAt') ? Number(params.get('introAt')) : null;
      const debugFreeze = params?.get('introFreeze') === '1';
      let started = false, debugApplied = false, last = performance.now(), lastDraw = 0, came = 0, joins = false, slowFor = 0;
      const waitStart = performance.now();
      const loop = (now) => {
        if (disposed) return;
        // Signed in and faded out: the last picture stays and the computer's time goes to the dashboard.
        if (callbacks.current.resting) return;
        const raw = (now - last) / 1000;
        // Real time, also where pictures take long: a slow computer shows fewer of them, never a slower movement. (After a longer pause, as in a hidden tab, it goes on from where it was.)
        const dt = raw > 0.6 ? 0.05 : clamp(raw, 0, 0.3); last = now;
        if (started && quality.watch(raw)) refine();
        // Where the card stands is read again only when the page has changed (and now and then, to be safe): reading it in every picture made the browser lay out the whole page each time.
        if (stale || now - measured > 700) { stale = false; measured = now; relayout(); }
        if (actor && !came) came = now;
        // The form never waits for her: if she takes too long to arrive, or somebody already uses the page, the card goes home now and she is seated on it when she is ready.
        // (Too slow for half a second of running pictures: a computer that was busy for a moment has only not looked at the download yet.)
        slowFor = !actor && rangerArrival(now) > waitStart + 4600 ? slowFor + clamp(raw, 0, 0.1) : 0;
        if (!started && !actor && !intro?.done && (now - waitStart > 5000 || slowFor > 0.5)) intro?.skip();
        if (!started && intro?.done) { joins = true; intro.update(clamp(raw, 0, 0.1)); complete(); }
        if (!started && (allReady() || now - waitStart > 5000)) warmUpAsync();
        if (!started && (allReady() || now - waitStart > 5000) && ready.actor !== null && (!actor || warmState === 'done' || now > Math.max(waitStart + 9000, came + 6000)) && (!actor || !intro || intro.inTime(clamp(raw, 0, 0.3), debugAt !== null))) {
          started = true; unready = false; warmUp();
          if (joins && actor) front.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: 'ease' });
          // Her model did not arrive: no intro; the card goes home and the page carries on.
          if (!actor) intro?.skip();
        }
        if (!started) intro?.wait(clamp(raw, 0, 0.3));   // (the root sways at its real speed, also while loading makes a picture late)
        if (started && intro) {
          if (qa && !qa.skipped) { qa.skipped = true; intro.skip(); }
          if (debugAt !== null && !debugApplied) { debugApplied = true; intro.seek(debugAt); }
          if (!(debugFreeze && debugApplied)) intro.update(dt);
          if (intro.done) { complete(); if (quality.settle()) refine(); }
        }
        // Once she is seated (and the card is home) the scene idles at ~30 fps.
        if (!intro?.done || appliedCard.dx || appliedCard.dy || now - lastDraw > 32) { renderFrame(now); lastDraw = now; }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    }

    return () => {
      disposed = true; cancelAnimationFrame(raf); observer.disconnect(); cardObserver.disconnect();
      card?.removeEventListener('pointerdown', finishNow);
      screenEl?.removeEventListener('pointerdown', finishNow);
      form?.removeEventListener('submit', onSubmit);
      errorWatch.disconnect();
      card?.removeEventListener('focusin', onFocus);
      card?.removeEventListener('focusout', onBlur);
      window.removeEventListener('pointermove', onPointer);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      if (cardEl) { cardEl.style.transform = ''; cardEl.classList.remove('auth-card-towed'); delete cardEl.dataset.introCard; }
      lighter.forEach((l, mesh) => mesh.geometry.setIndex(l.full)); actor?.release();   // detached, GPU resources freed; the instance itself is kept for the next visit
      const release = (object) => { object.geometry?.dispose?.(); if (Array.isArray(object.material)) object.material.forEach((item) => item.dispose()); else object.material?.dispose?.(); };
      scene.traverse(release); frontScene.traverse(release);
      disposables.forEach((texture) => texture.dispose());
      softEdges?.dispose(); renderer.dispose(); frontRenderer.dispose();
      if (window.__zoviveIntro) delete window.__zoviveIntro;
    };
  }, [cardRef]);

  return <>
    <canvas ref={canvasRef} className="auth-canopy-canvas" aria-hidden="true" />
    <canvas ref={frontRef} className="auth-canopy-front" aria-hidden="true" />
  </>;
}
