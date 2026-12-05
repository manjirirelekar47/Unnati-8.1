import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};
const getClientHydrated = () => true;
const getServerHydrated = () => false;

/**
 * Returns false during SSR and that exact Suspense boundary's hydration pass,
 * then true immediately once hydrated on the client.
 */
export function useIsClientHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    getClientHydrated,
    getServerHydrated
  );
}

export function usePersistedSetting<T extends string>(
  storageKey: string,
  defaultValue: T,
  isValid: (value: string) => value is T
): [T, (next: T) => void] {
  const customEventName = `unnati-storage:${storageKey}`;
  const [value, setValueState] = useState<T>(defaultValue);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const syncFromStorage = () => {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw && isValid(raw)) {
          setValueState(raw);
        } else {
          setValueState(defaultValue);
        }
      } catch {
        setValueState(defaultValue);
      }
    };

    // Defer initial storage sync until after all Suspense boundaries finish hydrating
    let rafId: number | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    if (typeof window.requestAnimationFrame === "function") {
      rafId = window.requestAnimationFrame(() => {
        timeoutId = setTimeout(syncFromStorage, 0);
      });
    } else {
      timeoutId = setTimeout(syncFromStorage, 0);
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === storageKey) {
        syncFromStorage();
      }
    };
    const handleCustom = () => syncFromStorage();

    window.addEventListener("storage", handleStorage);
    window.addEventListener(customEventName, handleCustom);
    return () => {
      if (rafId !== null && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(rafId);
      }
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(customEventName, handleCustom);
    };
  }, [storageKey, defaultValue, isValid, customEventName]);

  const setValue = useCallback(
    (next: T) => {
      setValueState(next);
      if (typeof window === "undefined") return;
      try {
        window.localStorage.setItem(storageKey, next);
        window.dispatchEvent(new Event(customEventName));
      } catch {
        // Ignore storage access errors in restricted browsers
      }
    },
    [storageKey, customEventName]
  );

  return [value, setValue];
}
