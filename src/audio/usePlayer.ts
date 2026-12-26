// Sounding one signal at a time from a component, and stopping it when the
// component goes.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SignalPattern } from './signalPattern';
import { playPattern, type Playing } from './synth';

export function usePlayer(lengthM: number) {
  const playing = useRef<Playing | null>(null);
  const [nowPlaying, setNowPlaying] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = useCallback(() => {
    playing.current?.stop();
    playing.current = null;
    if (timer.current) clearTimeout(timer.current);
    setNowPlaying(null);
  }, []);

  useEffect(() => stop, [stop]);

  const play = useCallback(
    (id: string, pattern: SignalPattern, hullM?: number) => {
      stop();
      const handle = playPattern(pattern, { lengthM: hullM ?? lengthM });
      if (!handle) return;
      playing.current = handle;
      setNowPlaying(id);
      timer.current = setTimeout(
        () => setNowPlaying(null),
        (handle.durationS + 0.2) * 1000,
      );
    },
    [lengthM, stop],
  );

  return { play, stop, nowPlaying };
}
