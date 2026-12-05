import { useEffect, useRef } from 'react';
import { playSfx, type SfxName } from './sfx.ts';

// Plays the sounds that a change from one value to the next calls for. Runs after render, so it never
// plays from inside a state updater. A new key (new game or match) resets silently, so the first
// board of a game is quiet.
export function useSfxOnChange<T>(value: T, key: string, rules: (prev: T, next: T) => SfxName[]): void {
  const rulesRef = useRef(rules);
  rulesRef.current = rules;
  const last = useRef<{ key: string; value: T } | null>(null);
  useEffect(() => {
    const prev = last.current;
    last.current = { key, value };
    if (!prev || prev.key !== key || prev.value === value) return;
    for (const name of rulesRef.current(prev.value, value)) playSfx(name);
  }, [value, key]);
}
