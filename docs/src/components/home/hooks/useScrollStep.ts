import { type RefObject, useEffect, useState } from 'react';

// Follows the scroll through a tall element: `progress` runs from 0 to 1, and
// `step` is which of `steps` equal parts the viewport is in. Both start at 0,
// also without JavaScript.
export function useScrollStep(
  ref: RefObject<HTMLElement | null>,
  steps: number,
) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;
      const element = ref.current;
      if (!element) return;

      const rect = element.getBoundingClientRect();
      const distance = rect.height - window.innerHeight;
      const raw = distance > 0 ? -rect.top / distance : 0;

      setProgress(Math.min(Math.max(raw, 0), 1));
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [ref]);

  const step = Math.min(Math.floor(progress * steps), steps - 1);

  // Scrolls to the middle of a step. One before the first or after the last
  // leaves the element in that direction.
  const scrollToStep = (target: number) => {
    const element = ref.current;
    if (!element) return;

    const rect = element.getBoundingClientRect();
    const top = rect.top + window.scrollY;
    const distance = rect.height - window.innerHeight;
    let to = top + ((target + 0.5) / steps) * distance;

    if (target < 0) to = top - window.innerHeight * 0.6;
    if (target >= steps) to = top + rect.height;

    window.scrollTo({ top: to, behavior: 'smooth' });
  };

  return { progress, step, scrollToStep };
}
