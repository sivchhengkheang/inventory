export type LayoutStyle = "modern" | "flat" | "clay" | "classic" | "macos";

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
      "Brand light-gray canvas (#F5F5F5), crisp white cards, soft shadows, KOOMPI Dark Blue (#021C3C) actions, and Teal (#38A7C8) accents.",
    highlights: ["Dark Blue & Teal brand", "Soft shadows, 10px corners", "Compact table rows"],
    preview: {
      canvas: "#f5f5f5",
      sidebar: "#ffffff",
      surface: "#ffffff",
      border: "#e5e8ee",
      primary: "#021c3c",
      muted: "#d6f0f7",
      radiusClass: "rounded-lg",
      shadowClass: "shadow-sm",
    },
  },
  {
    id: "macos",
    name: "macOS Desktop",
    tagline: "Floating Finder window & System Blue",
    badge: "New",
    description:
      "Ambient wallpaper backdrop, floating rounded window frame, traffic-light controls, cool frosted sidebar, System Blue (#007AFF) selection, and detached floating drawers.",
    highlights: ["Wallpaper & traffic lights", "System Blue active pills", "Detached frosted drawers"],
    preview: {
      canvas: "#3d5a80",
      sidebar: "#dfe5f1",
      surface: "#ffffff",
      border: "rgba(255,255,255,0.65)",
      primary: "#007aff",
      muted: "#007aff",
      radiusClass: "rounded-xl",
      shadowClass: "shadow-lg",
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
      canvas: "#f5f5f5",
      sidebar: "#ffffff",
      surface: "#ffffff",
      border: "#e2e6ec",
      primary: "#021c3c",
      muted: "#d6f0f7",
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
      canvas: "#eef5f8",
      sidebar: "#f5f9fb",
      surface: "#f8fbff",
      border: "#ffffff",
      primary: "#38a7c8",
      muted: "#d6f0f7",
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
      canvas: "#f5f5f5",
      sidebar: "#f0f3f6",
      surface: "#ffffff",
      border: "#cbd5e1",
      primary: "#021c3c",
      muted: "#d6f0f7",
      radiusClass: "rounded-md",
      shadowClass: "shadow-xs",
    },
  },
];

export function parseLayoutStyle(value?: string | null): LayoutStyle {
  if (
    value === "modern" ||
    value === "flat" ||
    value === "clay" ||
    value === "classic" ||
    value === "macos"
  ) {
    return value;
  }
  return DEFAULT_LAYOUT_STYLE;
}
