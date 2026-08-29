interface BrandProps {
  /** Diameter of each dot in px; overlap scales with it, as in the design. */
  dot: number;
  /** Wordmark size in px. Omit for the dots alone. */
  word?: number;
}

/**
 * The three overlapping dots — one per game, in game order. This is the only
 * place all three accents appear together; everywhere else it is one accent
 * per screen.
 */
export function Brand({ dot, word }: BrandProps) {
  const overlap = Math.round(dot * 0.35);
  const circle = (background: string, first: boolean) => (
    <div
      key={background}
      style={{
        width: dot,
        height: dot,
        borderRadius: '50%',
        background,
        marginLeft: first ? 0 : -overlap,
      }}
    />
  );

  return (
    <div className="flex items-center" style={{ gap: word ? dot * 0.5 : 0 }}>
      <div className="flex items-center">
        {circle('#FC835E', true)}
        {circle('#256CFA', false)}
        {circle('#A8F39B', false)}
      </div>
      {word !== undefined && (
        <div
          style={{ fontSize: word, fontWeight: 800, letterSpacing: '-0.02em' }}
        >
          Game night
        </div>
      )}
    </div>
  );
}
