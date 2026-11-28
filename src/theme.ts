// Design tokens for Limitter. Every screen reads from here so the app has one
// neutral ramp, one accent and one type scale. Rules adapted from
// github.com/heydamir/unslop (CC BY 4.0, Damir Sokolovsky).
import { Platform } from "react-native";

export const colors = {
  // One warm neutral ramp (paper and ink), tinted toward a kitchen timer / desk
  // clock world. Surfaces stay neutral; the accent is rare.
  bg: "#F7F4EE", // page
  card: "#FDFBF7",
  raised: "#EFE9DF", // inputs, pressed rows, tracks
  hairline: "rgba(31,27,22,0.08)",
  hairlineStrong: "rgba(31,27,22,0.16)",

  text: "#1F1B16",
  textSecondary: "#5E554A",
  textMuted: "#766D61", // meta and captions only
  onAccent: "#FFFFFF",

  // The one accent: brand green. `accent` is the ink shade (5.5:1 under white
  // text, readable as text on paper). `accentBright` is for large marks only
  // (the dial), never for text.
  accent: "#047857",
  accentBright: "#10A874",
  accentSoft: "#E8F2EA",
  accentLine: "#BFDCC8",

  // Semantics, toned down to sit on paper.
  positive: "#15803D",
  negative: "#C8372D",
  negativeSoft: "#FBEEEA",
  negativeLine: "#F0CDC3",
  warning: "#B45309",
  warningSoft: "#FBF3E0",
  warningLine: "#EBD9A8",

  overlay: "rgba(31,27,22,0.45)",
} as const;

// Geist for the interface, Geist Mono for figures and meta (timers read like
// instruments). 400/500/600 only; hierarchy comes from size and color.
export const font = {
  regular: "Geist_400Regular",
  medium: "Geist_500Medium",
  semibold: "Geist_600SemiBold",
  mono: "GeistMono_400Regular",
  monoMedium: "GeistMono_500Medium",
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
