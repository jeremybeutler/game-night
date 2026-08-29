import { useEffect, useState, type ReactNode } from 'react';

export const STAGE_WIDTH = 1920;
export const STAGE_HEIGHT = 1080;

interface HostStageProps {
  children: ReactNode;
}

/**
 * The host screen is designed at exactly 1920 × 1080, so that is what we
 * render — then scale the whole thing to fit whatever it is plugged into.
 *
 * This is the single most useful decision for a TV app. Every host screen can
 * use the design's absolute pixel values verbatim (a 150px room code is
 * literally `fontSize: 150`), with no responsive guesswork and no chance of a
 * layout reflowing differently on someone's 4K TV than it did in the mock.
 * Scaling is uniform, so proportions are exact at any size; letterboxing
 * happens in page black, which is what surrounds the stage in the design
 * anyway.
 *
 * Phones do NOT do this — their layout is genuinely fluid, and scaling a phone
 * screen would produce unreadable or comically large text depending on device.
 */
export function HostStage({ children }: HostStageProps) {
  const [scale, setScale] = useState(() => fitScale());

  useEffect(() => {
    const fit = (): void => setScale(fitScale());
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', fit);
    return () => {
      window.removeEventListener('resize', fit);
      window.removeEventListener('orientationchange', fit);
    };
  }, []);

  return (
    <div className="fixed inset-0 overflow-hidden bg-page">
      {/*
        Absolute centre + translate, NOT flex/grid centring: an item larger
        than its container overflows asymmetrically under `place-items-center`
        (the box is clamped at the start edge), which pushed the stage off the
        right of the screen. Translating from a 50%/50% anchor is exact at any
        scale.
      */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: STAGE_WIDTH,
          height: STAGE_HEIGHT,
          transform: `translate(-50%, -50%) scale(${scale})`,
          transformOrigin: 'center center',
        }}
      >
        {children}
      </div>
    </div>
  );
}

function fitScale(): number {
  if (typeof window === 'undefined') return 1;
  return Math.min(window.innerWidth / STAGE_WIDTH, window.innerHeight / STAGE_HEIGHT);
}
