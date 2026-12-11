export type LayoutStyle = "modern" | "flat" | "clay" | "classic";

export const DEFAULT_LAYOUT_STYLE: LayoutStyle = "modern";

export const LAYOUT_STYLE_COOKIE = "koompi-layout-style-v2";
export const LAYOUT_STYLE_STORAGE_KEY = "koompi-layout-style-v2";

export interface LayoutStyleOption {
  id: LayoutStyle;
  name: string;
  tagline: string;
  description: string;
  badge?: string;
  highlights: string[];
  preview: {
    canvas: string;
    sidebar: string;
    surface: string;
    border: string;
    primary: string;
    muted: string;
    radiusClass: string;
    shadowClass: string;
  };
}

export const LAYOUT_STYLE_OPTIONS: LayoutStyleOption[] = [
  {
    id: "modern",
    name: "Modern Minimal",
    tagline: "Premium minimalist SaaS",
    badge: "Default",
    description:
      "Soft light-gray canvas, white surfaces with hairline borders and soft shadows, deep navy actions, purple accents, Inter typography and compact data tables.",
    highlights: ["Navy & purple accents", "Soft shadows, 10px corners", "Compact table rows"],
    preview: {
      canvas: "#f5f6f8",
      sidebar: "#ffffff",
      surface: "#ffffff",
      border: "#e6e8ee",
      primary: "#141f45",
      muted: "#ede9fe",
      radiusClass: "rounded-lg",
      shadowClass: "shadow-sm",
    },
  },
  {
    id: "flat",
    name: "Flat Modern",
    tagline: "Pure 2D minimal geometry",
    description:
      "Crisp solid surfaces, hairline 1px borders, borderless color-fill status tags, and zero drop shadows or gradients for maximum scanning clarity.",
    highlights: ["Zero box shadows", "Sharp 6px–8px corners", "Solid color fills"],
    preview: {
      canvas: "#f4f6f9",
      sidebar: "#ffffff",
      surface: "#ffffff",
      border: "#e2e8f0",
      primary: "#0284c7",
      muted: "#e2e8f0",
      radiusClass: "rounded-md",
      shadowClass: "shadow-none",
    },
  },
  {
    id: "clay",
    name: "Soft Clay",
    tagline: "Tactile 3D Claymorphism",
    description:
      "Elevated cushion-like panels, inner white highlights, recessed input wells, full pill tabs, and translucent frosted header depth.",
    highlights: ["Soft 3D depth shadows", "Recessed input wells", "Full pill badges & tabs"],
    preview: {
      canvas: "#eef3f8",
      sidebar: "#f4f7fb",
      surface: "#f8fbff",
      border: "#ffffff",
      primary: "#0ea5e9",
      muted: "#dbeafe",
      radiusClass: "rounded-xl",
      shadowClass: "shadow-md",
    },
  },
  {
    id: "classic",
    name: "Compact Slate",
    tagline: "High-density enterprise SaaS",
    description:
      "Cool slate workspace frame, structured table bands, subtle 1px card elevation, and compact row density built for rapid operational scanning.",
    highlights: ["Cool slate frame", "Compact table rows", "Outlined status pills"],
    preview: {
      canvas: "#f8fafc",
      sidebar: "#f1f5f9",
      surface: "#ffffff",
      border: "#cbd5e1",
      primary: "#0f172a",
      muted: "#e2e8f0",
      radiusClass: "rounded-md",
      shadowClass: "shadow-xs",
    },
  },
];

export function parseLayoutStyle(value?: string | null): LayoutStyle {
  if (value === "modern" || value === "flat" || value === "clay" || value === "classic") {
    return value;
  }
  return DEFAULT_LAYOUT_STYLE;
}
