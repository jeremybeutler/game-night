import type { CSSProperties, ReactNode } from 'react';

interface MonoProps {
  size: number;
  children: ReactNode;
  color?: string;
  /** Letter-spacing in em. The design uses .05–.06em for chrome. */
  tracking?: number;
  caps?: boolean;
  weight?: number;
  style?: CSSProperties;
  className?: string;
}

/**
 * Space Mono, all caps: the machine chrome voice. Codes, timers, counts,
 * labels — anything the room reads as system output rather than as something
 * a person said.
 */
export function Mono({
  size,
  children,
  color,
  tracking = 0.05,
  caps = true,
  weight = 400,
  style,
  className,
}: MonoProps) {
  return (
    <div
      className={className}
      style={{
        fontFamily: "'Space Mono', ui-monospace, monospace",
        fontSize: size,
        fontWeight: weight,
        letterSpacing: `${tracking}em`,
        textTransform: caps ? 'uppercase' : 'none',
        ...(color ? { color } : {}),
        ...style,
      }}
    >
      {children}
    </div>
  );
}
