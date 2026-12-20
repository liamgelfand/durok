import { useCallback, useEffect, useRef, useState } from 'react';
import { SnapshotQueue, type SequenceOptions } from './queue.js';

/**
 * The value as it should be shown: updates are paced through a `SnapshotQueue`; `null` and `undefined` pass straight
 * through. `catchUp` jumps to the newest value, so input is never handled against a stale snapshot.
 */
export function useSequenced<T>(value: T, options: SequenceOptions): { shown: T; catchUp: () => void } {
  const [shown, setShown] = useState(value);
  const queue = useRef<SnapshotQueue<T> | null>(null);
  if (!queue.current) queue.current = new SnapshotQueue<T>(setShown, options);

  useEffect(() => queue.current?.setOptions(options), [options.stepMs, options.maxBacklog]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (value === null || value === undefined) queue.current?.flush();
    queue.current?.push(value);
  }, [value]);
  useEffect(() => () => queue.current?.dispose(), []);
  const catchUp = useCallback(() => queue.current?.flush(), []);
  return { shown, catchUp };
}
