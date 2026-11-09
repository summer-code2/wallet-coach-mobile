import type { ReactNode } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';
import { Icon, type IconName } from '@/ui/Icon';
import { Num, Txt } from '@/ui/Text';
import { color, radius, space, TOUCH } from '@/theme/tokens';

/**
 * The grouped inset list — the iOS idiom this app was missing.
 *
 * Most of the secondary screens here are a set of related rows: what the app is holding, which
 * card company you used, what you can delete. Drawing each of those as its own bordered panel
 * made them read as separate decisions rather than as one list, and nothing about it looked
 * native. A group is one rounded surface, rows are separated by an inset hairline, and the
 * group's label sits outside it in small caps.
 */

export function ListGroup({
  label,
  footnote,
  children,
  style,
}: {
  label?: string;
  footnote?: string;
  children: ReactNode;
  style?: ViewStyle;
}) {
  const rows = Array.isArray(children) ? children.filter(Boolean) : [children];

  return (
    <View style={[{ gap: space.sm }, style]}>
      {label ? (
        <Txt variant="micro" tone="faint" style={{ paddingHorizontal: space.xs }}>
          {label}
        </Txt>
      ) : null}

      {/*
        Borderless, like `Panel`.

        A group used to draw a hairline around itself. On the grey ground that line is drawing a
        boundary the lightness step has already drawn — so a screen with three groups carried
        three redundant outlines, and 홈 and 내 정보 read as a stack of framed boxes while every
        `Panel` beside them read as a surface. One of the two had to be wrong; the token file
        says which, and it says it about this exact case.
      */}
      <View
        style={{
          backgroundColor: color.surface,
          borderRadius: radius.lg,
          overflow: 'hidden',
        }}
      >
        {rows.map((row, index) => (
          <View key={index}>
            {index > 0 ? (
              <View style={{ height: 1, backgroundColor: color.hairline, marginLeft: space.base }} />
            ) : null}
            {row}
          </View>
        ))}
      </View>

      {footnote ? (
        <Txt variant="caption" tone="faint" style={{ paddingHorizontal: space.xs }}>
          {footnote}
        </Txt>
      ) : null}
    </View>
  );
}

/**
 * One row.
 *
 * `onPress` turns it into a navigation row with a chevron; without it the row is a statement of
 * fact. The distinction matters — a chevron on something that does not move is the fastest way
 * to make an interface feel broken.
 */
export function Row({
  icon,
  iconTint,
  title,
  detail,
  value,
  valueTone = 'muted',
  onPress,
  trailing,
  destructive,
  disabled,
  titleLines = 2,
}: {
  icon?: IconName;
  iconTint?: string;
  title: string;
  detail?: string;
  value?: string;
  valueTone?: 'muted' | 'ink' | 'pine' | 'clay';
  onPress?: () => void;
  trailing?: ReactNode;
  destructive?: boolean;
  disabled?: boolean;
  /** How many lines the title may take before it is clipped. Instructions need more than a
      merchant name does, so the row that carries them says so. */
  titleLines?: number;
}) {
  const body = (
    <View
      style={{
        minHeight: TOUCH + 8,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingHorizontal: space.base,
        paddingVertical: space.md,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      {icon ? (
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: radius.sm,
            backgroundColor: destructive ? color.claySoft : color.pineSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={icon} size={17} tint={iconTint ?? (destructive ? color.clay : color.pine)} />
        </View>
      ) : null}

      <View style={{ flex: 1, gap: 1 }}>
        <Txt variant="body" tone={destructive ? 'clay' : 'ink'} numberOfLines={titleLines}>
          {title}
        </Txt>
        {detail ? (
          <Txt variant="caption" tone="muted">
            {detail}
          </Txt>
        ) : null}
      </View>

      {value ? (
        <Num variant="callout" tone={valueTone}>
          {value}
        </Num>
      ) : null}
      {trailing}
      {onPress && !disabled ? <Icon name="chevronRight" size={16} tint={color.inkFaint} strokeWidth={2} /> : null}
    </View>
  );

  if (!onPress || disabled) return body;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({ backgroundColor: pressed ? color.sunken : 'transparent' })}
    >
      {body}
    </Pressable>
  );
}
