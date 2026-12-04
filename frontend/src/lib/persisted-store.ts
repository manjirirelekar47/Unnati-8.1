import { useCallback, useSyncExternalStore } from "react";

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

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (typeof window === "undefined") {
        return () => {};
      }
      const handleStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === storageKey) {
          onStoreChange();
        }
      };
      const handleCustom = () => onStoreChange();

      window.addEventListener("storage", handleStorage);
      window.addEventListener(customEventName, handleCustom);
      return () => {
        window.removeEventListener("storage", handleStorage);
        window.removeEventListener(customEventName, handleCustom);
      };
    },
    [storageKey, customEventName]
  );

  const getSnapshot = useCallback((): T => {
    if (typeof window === "undefined") return defaultValue;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw && isValid(raw)) {
        return raw;
      }
    } catch {
      // Ignore storage access errors in restricted browsers
    }
    return defaultValue;
  }, [storageKey, defaultValue, isValid]);

  const getServerSnapshot = useCallback((): T => defaultValue, [defaultValue]);

  const value = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setValue = useCallback(
    (next: T) => {
      if (typeof window === "undefined") return;
      try {
        window.localStorage.setItem(storageKey, next);
        window.dispatchEvent(new Event(customEventName));
      } catch {
        // Ignore storage access errors
      }
    },
    [storageKey, customEventName]
  );

  return [value, setValue];
}
