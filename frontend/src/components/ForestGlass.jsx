import { useEffect, useRef } from 'react';

/* The glass of the sign-in card, in layers (forestGlass.css). Decorative only: it holds no text and takes no clicks.
   1. readForest: the glass is tinted by the forest that is really behind it. It gets denser over bright leaves (so the text
      stays readable) and clearer over shade, and its edge picks up the light and colour of what is next to it.
   2. The shadow: the ranger's own outline, copied from the ranger's canvas each time it is drawn, falls on the glass. */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const COLS = 168, ROWS = 94;

/** The forest picture in 168 × 94 dots, with a lookup in screen pixels. */
function readForest(plate) {
  const box = plate.getBoundingClientRect(), nw = plate.naturalWidth, nh = plate.naturalHeight;
  if (!nw || !box.width) return null;
  const canvas = document.createElement('canvas');
  canvas.width = COLS; canvas.height = ROWS;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(plate, 0, 0, COLS, ROWS);
  const data = ctx.getImageData(0, 0, COLS, ROWS).data;
  // The same crop as object-fit: cover with the picture's object-position.
  const scale = Math.max(box.width / nw, box.height / nh);
  const [px, py] = getComputedStyle(plate).objectPosition.split(' ').map((v) => parseFloat(v) / 100);
  const w = nw * scale, h = nh * scale, x0 = box.left + (box.width - w) * px, y0 = box.top + (box.height - h) * py;
  /** Mean colour (0–1) and the brightness that 9 in 10 dots stay under, in a screen rectangle. */
  return (l, t, r, b) => {
    const cx = (v) => clamp(Math.round(((v - x0) / w) * COLS), 0, COLS - 1), cy = (v) => clamp(Math.round(((v - y0) / h) * ROWS), 0, ROWS - 1);
    const sum = [0, 0, 0], light = [];
    for (let y = cy(t); y <= cy(b); y += 1) for (let x = cx(l); x <= cx(r); x += 1) {
      const i = (y * COLS + x) * 4, c = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
      c.forEach((v, k) => { sum[k] += v; });
      light.push(0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]));
    }
    light.sort((a, b2) => a - b2);
    return { rgb: sum.map((v) => v / light.length), high: light[Math.floor(light.length * 0.9)] };
  };
}

/** A forest colour as light: its hue kept, its brightness raised, softened towards pale mint. */
const asLight = (rgb, pale) => {
  const top = Math.max(...rgb, 0.08), mint = [0.84, 0.97, 0.87];
  return rgb.map((v, k) => Math.round(255 * ((v / top) * 0.86 * (1 - pale) + mint[k] * pale))).join(',');
};

function tint(card, plate, layers) {
  const parent = card.offsetParent?.getBoundingClientRect(), forest = readForest(plate);
  if (!parent || !forest) return;
  const w = card.offsetWidth, h = card.offsetHeight, l = parent.left + card.offsetLeft, t = parent.top + card.offsetTop;
  // Four bands from top to bottom: the brighter the forest behind one, the denser the glass there.
  [0, 0.25, 0.5, 0.75].forEach((from, i) => {
    const { high } = forest(l, t + from * h, l + w, t + (from + 0.25) * h);
    layers.style.setProperty(`--g${i}`, clamp([0.34, 0.5, 0.58, 0.46][i] + high * 1.15, 0.36, 0.82).toFixed(3));
  });
  // The edge: 24 points round the card, each lit by the forest beside it and by the sun (upper right in the picture).
  const stops = Array.from({ length: 25 }, (_, i) => {
    const a = (i / 24) * 2 * Math.PI, dx = Math.sin(a), dy = -Math.cos(a);
    const reach = Math.min(w / 2 / Math.max(Math.abs(dx), 1e-6), h / 2 / Math.max(Math.abs(dy), 1e-6));
    const x = l + w / 2 + dx * reach, y = t + h / 2 + dy * reach;
    const { rgb, high } = forest(x - 26 + dx * 18, y - 26 + dy * 18, x + 26 + dx * 18, y + 26 + dy * 18);
    const sun = Math.max(0, dx * 0.5 - dy * 0.87) ** 1.6;
    return `rgba(${asLight(rgb.map((v, k) => v * 0.6 + [0.2, 0.42, 0.27][k] * 0.4), 0.12 + 0.6 * sun)},${clamp(0.1 + Math.sqrt(high) * 0.42 + sun * 0.58, 0.18, 0.92).toFixed(2)}) ${(i / 24 * 360).toFixed(0)}deg`;
  });
  layers.style.setProperty('--rim', `conic-gradient(from 0deg,${stops.join(',')})`);
  layers.style.setProperty('--sun', asLight(forest(l + 0.35 * w, t - 90, l + w + 60, t).rgb, 0.12));
  layers.style.setProperty('--moss', asLight(forest(l - 60, t + 0.6 * h, l + w + 60, t + h + 60).rgb.map((v, k) => v * 0.5 + [0.14, 0.34, 0.21][k] * 0.5), 0));
}

export default function ForestGlass({ cardRef, forestRef, ready }) {
  const layersRef = useRef(null), shadowRef = useRef(null);

  useEffect(() => {
    const card = cardRef.current, plate = forestRef.current, layers = layersRef.current;
    if (!ready || !card || !plate) return undefined;
    let frame = 0;
    const update = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { try { tint(card, plate, layers); } catch { /* the colours set in the CSS stay */ } }); };
    const sizes = new ResizeObserver(update);
    sizes.observe(card); sizes.observe(plate);
    return () => { cancelAnimationFrame(frame); sizes.disconnect(); };
  }, [cardRef, forestRef, ready]);

  useEffect(() => {
    const card = cardRef.current, shadow = shadowRef.current, screen = card?.closest('main');
    if (!screen) return undefined;
    const ctx = shadow.getContext('2d');
    const draw = (event) => {
      const front = event.target, from = front.getBoundingClientRect(), to = card.getBoundingClientRect();
      const w = card.offsetWidth, h = Math.round(card.offsetHeight * 0.55), scale = front.width / from.width;
      if (!w || !from.width) return;
      const cw = Math.round(w / 2), ch = Math.round(h / 2);
      if (shadow.width !== cw || shadow.height !== ch) { shadow.width = cw; shadow.height = ch; }
      // Down and to the left, away from the sun.
      const x = (to.left - from.left + 0.02 * w) * scale, y = (to.top - from.top - 0.026 * w) * scale;
      ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(front, x, y, w * scale, h * scale, 0, 0, cw, ch);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#01100b'; ctx.fillRect(0, 0, cw, ch);
    };
    screen.addEventListener('ranger-drawn', draw);
    return () => screen.removeEventListener('ranger-drawn', draw);
  }, [cardRef]);

  return <div ref={layersRef} className="fg" aria-hidden="true">
    <i className="fg-blur"/><i className="fg-solid"/><i className="fg-tint"/><i className="fg-glow"/><i className="fg-rim"/><canvas ref={shadowRef} className="fg-shadow" width="2" height="2"/>
  </div>;
}
