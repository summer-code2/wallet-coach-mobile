import { Platform, Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { color, type } from '@/theme/tokens';

/**
 * Text, as a closed set of roles rather than an open set of styles.
 *
 * Every string in the app goes through here, which is what keeps the type scale from growing a
 * fifteenth size the first time something does not quite fit. `tone` and `variant` are separate
 * because they answer different questions — how loud is this, and what colour does that make it
 * — and collapsing them was how the web build ended up with faint text at heading size.
 */

type Variant = keyof Omit<typeof type, 'nums'>;
type Tone = 'ink' | 'muted' | 'faint' | 'brand' | 'pine' | 'clay' | 'onDark';

const TONE: Record<Tone, string> = {
  ink: color.ink,
  muted: color.inkMuted,
  faint: color.inkFaint,
  /** Tappable. Only ever on something that responds to a press. */
  brand: color.brand,
  pine: color.pine,
  clay: color.clay,
  onDark: color.onDark,
};

/**
 * How a line is allowed to break.
 *
 * iOS defaults to `none`, which for Korean means breaking wherever the line happens to run out —
 * mid-어절, and often mid-word inside a 가맹점 name. `hangul-word` is the system's Korean rule:
 * breaks fall between 어절, exactly where a reader expects them. Android's equivalent is
 * `textBreakStrategy`, where `highQuality` does the same job.
 *
 * Both are set here rather than per screen, because the problem is a property of the language,
 * not of any one paragraph.
 *
 * The web had neither, and nothing in its place: `default: {}` meant a browser broke Korean
 * wherever the line ran out, so 어절 came apart mid-word — "보내야 하" / "고", "방법" / "을".
 * The browser's own rule for this is `word-break: keep-all`, which is the same instruction the
 * two native strategies give. `overflow-wrap` is its necessary companion: `keep-all` alone will
 * push a single unbreakable string — a long 가맹점 name, a URL — straight out of its container
 * rather than break it.
 */
const BREAK = Platform.select({
  ios: { lineBreakStrategyIOS: 'hangul-word' as const },
  android: { textBreakStrategy: 'highQuality' as const },
  default: {},
});

/** The web half of the same rule, which travels as style rather than as a prop. */
const WEB_BREAK =
  Platform.OS === 'web'
    ? ({ wordBreak: 'keep-all', overflowWrap: 'break-word' } as unknown as TextStyle)
    : null;

export function Txt({
  variant = 'body',
  tone = 'ink',
  center,
  style,
  ...rest
}: TextProps & { variant?: Variant; tone?: Tone; center?: boolean }) {
  const base = type[variant] as TextStyle;
  return (
    <RNText
      {...BREAK}
      {...rest}
      /* The OS text-size setting is honoured up to 1.4×; past that a 4-figure row stops fitting
         on a 390pt screen and the numbers wrap mid-amount, which is worse than capping. */
      maxFontSizeMultiplier={1.4}
      style={[base, { color: TONE[tone] }, WEB_BREAK, center && { textAlign: 'center' }, style]}
    />
  );
}

/** A monetary or counted value. Tabular figures, so a column of amounts lines up. */
export function Num({ style, ...rest }: TextProps & { variant?: Variant; tone?: Tone; center?: boolean }) {
  return <Txt {...rest} style={[type.nums, style]} />;
}
