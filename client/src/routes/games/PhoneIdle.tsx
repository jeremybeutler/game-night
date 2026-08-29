import type { PhoneView } from '@gn/shared';

/**
 * The "nothing to do" phone screen, shared by every game. Deliberately dull:
 * its whole job is to get the player to look up at the TV.
 */
export function PhoneIdle({
  view,
}: {
  view: Extract<PhoneView, { kind: 'idle' }>;
}) {
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center text-center"
      style={{ padding: '24px 32px', gap: 20 }}
    >
      <div
        style={{
          fontSize: 34,
          fontWeight: 800,
          letterSpacing: '-0.02em',
          lineHeight: 1.15,
        }}
      >
        {view.headline}
      </div>
      <div
        style={{ fontSize: 17, lineHeight: 1.5, color: '#8A97AB', maxWidth: 280 }}
      >
        {view.sub}
      </div>
    </div>
  );
}
