import { View } from 'react-native';
import { Num, Txt } from '@/ui/Text';
import { color, radius, space } from '@/theme/tokens';

/**
 * A proportion, as a bar with its two numbers written out.
 *
 * The value is always printed beside the bar rather than left to the bar's length, and the bar
 * itself carries `accessibilityValue` so a screen reader reads the proportion instead of
 * announcing a decorative view.
 */
export function Meter({
  label,
  used,
  cap,
  suffix = '',
  tone = 'pine',
  height = 6,
}: {
  label?: string;
  used: number;
  cap: number;
  suffix?: string;
  tone?: 'pine' | 'clay' | 'ink';
  height?: number;
}) {
  const share = cap > 0 ? Math.max(0, Math.min(1, used / cap)) : 0;
  const fill = { pine: color.pine, clay: color.clay, ink: color.ink }[tone];

  return (
    <View style={{ gap: space.xs }}>
      {label ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.sm }}>
          <Txt variant="caption" tone="muted" style={{ flexShrink: 1 }}>
            {label}
          </Txt>
          <Num variant="label" tone="ink">
            {used}
            {suffix} / {cap}
            {suffix}
          </Num>
        </View>
      ) : null}
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: cap, now: used }}
        style={{ height, borderRadius: radius.pill, backgroundColor: color.sunken, overflow: 'hidden' }}
      >
        <View style={{ width: `${share * 100}%`, height: '100%', borderRadius: radius.pill, backgroundColor: fill }} />
      </View>
    </View>
  );
}
