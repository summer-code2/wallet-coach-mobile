import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * Design tokens, v3.
 *
 * v2 was warm paper: a cream canvas, a hairline around every group, deep pine for money. It was
 * coherent, and next to the banking apps this one sits beside on a home screen it read as a
 * document rather than as a financial product. The difference is not decoration — those apps are
 * legible at a glance while holding a phone one-handed, and this build was not.
 *
 * Three changes carry that, and they are the whole redesign:
 *
 *  - **A grey ground with white cards, and no borders.** v2 drew a hairline around every panel
 *    on a near-white canvas, so the page was a grid of outlines. Here the canvas is grey and a
 *    card is simply white: the contrast between the two *is* the boundary, which removes one
 *    line from every group on every screen and is why the result reads quiet.
 *  - **A brand blue for actions.** v2 made the primary button ink, so the darkest thing on a
 *    screen was the next action and the user had to read to find it. Blue is found without
 *    reading, and it frees ink to mean "text" again.
 *  - **Cool neutrals.** #191F28 on #F2F4F6 instead of near-black on cream. Beside an iOS status
 *    bar the cream read yellow; this reads as the screen the phone is already showing.
 *
 * What did NOT change, deliberately: pine still means money, clay still means
 * look-before-you-trust, and the four role hues are untouched. Those three are load-bearing —
 * pine and clay carry contrast ratios that 13pt Korean captions depend on, and the role set is
 * the one categorical palette in the app and has been validated against this ground
 * (worst adjacent CVD ΔE 6.2, legal only because every role also carries its name and initial).
 * Repainting them would have been a visual preference bought with legibility.
 *
 * Light only, still deliberately. A half-finished dark mode looks worse than none, and this
 * object is laid out so adding one later is a swap here rather than a refactor of every
 * component.
 */

export const color = {
  /** The ground. Cards sit on it; it is never a card's own background. */
  canvas: '#F2F4F6',
  /** A card, a row group, a sheet. White, borderless — the canvas around it is the edge. */
  surface: '#FFFFFF',
  /** An inset inside a surface: a meter track, a disabled field, a chart gutter. */
  sunken: '#EDF0F4',
  /** The ground a modal flow sits on, dark enough that the sheet reads as above it. */
  scrim: 'rgba(16,20,28,0.46)',

  /** Still available for the few places a line genuinely separates rather than encloses. */
  hairline: '#E8EBF0',
  hairlineStrong: '#D3D9E2',

  ink: '#191F28',
  inkMuted: '#5B6573',
  inkFaint: '#97A0AD',
  /** Text on an ink, brand, or pine fill. */
  onDark: '#FFFFFF',

  /**
   * The next action, and anything tappable inside prose.
   *
   * One accent, used only for "you can press this". It is never a data colour: a blue bar in a
   * chart beside a blue button makes the chart look pressable.
   */
  brand: '#1B64DA',
  brandSoft: '#EAF1FD',
  brandEdge: '#CBDDFA',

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
  amberSoft: '#FDF3E2',
  amberEdge: '#F0DFBC',

  /**
   * The four consultation roles — the one categorical set in the app.
   *
   * Stepped off the Okabe–Ito set and checked with a palette validator against the ground above:
   * lightness band, chroma floor, normal-vision separation and contrast all pass, and the worst
   * adjacent CVD distance (분석가 ↔ 전략가, ΔE 6.2 protan) sits in the 6–8 floor band — legal
   * only because colour is never the sole cue. Every appearance of a role carries its name and
   * its initial, which is a constraint on `ui/AgentMark`, not a note here.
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

/**
 * Corner radii.
 *
 * Larger than v2 across the board. A 16pt card on a 390pt screen reads as a document; 20 reads
 * as an app surface. `md` is the control radius — buttons, fields, chips that are not pills.
 */
export const radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  xxl: 32,
  pill: 999,
} as const;

const nums: TextStyle = { fontVariant: ['tabular-nums'] };

/**
 * The type scale.
 *
 * Korean at body size needs more leading than English; every line-height here is at least 1.4×
 * its size and the reading styles are at 1.5×. The headline sizes are tighter because a 44pt
 * figure at 1.5 leading would push everything below it off a phone screen.
 *
 * The figure styles went to weight 800 in v3. A total is the one thing on its screen that should
 * be readable from arm's length, and at 700 it was merely the largest text rather than the
 * loudest thing on the page.
 */
export const type = {
  /**
   * The verdict. One per app, really: the sentence the four roles spent a consultation
   * arriving at.
   *
   * It used to be set at `display` — the same size as the word "기록" at the top of a tab — and
   * sat above a tinted tile holding the money, so the tile won the page and the finding was
   * read as a caption to it. This is a diagnosis, and a diagnosis leads.
   */
  verdict: { fontSize: 32, lineHeight: 40, fontWeight: '800', letterSpacing: -1.1 } as TextStyle,
  /** One per screen at most: the number the user opened the app to see. */
  hero: { fontSize: 44, lineHeight: 50, fontWeight: '800', letterSpacing: -1.4, ...nums } as TextStyle,
  /** iOS Large Title. The screen's name. */
  display: { fontSize: 30, lineHeight: 37, fontWeight: '700', letterSpacing: -0.8 } as TextStyle,
  /** A figure that leads its own block. */
  figure: { fontSize: 26, lineHeight: 31, fontWeight: '800', letterSpacing: -0.6, ...nums } as TextStyle,
  figureSm: { fontSize: 19, lineHeight: 24, fontWeight: '700', letterSpacing: -0.3, ...nums } as TextStyle,
  title: { fontSize: 21, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4 } as TextStyle,
  heading: { fontSize: 17, lineHeight: 23, fontWeight: '700', letterSpacing: -0.3 } as TextStyle,
  /** Prose the user reads rather than scans — a coach's turn, a diagnosis. */
  read: { fontSize: 16, lineHeight: 25, fontWeight: '400' } as TextStyle,
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' } as TextStyle,
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: '600' } as TextStyle,
  callout: { fontSize: 14, lineHeight: 20, fontWeight: '400' } as TextStyle,
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600', letterSpacing: 0 } as TextStyle,
  caption: { fontSize: 13, lineHeight: 19, fontWeight: '400' } as TextStyle,
  /** Column headers, meter captions, section eyebrows. A few words at most. */
  micro: { fontSize: 11, lineHeight: 14, fontWeight: '700', letterSpacing: 0.4 } as TextStyle,
  nums,
} as const;

/**
 * Elevation, used sparingly.
 *
 * `lift` is for things that genuinely float over the page — the pinned action bar, a sheet.
 * `rest` is a whisper under a card that has to separate from a *white* neighbour rather than
 * from the canvas; on the grey ground a card needs no shadow at all, which is most of them.
 */
export const lift = Platform.select({
  ios: { shadowColor: '#0B1220', shadowOpacity: 0.1, shadowRadius: 20, shadowOffset: { width: 0, height: -2 } },
  default: { elevation: 12 },
}) as ViewStyle;

export const rest = Platform.select({
  ios: { shadowColor: '#0B1220', shadowOpacity: 0.05, shadowRadius: 14, shadowOffset: { width: 0, height: 4 } },
  default: { elevation: 2 },
}) as ViewStyle;

/** Minimum touch target. Nothing tappable is allowed below this. */
export const TOUCH = 44;

/** Standard page gutter. One value so every screen's content lines up with every other. */
export const GUTTER = space.lg;
