/**
 * Hand-drawn marks.
 *
 * These are drawn *on* the layout rather than laid out with it — an underline
 * that overshoots the text, a burst that sits behind the "vs". They fade out
 * entirely at the clean level via `--scrawl`, so they are part of the dial
 * rather than a permanent commitment.
 */

/** A wobbly underline that overshoots both ends of whatever it sits under. */
export function Underline({ color = '#FC835E' }: { color?: string }) {
  return (
    <svg
      className="gn-scrawl"
      viewBox="0 0 300 16"
      preserveAspectRatio="none"
      fill="none"
      stroke={color}
      strokeWidth={4}
      strokeLinecap="round"
      style={{ position: 'absolute', left: -8, right: -14, bottom: -14, height: 18, width: 'auto' }}
      aria-hidden
    >
      <path d="M4 10 C 60 3, 120 14, 178 7 S 262 4, 296 9" />
    </svg>
  );
}

/** A cartoon impact burst, for sitting behind a clash. */
export function Burst({ color = '#FC835E', size = 150 }: { color?: string; size?: number }) {
  return (
    <svg
      className="gn-scrawl"
      viewBox="0 0 100 100"
      fill="none"
      stroke={color}
      strokeWidth={3}
      strokeLinecap="round"
      style={{ position: 'absolute', width: size, height: size, zIndex: 1 }}
      aria-hidden
    >
      <path d="M50 8 L54 34 M50 92 L46 66 M8 50 L34 46 M92 50 L66 54 M20 20 L38 38 M80 80 L62 62 M80 20 L62 38 M20 80 L38 62" />
    </svg>
  );
}
