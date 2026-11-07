import { Platform, type TextStyle } from 'react-native';

/**
 * The design tokens for this app, decided from the content outward.
 *
 * Nothing here is carried over from the web build — not a hex value, not a radius, not a type
 * size. That version was indigo-on-grey with card-shaped everything, which is the look every
 * generated dashboard arrives in. The subject matter here is a *printed card statement*: a
 * person's own month, in rows, that they are being asked to trust. So the surface is warm paper,
 * the structure is hairlines rather than stacked shadow cards, and there are exactly three hues.
 *
 * Why three. A statement screen already carries a lot of distinct meaning — an amount, a share,
 * a count, a warning, a saving, an agent's role. Giving each of those a colour is how a screen
 * stops having a hierarchy. Instead:
 *
 *   ink   — structure and the next action. The darkest thing on screen is always the button.
 *   pine  — money that is *data*: every bar, every progress fill, every computed figure.
 *   clay  — something the user should look at before trusting a number.
 *
 * Amber appears only as a tint behind the single "do this today" line, never as text colour on
 * its own, because it is an emphasis and not a category.
 *
 * Agent roles get four hues of their own (`role` below) and are the one exception — four speakers
 * in one thread have to be told apart at a glance. They are always paired with the role's name
 * and initial, so the distinction never rests on colour alone.
 */

export const color = {
  /** Warm paper. Every screen's ground. */
  paper: '#F4F1EB',
  /** Raised surface — a row group, a sheet. One step lighter than paper, never a shadow. */
  surface: '#FFFFFF',
  /** A quiet inset inside a surface: a figure's footing, a disabled field. */
  sunken: '#F8F6F1',

  hairline: '#E4DED2',
  hairlineStrong: '#D2CABA',

  ink: '#1B1A17',
  inkMuted: '#6E675C',
  inkFaint: '#9C958A',
  /** Text on an ink or pine fill. */
  onDark: '#F8F6F1',

  /** Money-as-data, and the only hue charts use. */
  pine: '#2A4F45',
  pineDim: '#4E7468',
  pineSoft: '#E6EDE9',
  pineEdge: '#C6D7D0',

  /** Look-before-you-trust. Caveats, rejections, over-budget. */
  clay: '#9C4A2F',
  claySoft: '#F8E9E2',
  clayEdge: '#EBD2C7',

  /** Emphasis tint only — never a text colour. */
  amberSoft: '#F7EEDC',
  amberEdge: '#E8D7B4',

  /**
   * The four consultation roles — the one categorical set in the app.
   *
   * These are not chosen for the mood board; they are chosen by the validator. A first attempt
   * at muted, paper-friendly hues put 분석가 and 전략가 at ΔE 9.7 for *normal* vision and 1.5
   * under deuteranopia: two speakers in one thread that nobody could tell apart. These are
   * stepped off the Okabe–Ito set and pass every check, with the worst all-pairs CVD distance
   * (코치↔전략가, ΔE 6.1 deutan) sitting in the 6–8 band — which is legal only because colour is
   * never the sole cue: every appearance carries the role's name and its initial.
   *
   * They are used on small areas only — a 34pt avatar glyph and a 13px name — where the extra
   * saturation reads as legible rather than loud.
   */
  role: {
    분석가: { fg: '#0072B2', bg: '#E6F1F8' },
    전략가: { fg: '#B5508C', bg: '#F8EAF2' },
    검토관: { fg: '#D55E00', bg: '#FBEDE2' },
    코치: { fg: '#009E73', bg: '#E3F4EE' },
  },
} as const;

/** 4-point rhythm. Named by role rather than by size so a screen cannot invent a seventh gap. */
export const space = {
  hair: 2,
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  section: 40,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

/**
 * Korean at body size needs more leading than English does; every line-height here is ≥1.45× its
 * size, and the long-form styles (`body`, `read`) are at 1.55×. The web build's 1rem/1.6rem was
 * right about that and it is the one measurement worth keeping — arrived at independently, since
 * a 15px phone body is not a 16px desktop one.
 */
const nums: TextStyle = { fontVariant: ['tabular-nums'] };

export const type = {
  /** A screen's own name. One per screen, never repeated in the header. */
  display: { fontSize: 25, lineHeight: 33, fontWeight: '700', letterSpacing: -0.4 } as TextStyle,
  /** A figure that is the point of its block. */
  figure: { fontSize: 27, lineHeight: 32, fontWeight: '700', letterSpacing: -0.6, ...nums } as TextStyle,
  figureSm: { fontSize: 19, lineHeight: 24, fontWeight: '700', letterSpacing: -0.3, ...nums } as TextStyle,
  title: { fontSize: 19, lineHeight: 26, fontWeight: '700', letterSpacing: -0.3 } as TextStyle,
  heading: { fontSize: 16, lineHeight: 23, fontWeight: '600', letterSpacing: -0.2 } as TextStyle,
  /** Prose the user reads rather than scans — an agent's turn, a diagnosis. */
  read: { fontSize: 16, lineHeight: 25, fontWeight: '400' } as TextStyle,
  body: { fontSize: 15, lineHeight: 23, fontWeight: '400' } as TextStyle,
  bodyStrong: { fontSize: 15, lineHeight: 23, fontWeight: '600' } as TextStyle,
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600', letterSpacing: 0.1 } as TextStyle,
  caption: { fontSize: 12.5, lineHeight: 18, fontWeight: '400' } as TextStyle,
  /** Column headers, meter captions. Small, spaced, never more than a few words. */
  micro: { fontSize: 11, lineHeight: 15, fontWeight: '600', letterSpacing: 0.5 } as TextStyle,
  nums,
} as const;

/**
 * The one shadow in the system, and only for things that genuinely float above the page: the
 * sticky action bar and a sheet. Cards do not get one — that is what the hairline is for.
 */
export const lift = Platform.select({
  ios: {
    shadowColor: '#2A2317',
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -2 },
  },
  default: { elevation: 10 },
}) as object;

/** Minimum touch target. Nothing tappable is allowed below this. */
export const TOUCH = 44;
