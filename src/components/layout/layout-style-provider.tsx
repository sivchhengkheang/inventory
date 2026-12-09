"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_LAYOUT_STYLE,
  LAYOUT_STYLE_COOKIE,
  LAYOUT_STYLE_STORAGE_KEY,
  type LayoutStyle,
} from "@/lib/layout-style";

interface LayoutStyleContextValue {
  style: LayoutStyle;
  setStyle: (next: LayoutStyle) => void;
}

const LayoutStyleContext = createContext<LayoutStyleContextValue>({
  style: DEFAULT_LAYOUT_STYLE,
  setStyle: () => {},
});

function persistStyleToDocument(style: LayoutStyle) {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.layoutStyle = style;
    document.cookie = `${LAYOUT_STYLE_COOKIE}=${style}; path=/; max-age=31536000; SameSite=Lax`;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LAYOUT_STYLE_STORAGE_KEY, style);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
}

export function LayoutStyleProvider({
  initialStyle = DEFAULT_LAYOUT_STYLE,
  children,
}: {
  initialStyle?: LayoutStyle;
  children: ReactNode;
}) {
  const [style, setStyleState] = useState<LayoutStyle>(initialStyle);

  useEffect(() => {
    persistStyleToDocument(style);
  }, [style]);

  const setStyle = useCallback((next: LayoutStyle) => {
    setStyleState(next);
    persistStyleToDocument(next);
  }, []);

  return (
    <LayoutStyleContext.Provider value={{ style, setStyle }}>
      {children}
    </LayoutStyleContext.Provider>
  );
}

export function useLayoutStyle() {
  return useContext(LayoutStyleContext);
}
