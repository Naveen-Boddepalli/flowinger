import { useEffect } from 'react';
import { needsTracking, trackKeys } from './keys.ts';
import type { KeyCode } from './types.ts';

/**
 * Keeps track of which keys are down, while a canvas has a key code that needs it. One set of listeners on
 * the window for every canvas; none at all when the codes are only modifiers.
 */
export function useKeyTracking(...codes: (KeyCode | null | undefined)[]): void {
  const needed = codes.some(needsTracking);
  useEffect(() => (needed ? trackKeys() : undefined), [needed]);
}
