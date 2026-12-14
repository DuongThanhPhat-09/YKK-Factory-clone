import { useEffect } from 'react';

const inUse = new Set<object>();

/**
 * Frees the graphics buffers of `owner` once it is replaced or no longer shown.
 *
 * React's strict mode runs every cleanup once and then carries on with the same object. Freeing the buffers
 * there leaves the graphics card drawing from deleted ones, so it waits to see whether the object is kept.
 */
export function useRelease<T extends object>(owner: T, free: (owner: T) => void): void {
  useEffect(() => {
    inUse.add(owner);
    return () => {
      inUse.delete(owner);
      queueMicrotask(() => {
        if (!inUse.has(owner)) free(owner);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `free` only touches its argument
  }, [owner]);
}
