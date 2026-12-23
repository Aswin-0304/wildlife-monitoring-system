import { useEffect } from 'react';

/* Part of the background, not of the card: a small copy of the original forest, shown only in the area behind the glass
   card. The card is see-through, so without it a brighter forest would change the card's colours. It follows the card's
   box and the big picture's position, is out of sight while the card travels, and leaves with it after signing in. */
export default function ForestBehindCard({ cardRef, forestRef, behindRef, onReady }) {
  useEffect(() => {
    const card = cardRef.current, plate = forestRef.current, behind = behindRef.current;
    if (!card || !plate || !behind) return undefined;
    const place = () => {
      const parent = card.offsetParent?.getBoundingClientRect(), box = behind.getBoundingClientRect();
      if (!parent || !box.width) return;
      const l = parent.left + card.offsetLeft - box.left, t = parent.top + card.offsetTop - box.top;
      const position = getComputedStyle(plate).objectPosition;
      if (behind.style.objectPosition !== position) behind.style.objectPosition = position;
      behind.style.clipPath = `inset(${t + 1}px ${box.width - l - card.offsetWidth + 1}px ${box.height - t - card.offsetHeight + 1}px ${l + 1}px round ${getComputedStyle(card).borderTopLeftRadius})`;
    };
    const sizes = new ResizeObserver(place), moves = new MutationObserver(place);
    sizes.observe(card); sizes.observe(plate); moves.observe(plate, { attributes: true, attributeFilter: ['style'] });
    window.addEventListener('resize', place);
    return () => { sizes.disconnect(); moves.disconnect(); window.removeEventListener('resize', place); };
  }, [cardRef, forestRef, behindRef]);
  return <img ref={behindRef} className="auth-forest-plate auth-forest-behind" src="/images/login-forest-behind-card.webp" onLoad={onReady} alt="" aria-hidden="true"/>;
}
