"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearServiceDraft,
  readServiceDraft,
  writeServiceDraft,
} from "@/modules/service/service-draft";

interface UseServiceStepDraftOptions<T extends object> {
  storageKey: string;
  value: T;
  parser: (raw: Record<string, unknown>) => T;
  onHydrate: (draft: T) => void;
  disabled?: boolean;
}

/** Auto-saves a Service Prepare step form to localStorage and clears on submit. */
export function useServiceStepDraft<T extends object>({
  storageKey,
  value,
  parser,
  onHydrate,
  disabled = false,
}: UseServiceStepDraftOptions<T>) {
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const hydratedRef = useRef(false);
  const baselineHashRef = useRef<string | null>(null);
  const lastSavedHashRef = useRef<string | null>(null);
  const skipNextSaveRef = useRef(false);
  const onHydrateRef = useRef(onHydrate);
  const parserRef = useRef(parser);
  const valueRef = useRef(value);

  useEffect(() => {
    onHydrateRef.current = onHydrate;
    parserRef.current = parser;
    valueRef.current = value;
  });

  // Hydrate once per storageKey
  useEffect(() => {
    hydratedRef.current = false;
    baselineHashRef.current = null;
    lastSavedHashRef.current = null;
    skipNextSaveRef.current = false;
    let active = true;

    queueMicrotask(() => {
      if (!active) return;
      const initialHash = JSON.stringify(valueRef.current);
      baselineHashRef.current = initialHash;
      const restored = readServiceDraft(storageKey, parserRef.current);
      if (restored) {
        const { updatedAt, ...draftFields } = restored;
        onHydrateRef.current(draftFields as unknown as T);
        lastSavedHashRef.current = JSON.stringify(draftFields);
        setDraftSavedAt(updatedAt);
      } else {
        lastSavedHashRef.current = initialHash;
        setDraftSavedAt(null);
      }
      hydratedRef.current = true;
    });

    return () => {
      active = false;
    };
  }, [storageKey]);

  // Persist changes when different from baseline / last saved snapshot
  const serialized = JSON.stringify(value);
  useEffect(() => {
    if (disabled || !hydratedRef.current) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      lastSavedHashRef.current = serialized;
      return;
    }
    if (serialized === lastSavedHashRef.current) return;
    if (serialized === baselineHashRef.current) {
      clearServiceDraft(storageKey);
      lastSavedHashRef.current = serialized;
      queueMicrotask(() => setDraftSavedAt(null));
      return;
    }
    const savedAt = writeServiceDraft(storageKey, valueRef.current);
    lastSavedHashRef.current = serialized;
    if (savedAt) {
      queueMicrotask(() => setDraftSavedAt(savedAt));
    }
  }, [storageKey, serialized, disabled]);

  const clearDraft = useCallback(
    (nextResetValue?: T) => {
      clearServiceDraft(storageKey);
      if (nextResetValue !== undefined) {
        const nextHash = JSON.stringify(nextResetValue);
        skipNextSaveRef.current =
          JSON.stringify(valueRef.current) !== nextHash;
        baselineHashRef.current = nextHash;
        lastSavedHashRef.current = nextHash;
      } else {
        skipNextSaveRef.current = true;
        lastSavedHashRef.current = baselineHashRef.current;
      }
      setDraftSavedAt(null);
    },
    [storageKey],
  );

  return {
    draftSavedAt,
    clearDraft,
  };
}
