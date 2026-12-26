// The front layer (the ranger, the root in her hands, the rope) is drawn in a small window that moves with her over the page, not on a canvas as large as the whole screen. So there
// are ten times fewer pixels to draw, and every one of them can be as fine as the screen itself: sharp and with smooth edges on every computer. What is seen is exactly the same.
// All of it in device pixels, always whole ones: nothing is ever stretched or shifted by a part of a pixel.

/** The window grows and shrinks in steps of so many pixels: making a canvas anew costs time, and so do pixels. few: where the processor draws every pixel; bold: on a graphics card, where only making it anew counts. */
export const STEPS = { few: 64, bold: 512 };

/** canvas: the element, lying over the whole page; renderer: its WebGLRenderer (at pixel ratio 1); step: see STEPS; whole: true for a canvas as large as the page (for tests). */
export function createDrawWindow(canvas, renderer, { step = STEPS.few, whole = false } = {}) {
  let w = 0, h = 0, spare = 0, placed = '', x0 = 0, y0 = 0, x1 = 0, y1 = 0;
  const steps = (v, most) => Math.min(most, Math.ceil(v / step) * step);
  const at = [0, 0, 0, 0];
  return {
    /** Its size and place in the page (px): width, height, left, top. */
    at,
    /** What has been added so far (CSS px): left, top, right, bottom. */
    box(o) { o[0] = x0; o[1] = y0; o[2] = x1; o[3] = y1; },
    /** A new picture: nothing in it yet. */
    clear() { x0 = y0 = Infinity; x1 = y1 = -Infinity; },
    /** Something is drawn at x, y (CSS px), and up to r round it. */
    add(x, y, r) { if (!(r >= 0) || !Number.isFinite(x + y)) return; if (x - r < x0) x0 = x - r; if (x + r > x1) x1 = x + r; if (y - r < y0) y0 = y - r; if (y + r > y1) y1 = y + r; },
    /** Puts the window where it is needed. W, H: the page (CSS px); dpr: pixels to a CSS px, screen: the screen's own; camera: sees the whole page, and only this part of it afterwards. False: there is nothing to draw. */
    place(camera, W, H, dpr, screen = dpr) {
      const q = dpr > screen && Math.abs(dpr / screen - Math.round(dpr / screen)) < 1e-6 ? Math.round(dpr / screen) : 1;   // so many of its pixels to one of the screen: it begins and ends with a whole one of those
      const fw = Math.ceil((W * dpr) / q) * q, fh = Math.ceil((H * dpr) / q) * q;
      let left = Math.max(0, Math.floor(x0 * dpr) - 2), top = Math.max(0, Math.floor(y0 * dpr) - 2), right = Math.min(fw, Math.ceil(x1 * dpr) + 2), bottom = Math.min(fh, Math.ceil(y1 * dpr) + 2);
      if (whole) { left = top = 0; right = fw; bottom = fh; }
      const any = right > left && bottom > top; if (!any) { left = top = 0; right = Math.min(fw, w || step); bottom = Math.min(fh, h || step); }
      const nw = steps(right - left, fw), nh = steps(bottom - top, fh);
      spare = nw * nh < 0.6 * w * h ? spare + 1 : 0;   // (smaller only when it has been far too large for a while)
      if (nw > w || nh > h || w > fw || h > fh || spare > 12) {
        if (spare > 12 || w > fw || h > fh) { w = nw; h = nh; } else { w = Math.max(w, nw); h = Math.max(h, nh); }
        spare = 0; renderer.setSize(w, h, false);
      }
      left = Math.max(0, Math.min(left, fw - w)); top = Math.max(0, Math.min(top, fh - h)); left -= left % q; top -= top % q;
      const key = `${left} ${top} ${w} ${h} ${dpr}`;
      if (key !== placed) { placed = key; const s = canvas.style; s.width = `${w / dpr}px`; s.height = `${h / dpr}px`; s.transform = `translate(${left / dpr}px, ${top / dpr}px)`; }
      at[0] = w; at[1] = h; at[2] = left; at[3] = top;
      camera.setViewOffset(W * dpr, H * dpr, left, top, w, h);
      return any;
    },
  };
}
