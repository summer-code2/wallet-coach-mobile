import { Pressable, View } from 'react-native';
import { Txt } from '@/ui/Text';
import { color, radius, space, TOUCH } from '@/theme/tokens';

/**
 * A tappable short answer.
 *
 * The chips are the main way the user answers an agent, so they are sized for a thumb (44pt) and
 * allowed to wrap their label rather than truncate it — the model writes answers like
 * "그때그때 달라요" and a clipped chip is an unanswerable question.
 */
export function Chip({
  label,
  onPress,
  selected,
  disabled,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected), disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        justifyContent: 'center',
        paddingHorizontal: space.base,
        paddingVertical: space.sm,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: selected ? color.brand : color.hairlineStrong,
        backgroundColor: selected ? color.brand : color.surface,
        opacity: disabled ? 0.4 : pressed ? 0.78 : 1,
      })}
    >
      <Txt variant="bodyStrong" tone={selected ? 'onDark' : 'ink'}>
        {label}
      </Txt>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{children}</View>;
}

/**
 * Two or three mutually exclusive choices on one row, each of which can also be switched off.
 *
 * Replaces the web build's checkbox pair for 업무·출장비 / 정산받음. A checkbox on a phone is a
 * 16pt target next to a label; this is a 44pt segment that says what it means and shows its own
 * state without colour alone — the selected one is filled and carries a check.
 */
export function Segments<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: { value: T; label: string }[];
  value: T | undefined;
  /** Tapping the selected segment clears it, which is how a mis-tick is undone. */
  onChange: (next: T | undefined) => void;
  disabled?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, flexShrink: 1 }}>
      {options.map((option) => {
        const on = value === option.value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="switch"
            accessibilityState={{ checked: on, disabled: Boolean(disabled) }}
            accessibilityLabel={option.label}
            disabled={disabled}
            onPress={() => onChange(on ? undefined : option.value)}
            style={({ pressed }) => ({
              minHeight: 38,
              flexShrink: 1,
              justifyContent: 'center',
              paddingHorizontal: space.md,
              borderRadius: radius.sm,
              borderWidth: 1,
              borderColor: on ? color.brand : color.hairlineStrong,
              backgroundColor: on ? color.brand : color.surface,
              opacity: disabled ? 0.35 : pressed ? 0.78 : 1,
            })}
          >
            <Txt variant="label" tone={on ? 'onDark' : 'muted'} numberOfLines={1}>
              {on ? `✓ ${option.label}` : option.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}
