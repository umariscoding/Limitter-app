// Design tokens for Limitter. Every screen reads from here so the app has one
// neutral ramp, one accent and one type scale. Rules adapted from
// github.com/heydamir/unslop (CC BY 4.0, Damir Sokolovsky).
import { Platform } from "react-native";

export const colors = {
  // One neutral ramp (graphite). Surfaces stay neutral; the accent is rare.
  bg: "#FAFAFA", // page
  card: "#FFFFFF",
  raised: "#F4F4F5", // inputs, pressed rows, tracks
  hairline: "rgba(23,23,23,0.08)",
  hairlineStrong: "rgba(23,23,23,0.14)",

  text: "#171717",
  textSecondary: "#525252",
  textMuted: "#737373", // meta and captions only
  onAccent: "#FFFFFF",

  // The only accent: brand green, dark enough for white text (5.5:1).
  accent: "#047857",
  accentSoft: "#ECFDF5", // selected row / quiet tint, used sparingly
  accentLine: "#A7F3D0",

  // Semantics, toned down.
  positive: "#16A34A",
  negative: "#DC2626",
  negativeSoft: "#FEF2F2",
  negativeLine: "#FECACA",
  warning: "#B45309",
  warningSoft: "#FFFBEB",
  warningLine: "#FDE68A",

  overlay: "rgba(23,23,23,0.45)",
} as const;

// Inter, 400/500/600 only. Hierarchy comes from size and color, not weight.
export const font = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
} as const;

// 4px grid.
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, huge: 32 } as const;

// Nested radius = outer - padding. Controls 10, cards 14, sheets 20.
export const radius = { sm: 6, md: 10, lg: 14, xl: 20 } as const;

export const type = {
  caption: { fontSize: 12, lineHeight: 16, fontFamily: font.regular },
  small: { fontSize: 13, lineHeight: 18, fontFamily: font.regular },
  body: { fontSize: 15, lineHeight: 22, fontFamily: font.regular },
  bodyMedium: { fontSize: 15, lineHeight: 22, fontFamily: font.medium },
  label: { fontSize: 14, lineHeight: 20, fontFamily: font.medium },
  title: { fontSize: 20, lineHeight: 26, fontFamily: font.semibold },
  pageTitle: { fontSize: 28, lineHeight: 34, fontFamily: font.medium },
  figure: { fontSize: 28, lineHeight: 32, fontFamily: font.medium, fontVariant: ["tabular-nums"] as const },
} as const;

export const tabular = { fontVariant: ["tabular-nums"] as ["tabular-nums"] };

// Light-theme depth: neutral, soft, small. No colored shadows.
export const shadow = {
  card: Platform.select({
    android: { elevation: 0 },
    default: {},
  }),
  float: Platform.select({
    android: { elevation: 6 },
    default: {},
  }),
} as const;

export const hit = { row: 44, control: 48 } as const;
