"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * JSON state persisted in localStorage under a namespaced key.
 *
 * Reads are defensive: unreadable or tampered values are ignored and replaced
 * by the initial value. Writes that fail (for example private browsing quota
 * errors) are swallowed so the tool keeps working in memory.
 */
export function useLocalStorageState<T>(
  storageKey: string,
  initial: T,
  validate: (value: unknown) => value is T,
): [T, (value: T | ((current: T) => T)) => void, () => void] {
  const [value, setValue] = useState<T>(initial);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (loaded) return;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (validate(parsed)) setValue(parsed);
      }
    } catch {
      /* ignore unreadable storage */
    }
    setLoaded(true);
  }, [loaded, storageKey, validate]);

  const update = useCallback(
    (next: T | ((current: T) => T)) => {
      setValue((current) => {
        const resolved = typeof next === "function" ? (next as (current: T) => T)(current) : next;
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(resolved));
        } catch {
          /* storage may be unavailable; keep the value in memory */
        }
        return resolved;
      });
    },
    [storageKey],
  );

  const clear = useCallback(() => {
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      /* ignore */
    }
    setValue(initial);
  }, [initial, storageKey]);

  return [value, update, clear];
}

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

export function isRecordArray<T>(validateItem: (item: unknown) => item is T) {
  return (value: unknown): value is T[] => Array.isArray(value) && value.length <= 500 && value.every(validateItem);
}
