"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { getRecordYear } from "@/lib/year-group";

const STORAGE_KEY = "koompi-global-year";

export function getDefaultYearChoices(now: Date = new Date()): number[] {
  const currentYear = getRecordYear(now) ?? now.getFullYear();
  return [currentYear];
}

interface GlobalYearContextValue {
  selectedYear: string;
  setSelectedYear: (next: string) => void;
  yearChoices: number[];
}

const FALLBACK_VALUE: GlobalYearContextValue = {
  selectedYear: "ALL",
  setSelectedYear: () => {},
  yearChoices: getDefaultYearChoices(),
};

const GlobalYearContext = createContext<GlobalYearContextValue>(FALLBACK_VALUE);

function isValidYearKey(value: string | null): value is string {
  if (!value) return false;
  if (value === "ALL" || value === "UNKNOWN") return true;
  return /^\d{4}$/.test(value);
}

export function GlobalYearProvider({
  availableYears,
  children,
}: {
  availableYears?: number[];
  children: ReactNode;
}) {
  const yearChoices = useMemo(() => {
    if (availableYears && availableYears.length > 0) {
      return Array.from(new Set(availableYears)).sort((a, b) => b - a);
    }
    return getDefaultYearChoices();
  }, [availableYears]);

  const validYearSet = useMemo(
    () => new Set(yearChoices.map(String)),
    [yearChoices],
  );

  const [selectedYear, setSelectedYearState] = useState<string>("ALL");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (isValidYearKey(saved) && (saved === "ALL" || saved === "UNKNOWN" || validYearSet.has(saved))) {
        // Sync persisted preference on client mount without blocking SSR hydration
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSelectedYearState(saved);
      } else if (saved) {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage access errors in restricted browser contexts
    }
  }, [validYearSet]);

  const setSelectedYear = useCallback((next: string) => {
    const normalized = isValidYearKey(next) ? next : "ALL";
    setSelectedYearState(normalized);
    try {
      if (normalized === "ALL") {
        window.localStorage.removeItem(STORAGE_KEY);
      } else {
        window.localStorage.setItem(STORAGE_KEY, normalized);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const value = useMemo(
    () => ({ selectedYear, setSelectedYear, yearChoices }),
    [selectedYear, setSelectedYear, yearChoices],
  );

  return (
    <GlobalYearContext.Provider value={value}>
      {children}
    </GlobalYearContext.Provider>
  );
}

export function useGlobalYear(): GlobalYearContextValue {
  return useContext(GlobalYearContext);
}
