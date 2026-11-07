import { ActivityIndicator, Pressable, View, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Txt } from '@/ui/Text';
import { color, radius, space, TOUCH } from '@/theme/tokens';

type Kind = 'primary' | 'secondary' | 'ghost' | 'danger';

/**
 * The one button.
 *
 * `primary` is ink, not a brand colour, so on every screen the darkest thing is the next action
 * and the pine used for amounts never competes with it. There is no third filled variant: a
 * screen that needs two equally loud buttons has not decided what it wants the user to do.
 *
 * Height is pinned to the 44pt minimum and the label is allowed to wrap to two lines rather than
 * truncate — Korean action labels are long and "분석 결과로 돌아가…" tells the user nothing.
 */
export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  full,
  style,
}: {
  label: string;
  onPress?: () => void;
  kind?: Kind;
  disabled?: boolean;
  busy?: boolean;
  full?: boolean;
  style?: ViewStyle;
}) {
  const off = Boolean(disabled || busy);

  const skin: Record<Kind, { bg: string; border: string; fg: 'ink' | 'onDark' | 'muted' | 'clay' }> = {
    primary: { bg: color.ink, border: color.ink, fg: 'onDark' },
    secondary: { bg: color.surface, border: color.hairlineStrong, fg: 'ink' },
    ghost: { bg: 'transparent', border: 'transparent', fg: 'muted' },
    danger: { bg: color.claySoft, border: color.clayEdge, fg: 'clay' },
  };
  const s = skin[kind];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      accessibilityLabel={label}
      disabled={off}
      onPress={() => {
        if (kind === 'primary') void Haptics.selectionAsync();
        onPress?.();
      }}
      style={({ pressed }) => [
        {
          minHeight: TOUCH,
          paddingHorizontal: space.lg,
          paddingVertical: space.md,
          borderRadius: radius.md,
          borderWidth: 1,
          backgroundColor: s.bg,
          borderColor: s.border,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: off ? 0.45 : pressed ? 0.82 : 1,
        },
        full && { alignSelf: 'stretch' },
        style,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        {busy ? <ActivityIndicator size="small" color={kind === 'primary' ? color.onDark : color.inkMuted} /> : null}
        <Txt variant="bodyStrong" tone={s.fg} center style={{ flexShrink: 1 }}>
          {label}
        </Txt>
      </View>
    </Pressable>
  );
}

/** A text-only action inside prose — "정리하러 가기", "60건 더 보기". */
export function LinkButton({
  label,
  onPress,
  tone = 'pine',
}: {
  label: string;
  onPress: () => void;
  tone?: 'pine' | 'clay' | 'muted';
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={10}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, minHeight: 28, justifyContent: 'center' })}
    >
      <Txt variant="bodyStrong" tone={tone} style={{ textDecorationLine: 'underline' }}>
        {label}
      </Txt>
    </Pressable>
  );
}
