// Smooth edges for the ranger where the processor draws the page. The usual way (four samples in every pixel) more than doubles the time her picture takes there; this does nearly the same afterwards, in one
// small step: it looks for the steps along her outline and lays each edge pixel over its neighbour by as much as the true edge would cover (after T. Lottes' FXAA). Only edges are touched: inside plain areas
// and in fine patterns every pixel stays as it was drawn, so her face keeps all of its detail.
import * as THREE from 'three';

const fragment = /* glsl */`
  uniform sampler2D map; uniform vec2 one;   // one pixel
  varying vec2 at;
  float light(vec4 c) { return dot(c.rgb, vec3(0.299, 0.587, 0.114)) * 0.7 + c.a * 0.6; }   // (her outline against the empty page counts as well)
  float L(vec2 p) { return light(texture2D(map, p)); }
  void main() {
    vec4 mid = texture2D(map, at); float m = light(mid), n = L(at + vec2(0.0, one.y)), s = L(at - vec2(0.0, one.y)), e = L(at + vec2(one.x, 0.0)), w = L(at - vec2(one.x, 0.0));
    float hi = max(m, max(max(n, s), max(e, w))), lo = min(m, min(min(n, s), min(e, w))), range = hi - lo;
    if (range < max(0.09, 0.2 * hi)) { gl_FragColor = mid; return; }
    float ne = L(at + one), sw = L(at - one), nw = L(at + vec2(-one.x, one.y)), se = L(at + vec2(one.x, -one.y));
    float flatH = abs(nw + sw - 2.0 * w) + 2.0 * abs(n + s - 2.0 * m) + abs(ne + se - 2.0 * e), flatV = abs(nw + ne - 2.0 * n) + 2.0 * abs(w + e - 2.0 * m) + abs(sw + se - 2.0 * s);
    bool level = flatH >= flatV; float a = level ? s : w, b = level ? n : e, ga = abs(a - m), gb = abs(b - m), side = ga >= gb ? -1.0 : 1.0, edge = 0.5 * (m + (ga >= gb ? a : b)), slope = 0.25 * max(ga, gb);
    vec2 across = level ? vec2(0.0, one.y) : vec2(one.x, 0.0), along = level ? vec2(one.x, 0.0) : vec2(0.0, one.y), p = at + 0.5 * side * across;
    float d1 = 0.0, d2 = 0.0, v1 = 0.0, v2 = 0.0; bool end1 = false, end2 = false;
    for (int i = 0; i < 7; i++) {
      float go = i < 4 ? 1.0 : i < 6 ? 2.0 : 4.0;
      if (!end1) { d1 += go; v1 = L(p - along * d1) - edge; end1 = abs(v1) >= slope; }
      if (!end2) { d2 += go; v2 = L(p + along * d2) - edge; end2 = abs(v2) >= slope; }
      if (end1 && end2) break;
    }
    bool nearer = d1 < d2; float over = 0.5 - min(d1, d2) / (d1 + d2); bool right = ((nearer ? v1 : v2) < 0.0) != (m - edge < 0.0);
    gl_FragColor = texture2D(map, at + side * across * (right ? over : 0.0));
  }
`;

/** Smooths what 'renderer' has just drawn. Call the result with her box in the drawing (pixels, from its lower left corner) right after drawing. */
export function createSoftEdges(renderer) {
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), from = new THREE.Vector2(); let copy = null;
  const material = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: fragment, uniforms: { map: { value: null }, one: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  material.toneMapped = false; const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material); quad.frustumCulled = false; scene.add(quad);
  return {
    smooth(x, y, w, h) {
      if (w < 8 || h < 8) return;
      if (!copy || copy.image.width !== w || copy.image.height !== h) { copy?.dispose(); copy = new THREE.FramebufferTexture(w, h); copy.minFilter = copy.magFilter = THREE.LinearFilter; copy.generateMipmaps = false; material.uniforms.map.value = copy; material.uniforms.one.value.set(1 / w, 1 / h); }
      renderer.copyFramebufferToTexture(copy, from.set(x, y));
      const clear = renderer.autoClear; renderer.autoClear = false; renderer.setViewport(x, y, w, h); renderer.render(scene, camera); renderer.autoClear = clear; const s = renderer.domElement; renderer.setViewport(0, 0, s.width, s.height);
    },
    dispose() { copy?.dispose(); material.dispose(); quad.geometry.dispose(); },
  };
}
