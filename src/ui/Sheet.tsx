import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Txt } from '@/ui/Text';
import { color, lift, radius, space, TOUCH } from '@/theme/tokens';

/**
 * A bottom sheet, built on RN's own Modal and Animated.
 *
 * Deliberately not a gesture library: the only interactions it needs are "appear", "tap outside
 * to dismiss" and "scroll a list inside", and pulling in reanimated plus gesture-handler for
 * that would add two native dependencies to a project whose point is that it builds and runs.
 *
 * Used for every choice that would otherwise be a `<select>`: which category a merchant is,
 * which column holds the date. A picker wheel hides its options; this shows all of them at thumb
 * height with the current one marked.
 */
export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const slide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(slide, { toValue: open ? 1 : 0, duration: open ? 190 : 130, useNativeDriver: true }).start();
  }, [open, slide]);

  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={{ flex: 1, justifyContent: 'flex-end', opacity: slide }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="닫기"
          onPress={onClose}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(27,26,23,0.38)' }}
        />
        <Animated.View
          style={[
            {
              backgroundColor: color.canvas,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              paddingTop: space.sm,
              paddingBottom: insets.bottom + space.base,
              maxHeight: '82%',
              transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }],
            },
            lift,
          ]}
        >
          {/* Grab handle: a visual affordance that this came from the bottom, not a control. */}
          <View
            style={{
              alignSelf: 'center',
              width: 38,
              height: 4,
              borderRadius: radius.pill,
              backgroundColor: color.hairlineStrong,
              marginBottom: space.md,
            }}
          />

          <View style={{ paddingHorizontal: space.base, gap: 2, marginBottom: space.md }}>
            <Txt variant="title">{title}</Txt>
            {subtitle ? (
              <Txt variant="caption" tone="muted">
                {subtitle}
              </Txt>
            ) : null}
          </View>

          <ScrollView
            contentContainerStyle={{ paddingHorizontal: space.base, paddingBottom: space.base, gap: space.sm }}
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

/** One option inside a sheet. Full-width, 44pt, current choice marked with a glyph. */
export function SheetOption({
  label,
  detail,
  selected,
  onPress,
}: {
  label: string;
  detail?: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: TOUCH + 6,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingHorizontal: space.base,
        paddingVertical: space.md,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: selected ? color.ink : color.hairline,
        backgroundColor: pressed ? color.sunken : color.surface,
      })}
    >
      <View style={{ flex: 1, gap: 1 }}>
        <Txt variant="bodyStrong">{label}</Txt>
        {detail ? (
          <Txt variant="caption" tone="muted">
            {detail}
          </Txt>
        ) : null}
      </View>
      <Txt variant="bodyStrong" tone={selected ? 'ink' : 'faint'}>
        {selected ? '✓' : ''}
      </Txt>
    </Pressable>
  );
}
