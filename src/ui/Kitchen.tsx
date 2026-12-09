import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Pressable, View, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Txt } from '@/ui/Text';
import { Icon, type IconName } from '@/ui/Icon';
import { dBadge, type Freshness } from '@/domain/pantry';
import { color, lift, radius, rest, space, TOUCH } from '@/theme/tokens';

/**
 * The 냉장고 tab's building blocks.
 *
 * Kept beside the app's kit rather than inside it: the freshness colours below are a second
 * categorical scale, and they mean "how soon to eat this" only on these screens. Elsewhere pine
 * means money and clay means caution, and that is not diluted here — expired borrows clay
 * (it *is* a caution), the rest are their own hues.
 */

export const FRESH: Record<Freshness, { fg: string; bg: string; label: string }> = {
  expired: { fg: color.clay, bg: color.claySoft, label: '기한 지남' },
  soon: { fg: '#A35A00', bg: '#FFF1DC', label: '임박' },
  ok: { fg: '#0B7A55', bg: '#E2F5EC', label: '여유' },
  none: { fg: color.inkMuted, bg: color.sunken, label: '기한 없음' },
};

const tap = () => void Haptics.selectionAsync().catch(() => undefined);

/** A rounded square holding a food emoji, tinted by how urgent the food is. */
export function FoodTile({ emoji, tone = 'none', size = 48 }: { emoji: string; tone?: Freshness; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.32,
        backgroundColor: FRESH[tone].bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Txt style={{ fontSize: size * 0.5, lineHeight: size * 0.62 }}>{emoji}</Txt>
    </View>
  );
}

/** D-3 / D-DAY / D+2 pill. */
export function DBadge({ expires, today, tone }: { expires: string | null; today: string; tone: Freshness }) {
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: FRESH[tone].bg }}>
      <Txt variant="label" style={{ color: FRESH[tone].fg, fontWeight: '800' }}>
        {dBadge(expires, today)}
      </Txt>
    </View>
  );
}

/** A small tag: "다 먹음", "김치찌개", "AI". */
export function Tag({ label, fg = color.inkMuted, bg = color.sunken }: { label: string; fg?: string; bg?: string }) {
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: bg, alignSelf: 'flex-start' }}>
      <Txt variant="micro" style={{ color: fg, letterSpacing: 0 }}>
        {label}
      </Txt>
    </View>
  );
}

/** White rounded card on the grey ground. */
export function Card({ children, style, onPress }: { children: ReactNode; style?: ViewStyle; onPress?: () => void }) {
  const base: ViewStyle = { backgroundColor: color.surface, borderRadius: radius.lg, padding: space.base };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [base, style, { transform: [{ scale: pressed ? 0.985 : 1 }], opacity: pressed ? 0.92 : 1 }]}
    >
      {children}
    </Pressable>
  );
}

/** The 냉장고 · 레시피 · 장보기 switch — a pill track with a white thumb, iOS-style. */
export function SegmentTabs<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; badge?: number }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: '#E4E8EE', borderRadius: radius.md, padding: 4, gap: 4 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (!on) tap();
              onChange(o.value);
            }}
            style={[
              {
                flex: 1,
                minHeight: 40,
                borderRadius: radius.sm,
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
                gap: 6,
                backgroundColor: on ? color.surface : 'transparent',
              },
              on ? rest : null,
            ]}
          >
            <Txt variant="bodyStrong" tone={on ? 'ink' : 'muted'}>
              {o.label}
            </Txt>
            {o.badge ? (
              <View style={{ minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: on ? color.brand : color.inkFaint, alignItems: 'center', justifyContent: 'center' }}>
                <Txt variant="micro" tone="onDark" style={{ letterSpacing: 0 }}>
                  {o.badge}
                </Txt>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** A round "+" button floating above the tab bar. */
export function Fab({ onPress, label }: { onPress: () => void; label: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        {
          position: 'absolute',
          right: space.lg,
          bottom: space.lg,
          height: 56,
          paddingHorizontal: space.lg,
          borderRadius: 28,
          backgroundColor: color.brand,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          transform: [{ scale: pressed ? 0.96 : 1 }],
        },
        lift,
      ]}
    >
      <Icon name="plus" tint={color.onDark} strokeWidth={2.4} size={22} />
      <Txt variant="bodyStrong" tone="onDark">
        {label}
      </Txt>
    </Pressable>
  );
}

/** − value + with 44pt targets. */
export function Stepper({
  value,
  onMinus,
  onPlus,
  minusDisabled,
}: {
  value: string;
  onMinus: () => void;
  onPlus: () => void;
  minusDisabled?: boolean;
}) {
  const btn = (name: IconName | 'minus', onPress: () => void, disabled?: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name === 'plus' ? '늘리기' : '줄이기'}
      disabled={disabled}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        width: TOUCH,
        height: TOUCH,
        borderRadius: radius.md,
        backgroundColor: pressed ? color.hairlineStrong : color.surface,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.35 : 1,
      })}
    >
      {name === 'minus' ? (
        <View style={{ width: 14, height: 2.2, borderRadius: 2, backgroundColor: color.ink }} />
      ) : (
        <Icon name="plus" size={18} strokeWidth={2.2} />
      )}
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: color.sunken, borderRadius: radius.md + 2, padding: 3 }}>
      {btn('minus', onMinus, minusDisabled)}
      <Txt variant="heading" center style={{ flex: 1, minWidth: 64 }}>
        {value}
      </Txt>
      {btn('plus', onPlus)}
    </View>
  );
}

/** A big tappable action with an emoji and a word — 하나 먹음 · 다 먹음 · 버렸어요. */
export function ActionTile({
  emoji,
  label,
  onPress,
  tone = 'default',
}: {
  emoji: string;
  label: string;
  onPress: () => void;
  tone?: 'default' | 'primary' | 'danger';
}) {
  const bg = tone === 'primary' ? color.brandSoft : tone === 'danger' ? color.claySoft : color.surface;
  const fg = tone === 'primary' ? color.brand : tone === 'danger' ? color.clay : color.ink;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 72,
        borderRadius: radius.lg,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <Txt style={{ fontSize: 22, lineHeight: 28 }}>{emoji}</Txt>
      <Txt variant="label" style={{ color: fg }}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** A round check for the shopping list — drawn only; the row around it is the control. */
export function CheckMark({ on }: { on: boolean }) {
  return (
    <View
      style={{
        width: 28,
        height: 28,
        borderRadius: 14,
        borderWidth: on ? 0 : 2,
        borderColor: color.hairlineStrong,
        backgroundColor: on ? color.brand : color.surface,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {on ? <Icon name="check" size={16} tint={color.onDark} strokeWidth={2.6} /> : null}
    </View>
  );
}

/** The dark pill at the bottom: what just happened, and a way to take it back. */
export function Toast({
  message,
  actionLabel,
  onAction,
  onHide,
}: {
  message: string | null;
  actionLabel?: string;
  onAction?: () => void;
  onHide: () => void;
}) {
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!message) return;
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    const timer = setTimeout(onHide, 4200);
    return () => clearTimeout(timer);
  }, [message, fade, onHide]);
  if (!message) return null;
  return (
    <Animated.View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: space.lg,
        right: space.lg,
        bottom: 92,
        opacity: fade,
        transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
      }}
    >
      <View
        style={[
          {
            backgroundColor: '#20262F',
            borderRadius: radius.md,
            paddingVertical: space.md,
            paddingHorizontal: space.base,
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.md,
          },
          lift,
        ]}
      >
        <Txt variant="callout" tone="onDark" style={{ flex: 1 }}>
          {message}
        </Txt>
        {actionLabel && onAction ? (
          <Pressable accessibilityRole="button" hitSlop={10} onPress={onAction}>
            <Txt variant="bodyStrong" style={{ color: '#7FB2FF' }}>
              {actionLabel}
            </Txt>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}

/** Section header inside a tab: a bold title, an optional count and a right-side link. */
export function SectionHead({ title, count, right }: { title: string; count?: number; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: -space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
        <Txt variant="heading">{title}</Txt>
        {count !== undefined ? (
          <Txt variant="bodyStrong" tone="faint">
            {count}
          </Txt>
        ) : null}
      </View>
      {right}
    </View>
  );
}
