// Layout shared by the login page and the intro scene. The page uses it to place the card where the intro begins —
// completely outside the screen, beyond the left edge — before the scene has loaded; the intro (forestIntro.js) uses the
// same numbers, so the card never jumps when the scene takes over. Plain arithmetic, no dependencies.


/** Gravity in units of her height per second² (9.81 m/s² for a 1.76 m tall ranger). */
export const G_S = 9.81 / 1.76;

/**
 * view: { W, H, card: { left, top, right, bottom } (the card's resting, centred box), inputTop } in CSS px.
 * Returns her height S (px), the mode ('side': she jumps and swings beside and in front of the card's place while the card
 * is still far off to the left; 'none': no room for her), the forest floor, and where the card starts (an offset from its
 * resting place that puts it entirely outside the screen).
 */
export function introLayout(view) {
  const { W, H } = view;
  const card = view.card;
  const L = card.left, T = card.top, R = card.right, B = card.bottom;
  const cw = R - L, ch = B - T;
  // Her height: as large as the space above the card allows — seated on the top edge (head about 0.45 S above it) and
  // landing on it (about 0.6 S), she stays in view; up to 340 px (she reads clearly against the forest); on narrow screens
  // as large as leaves her room to swing out to the right of her seat (at most a little past the card's middle).
  let S = Math.min(0.35 * H, (T - 8) / 0.6, 340, (W - (L + R) / 2 - 0.05 * cw) / 1.25);
  // Where a wide card leaves less room beside the tree, she is a little smaller (never more than a fifth), so that her flip fits between the two. room: from the card to the tree's edge in the forest picture.
  const pic = Math.max(W, (H * 1672) / 941), room = W / 2 - (pic - W) * 0.34 + 0.3236 * pic - R;
  if (room > 0.5 * S) S = Math.min(S, Math.max(room / 0.7, 0.8 * S));
  let mode = 'side';
  if (S < 70 || W < 300) mode = 'none';
  const out = { W, H, mode, S, T, L, R, B, cw, ch, offset: { dx: 0, dy: 0 } };
  if (mode === 'none') return out;

  // The card waits just beyond the left edge of the screen (its ring for the rope is there almost at once); it is pulled
  // straight to its place, at its final height.
  const dx = Math.round(-(R + 0.05 * S + 1));
  const dy = 0;
  out.offset = { dx, dy };
  // The forest floor her approach and jump start from.
  out.ground = H - Math.max(0.025 * H, 10);
  return out;
}

/** The offset the login page applies before the scene loads (0 when the intro will not run). */
export function introCardOffset(view) {
  const layout = introLayout(view);
  return layout.mode === 'none' ? { dx: 0, dy: 0 } : layout.offset;
}
