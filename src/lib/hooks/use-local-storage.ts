"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * JSON state persisted in localStorage under a namespaced key.
 *
 * Reads are defensive: unreadable or tampered values are ignored and replaced
 * by the initial value. Writes happen in an effect on committed state (never
 * inside a state updater, which React may run twice or during render), and a
 * stored value that fails validation is left untouched until the user actually
 * changes something, so a temporary validation problem never wipes data on load.
 * The fourth return value is true when the last write failed (private mode or
 * a full disk) so the tool can tell the user instead of losing data silently.
 */
export function useLocalStorageState<T>(
  storageKey: string,
  initial: T,
  validate: (value: unknown) => value is T,
): [T, (value: T | ((current: T) => T)) => void, () => void, boolean] {
  const [value, setValue] = useState<T>(initial);
  const [loaded, setLoaded] = useState(false);
  /** True when the last write failed (private mode, quota) so the UI can say so. */
  const [writeFailed, setWriteFailed] = useState(false);
  /** What is currently in storage (or an equivalent of it), so we only write real changes. */
  const persistedRef = useRef<string | null>(null);

  useEffect(() => {
    if (loaded) return;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (validate(parsed)) {
          setValue(parsed);
          persistedRef.current = raw;
        } else {
          // Leave the stored bytes alone until the user changes something.
          persistedRef.current = JSON.stringify(initial);
        }
      } else {
        persistedRef.current = JSON.stringify(initial);
      }
    } catch {
      /* ignore unreadable storage */
    }
    setLoaded(true);
  }, [loaded, storageKey, validate, initial]);

  useEffect(() => {
    if (!loaded) return;
    const serialized = JSON.stringify(value);
    if (serialized === persistedRef.current) return;
    try {
      window.localStorage.setItem(storageKey, serialized);
      persistedRef.current = serialized;
      setWriteFailed(false);
    } catch {
      /* storage may be unavailable (private mode, quota); keep the value in memory */
      setWriteFailed(true);
    }
  }, [value, storageKey, loaded]);

  const update = useCallback((next: T | ((current: T) => T)) => {
    setValue((current) => (typeof next === "function" ? (next as (current: T) => T)(current) : next));
  }, []);

  const clear = useCallback(() => {
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      /* ignore */
    }
    // Remember that storage is empty so the effect does not immediately re-write it.
    persistedRef.current = JSON.stringify(initial);
    setValue(initial);
  }, [initial, storageKey]);

  return [value, update, clear, writeFailed];
}

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

export function isRecordArray<T>(validateItem: (item: unknown) => item is T) {
  return (value: unknown): value is T[] => Array.isArray(value) && value.length <= 500 && value.every(validateItem);
}
