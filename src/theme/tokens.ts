import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * Design tokens, v2.
 *
 * The first system was built around one idea that was right — warm paper, hairlines instead of
 * stacked shadow cards, and exactly three hues — and several that were not. It topped out at 27pt
 * so a screen's most important number carried no more weight than a section heading; its paper
 * read yellow next to iOS chrome; and it had no list idiom, so settings-shaped screens never
 * looked native.
 *
 * v2 keeps the restraint and fixes the hierarchy:
 *
 *  - **One number dominates each screen.** `hero` is 44pt. A total the user came to see should be
 *    the first and largest thing, not one of six tiles.
 *  - **Near-white rather than cream.** #FBFAF8 against #15140F reads as paper without the
 *    yellow cast that cream picks up next to a white status bar.
 *  - **Grouped inset lists.** The iOS idiom for "a set of related rows", which is what most of
 *    this app's secondary screens are.
 *  - **Still three hues.** ink for structure and actions, pine for money, clay for "look at this
 *    before you trust the number". Agent roles keep their validated four.
 *
 * Light only, deliberately. A half-finished dark mode looks worse than none, and the palette
 * below is laid out so adding one later is a swap of this object rather than a refactor of
 * every component.
 */

export const color = {
  /** The page. Warm, but close enough to white to sit beside iOS chrome. */
  canvas: '#FBFAF8',
  /** A raised group of rows or figures. */
  surface: '#FFFFFF',
  /** An inset inside a surface: a meter track, a disabled field, a code block. */
  sunken: '#F2F0EB',
  /** The ground a modal flow sits on, one step darker so the sheet reads as above it. */
  scrim: 'rgba(21,20,15,0.42)',

  hairline: '#E8E4DB',
  hairlineStrong: '#D7D1C5',

  ink: '#15140F',
  inkMuted: '#6B655B',
  inkFaint: '#9D978B',
  /** Text on an ink or pine fill. */
  onDark: '#FBFAF8',

  /** Money-as-data. Every chart, every meter, every computed figure. */
  pine: '#1F4D40',
  pineDim: '#4A8273',
  pineSoft: '#E7EFEB',
  pineEdge: '#C5D8D0',

  /** Look-before-you-trust: caveats, rejections, over-budget, destructive actions. */
  clay: '#A4442A',
  claySoft: '#FAEBE5',
  clayEdge: '#EDD2C8',

  /** Emphasis tint only — never a text colour. Today's one action, a highlighted row. */
  amberSoft: '#F8EFDC',
  amberEdge: '#E9D9B6',

  /**
   * The four consultation roles — the one categorical set in the app.
   *
   * Stepped off the Okabe–Ito set and checked with a palette validator: a first attempt at
   * muted, paper-friendly hues put 분석가 and 전략가 at ΔE 9.7 for *normal* vision, which is two
   * speakers in one thread nobody could tell apart. The worst all-pairs CVD distance here sits
   * in the 6–8 band, which is legal only because colour is never the sole cue — every appearance
   * carries the role's name and initial.
   */
  role: {
    분석가: { fg: '#0072B2', bg: '#E6F1F8' },
    전략가: { fg: '#B5508C', bg: '#F8EAF2' },
    검토관: { fg: '#D55E00', bg: '#FBEDE2' },
    코치: { fg: '#009E73', bg: '#E3F4EE' },
  },
} as const;

/** 4-point rhythm, named by role so a screen cannot invent a seventh gap. */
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
  hero: 56,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  xxl: 28,
  pill: 999,
} as const;

const nums: TextStyle = { fontVariant: ['tabular-nums'] };

/**
 * The type scale.
 *
 * Korean at body size needs more leading than English; every line-height here is at least 1.4×
 * its size and the reading styles are at 1.5×. The headline sizes are tighter because a 44pt
 * figure at 1.5 leading would push everything below it off a phone screen.
 */
export const type = {
  /** One per screen at most: the number the user opened the app to see. */
  hero: { fontSize: 44, lineHeight: 50, fontWeight: '700', letterSpacing: -1.2, ...nums } as TextStyle,
  /** iOS Large Title. The screen's name. */
  display: { fontSize: 32, lineHeight: 39, fontWeight: '700', letterSpacing: -0.7 } as TextStyle,
  /** A figure that leads its own block. */
  figure: { fontSize: 26, lineHeight: 31, fontWeight: '700', letterSpacing: -0.5, ...nums } as TextStyle,
  figureSm: { fontSize: 19, lineHeight: 24, fontWeight: '700', letterSpacing: -0.3, ...nums } as TextStyle,
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4 } as TextStyle,
  heading: { fontSize: 17, lineHeight: 23, fontWeight: '600', letterSpacing: -0.2 } as TextStyle,
  /** Prose the user reads rather than scans — a coach's turn, a diagnosis. */
  read: { fontSize: 16, lineHeight: 25, fontWeight: '400' } as TextStyle,
  body: { fontSize: 16, lineHeight: 23, fontWeight: '400' } as TextStyle,
  bodyStrong: { fontSize: 16, lineHeight: 23, fontWeight: '600' } as TextStyle,
  callout: { fontSize: 15, lineHeight: 21, fontWeight: '400' } as TextStyle,
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600', letterSpacing: 0 } as TextStyle,
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' } as TextStyle,
  /** Column headers, meter captions, section eyebrows. A few words at most. */
  micro: { fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 0.6 } as TextStyle,
  nums,
} as const;

/**
 * Elevation, used sparingly.
 *
 * `lift` is for things that genuinely float over the page — the pinned action bar, a sheet.
 * `rest` is a whisper under a card that needs to separate from the canvas without a border.
 * Ordinary groups still use a hairline; if everything floats, nothing is above anything else.
 */
export const lift = Platform.select({
  ios: { shadowColor: '#1B160A', shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: -3 } },
  default: { elevation: 12 },
}) as ViewStyle;

export const rest = Platform.select({
  ios: { shadowColor: '#1B160A', shadowOpacity: 0.05, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  default: { elevation: 2 },
}) as ViewStyle;

/** Minimum touch target. Nothing tappable is allowed below this. */
export const TOUCH = 44;

/** Standard page gutter. One value so every screen's content lines up with every other. */
export const GUTTER = space.lg;
