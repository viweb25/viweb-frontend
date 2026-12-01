import { useCallback, useRef, useState } from 'react';

/** Undo/redo for a value. Live edits (a drag) change the value without an undo step;
 * `begin()` remembers the value before the edit and `commit()` records one step. */
export function useHistory<T>(initial: T) {
  const [present, setPresent] = useState(initial);
  const past = useRef<T[]>([]);
  const future = useRef<T[]>([]);
  const before = useRef<T | null>(null);
  const [, bump] = useState(0);

  const set = useCallback((next: T | ((value: T) => T), record = true) => {
    setPresent(value => {
      const resolved = typeof next === 'function' ? (next as (value: T) => T)(value) : next;
      if (record && resolved !== value) {
        past.current = [...past.current.slice(-99), value];
        future.current = [];
      }
      return resolved;
    });
    bump(n => n + 1);
  }, []);

  const begin = useCallback(() => { setPresent(value => { before.current = value; return value; }); }, []);
  const commit = useCallback((clean?: (value: T) => T) => {
    setPresent(value => {
      const result = clean ? clean(value) : value;
      if (before.current !== null && before.current !== result) {
        past.current = [...past.current.slice(-99), before.current];
        future.current = [];
      }
      before.current = null;
      return result;
    });
    bump(n => n + 1);
  }, []);

  const undo = useCallback(() => {
    setPresent(value => {
      const previous = past.current.at(-1);
      if (previous === undefined) return value;
      past.current = past.current.slice(0, -1);
      future.current = [value, ...future.current];
      return previous;
    });
    bump(n => n + 1);
  }, []);

  const redo = useCallback(() => {
    setPresent(value => {
      const [next, ...rest] = future.current;
      if (next === undefined) return value;
      future.current = rest;
      past.current = [...past.current, value];
      return next;
    });
    bump(n => n + 1);
  }, []);

  const reset = useCallback((value: T) => {
    past.current = [];
    future.current = [];
    before.current = null;
    setPresent(value);
  }, []);

  return { value: present, set, begin, commit, undo, redo, reset, canUndo: past.current.length > 0, canRedo: future.current.length > 0 };
}
