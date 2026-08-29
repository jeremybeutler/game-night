import { useEffect, useRef } from 'react';

const COLORS = ['#FC835E', '#256CFA', '#A8F39B', '#BADBFF', '#FBFBFB'];

/**
 * A one-shot confetti burst, fired when the scoreboard mounts.
 *
 * Uses the Web Animations API rather than CSS keyframes because each piece
 * needs its own trajectory, and animating 44 elements through the compositor
 * is cheaper than 44 stylesheet rules. Skipped entirely under
 * `prefers-reduced-motion`.
 */
export function Confetti({ pieces = 44 }: { pieces?: number }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = host.current;
    if (!root) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    for (let i = 0; i < pieces; i += 1) {
      const p = document.createElement('i');
      p.style.cssText = `position:absolute;width:12px;height:18px;border-radius:3px;top:46%;left:${
        10 + Math.random() * 80
      }%;background:${COLORS[i % COLORS.length]}`;
      root.appendChild(p);

      const dx = (Math.random() - 0.5) * 900;
      const dy = -(220 + Math.random() * 420);
      p.animate(
        [
          { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
          {
            transform: `translate(${dx}px, ${dy}px) rotate(${Math.random() * 720 - 360}deg)`,
            opacity: 1,
            offset: 0.55,
          },
          {
            transform: `translate(${dx * 1.3}px, ${dy + 900}px) rotate(${
              Math.random() * 900 - 450
            }deg)`,
            opacity: 0,
          },
        ],
        { duration: 2200 + Math.random() * 900, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' },
      );
    }
    return () => {
      root.innerHTML = '';
    };
  }, [pieces]);

  return (
    <div
      ref={host}
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{ zIndex: 3 }}
    />
  );
}
