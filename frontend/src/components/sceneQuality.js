// How finely the login scene is drawn, so that it runs smoothly on every computer with the same look.
// Nothing here changes the animation: that always runs on real time.

/** True where there is no graphics card at work (or no driver for it) and the processor draws everything itself. */
export function drawnByProcessor() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|basic render|llvmpipe|softpipe|software|warp/i.test(name);
  } catch { return false; }
}

/**
 * The lighter lists of triangles for her model (made once for this model, with the scripts kept with the Blender work). Her model has 526,000 triangles, far more than she has pixels on the screen; these lists
 * draw the same points with 149,000 of them: nowhere more than 1.6 mm (a third of a pixel) from the full shape, and without those under her hat and hair that cannot be seen from any side. Her face is
 * left as it is. Gives back: for a mesh its lighter list, or null.
 */
export async function loadLighter(url, THREE) {
  try {
    const answer = await fetch(url); if (!answer.ok) return () => null;
    const data = await answer.arrayBuffer(), size = new DataView(data).getUint32(0, true); if (size > 20000) return () => null;
    const lists = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size))), byKey = new Map(lists.map((l) => [l.key, l]));
    return (mesh) => {   // (known by its material and its number of triangles: with another model nothing fits, and it is drawn as it is)
      const l = byKey.get(`${mesh.material?.name}:${mesh.geometry.index?.count}`); if (!l) return null;
      return new THREE.BufferAttribute(new (l.wide ? Uint32Array : Uint16Array)(data, 4 + size + l.at, l.count), 1);
    };
  } catch { return () => null; }
}

/**
 * Watches how long the pictures take and chooses the level: 0 is the finest (she sits, drawn at twice the screen's resolution: her eyes and lips at their clearest), 1 the usual one. She is always drawn at the screen's own resolution, only where nothing else helps a little below it, and never below one
 * pixel to a CSS px: her face stays clear. What gets simpler first is what nobody sees: her triangles, far smaller than a pixel; then the layer with the root in front of the blurred forest.
 * It never touches the animation.
 * start: the level to begin with; finest: the one she sits in; lighter: where the processor draws she sits at twice the screen's resolution, too, but from her lighter triangles (if that is too slow there, at one and a half times, then at the screen's own); fixed: one level all the time (for tests).
 */
export function createQuality({ start = 1, finest = 0, lighter = false, fixed = null }) {
  const same = (d) => d, twice = (d) => (d < 1.75 ? 2 * d : d), less = (d) => Math.max(1, 0.8 * d), levels = [...(lighter ? [{ front: twice, back: less, light: true }, { front: (d) => Math.min(2, 1.5 * d), back: less, light: true }] : [{ front: twice, back: same, light: false }, { front: same, back: same, light: false }]), { front: same, back: same, light: true }, { front: same, back: (d) => Math.max(1, 0.8 * d), light: true },
    { front: same, back: (d) => Math.max(0.8, 0.6 * d), light: true }, { front: (d) => Math.max(1, 0.85 * d), back: (d) => Math.max(0.7, 0.5 * d), light: true }];
  let level = fixed !== null ? Number(fixed) : start, sum = 0, n = 0, worst = 0, calm = 0, rest = 0, seated = false; const last = levels.length - 1;
  const again = () => { sum = 0; n = 0; worst = 0; };
  return {
    get now() { return levels[level]; }, get level() { return level; },
    /** She sits: hardly anything moves any more, so every picture may take longer, and all is drawn at its finest again. True if the level has changed. */
    settle() {
      if (seated || fixed !== null) return false; seated = true; again(); calm = 0;
      if (level <= finest) return false;
      level = finest; rest = 2; return true;
    },
    /** raw: how long the last picture took (s). True if the level has changed. */
    watch(raw) {
      if (fixed !== null) return false;
      if (raw > 0.7) { again(); return false; }   // a hidden tab pauses the pictures: that is not slowness
      if (rest > 0) { rest -= 1; return false; }        // (the pictures right after a change are not typical)
      sum += raw; n += 1; worst = Math.max(worst, raw); if (n < 10 || (sum < 0.35 && n < 30)) return false;
      const mean = (sum - worst) / (n - 1); again();   // (one single late picture does not count)
      // She herself gets a little coarser only where it is really slow.
      if (mean > (seated ? 0.036 : level === last - 1 ? 0.036 : 0.0195) && level < last) { level = Math.min(Math.max(level + 1, last - 1), level + (mean > 0.03 ? 2 : 1)); calm = 0; rest = 2; return true; }
      if (mean < 0.0125 && level > (seated ? finest : start)) { calm += 1; if (calm >= 6) { calm = 0; level -= 1; rest = 2; return true; } } else calm = 0;
      return false;
    },
  };
}
