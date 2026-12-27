"use client";

import {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useSearchParams } from "next/navigation";
import { getRecordYear } from "@/lib/year-group";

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

function yearFromRangeParam(range: string | null): string | null {
  if (!range) return "ALL";
  const match = /^year_(\d{4})$/.exec(range);
  if (match) return match[1];
  if (range === "this_year") return String(new Date().getFullYear());
  if (range === "last_year") return String(new Date().getFullYear() - 1);
  return "ALL";
}

function GlobalYearSearchSync({
  availableYears,
  children,
}: {
  availableYears?: number[];
  children: ReactNode;
}) {
  const searchParams = useSearchParams();
  const rangeParam = searchParams.get("range");
  const [overrideYear, setOverrideYear] = useState<{
    range: string | null;
    year: string;
  } | null>(null);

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

  // Derive active year strictly from the URL `?range=` parameter so navigating
  // to another page without `?range=` never silently shadows "All time".
  const urlYear = yearFromRangeParam(rangeParam) ?? "ALL";
  const rawSelected =
    overrideYear && overrideYear.range === rangeParam
      ? overrideYear.year
      : urlYear;
  const selectedYear =
    rawSelected === "ALL" ||
    rawSelected === "UNKNOWN" ||
    validYearSet.has(rawSelected)
      ? rawSelected
      : "ALL";

  const setSelectedYear = useCallback(
    (next: string) => {
      const normalized = isValidYearKey(next) ? next : "ALL";
      setOverrideYear({ range: rangeParam, year: normalized });
    },
    [rangeParam, setOverrideYear],
  );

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

export function GlobalYearProvider({
  availableYears,
  children,
}: {
  availableYears?: number[];
  children: ReactNode;
}) {
  const fallbackValue = useMemo<GlobalYearContextValue>(() => {
    const yearChoices =
      availableYears && availableYears.length > 0
        ? Array.from(new Set(availableYears)).sort((a, b) => b - a)
        : getDefaultYearChoices();
    return {
      selectedYear: "ALL",
      setSelectedYear: () => {},
      yearChoices,
    };
  }, [availableYears]);

  return (
    <Suspense
      fallback={
        <GlobalYearContext.Provider value={fallbackValue}>
          {children}
        </GlobalYearContext.Provider>
      }
    >
      <GlobalYearSearchSync availableYears={availableYears}>
        {children}
      </GlobalYearSearchSync>
    </Suspense>
  );
}

export function useGlobalYear(): GlobalYearContextValue {
  return useContext(GlobalYearContext);
}
