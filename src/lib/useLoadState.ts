"use client";

import { useCallback, useRef, useState } from "react";
import { useApp } from "@/components/AppProvider";

/**
 * Keeps "nothing here" and "couldn't load" apart. A loader hands its error (or nothing) to `settle`
 * and only shows what it got if that returns true. If there is nothing on screen yet, `failed` turns
 * on and the page shows a LoadError; if a later refresh fails, what is on screen stays, with a message.
 *
 * `key` is what the list depends on (a week, a day): what loaded for one says nothing about another.
 */
export function useLoadState(key = "") {
  const { fail } = useApp();
  const have = useRef<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);

  const settle = useCallback(
    (error?: { message: string } | null) => {
      if (error) {
        if (have.current === key) fail(error.message);
        else setFailedKey(key);
        return false;
      }
      have.current = key;
      setLoadedKey(key);
      setFailedKey((k) => (k === key ? null : k));
      return true;
    },
    [key, fail],
  );

  return { loaded: loadedKey === key, failed: failedKey === key, settle };
}
