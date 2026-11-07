import type { ComponentRef, ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, lift, space } from '@/theme/tokens';

/**
 * Every screen's frame: safe areas, keyboard, scroll, and the thumb-zone action bar.
 *
 * The action bar is the whole reason this exists. On the web the primary button sat at the bottom
 * of a long column and the user scrolled to it; on a phone held in one hand the bottom of the
 * *screen* is the only place a thumb reaches, so the action is pinned there and the scroll area is
 * padded by the bar's height so nothing ever ends up hidden behind it.
 *
 * `insets.bottom` is added rather than assumed: the bar has to clear the home indicator on a
 * notched phone and must not float 34pt above the edge on one without.
 */

/** The imperative handle of the scroll view, for screens that need to scroll to the end. */
export type ScrollHandle = ComponentRef<typeof ScrollView>;

export function Screen({
  children,
  action,
  scroll = true,
  onScrollRef,
}: {
  children: ReactNode;
  /** Pinned to the bottom, above the home indicator. */
  action?: ReactNode;
  scroll?: boolean;
  onScrollRef?: (node: ScrollHandle | null) => void;
}) {
  const insets = useSafeAreaInsets();
  /* 76 clears a single-line button plus its padding; a two-line label grows the bar, and the
     bottom inset below keeps the last row of content above whatever height it ends up being. */
  const barHeight = action ? 76 + insets.bottom : insets.bottom;

  return (
    <View style={{ flex: 1 }}>
      {scroll ? (
        <ScrollView
          ref={onScrollRef}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: space.base,
            paddingTop: space.base,
            paddingBottom: barHeight + space.lg,
            gap: space.md,
          }}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1, paddingHorizontal: space.base, paddingTop: space.base, paddingBottom: barHeight }}>
          {children}
        </View>
      )}

      {action ? (
        <View
          style={[
            {
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              paddingHorizontal: space.base,
              paddingTop: space.md,
              paddingBottom: insets.bottom + space.md,
              backgroundColor: color.canvas,
              borderTopWidth: 1,
              borderTopColor: color.hairline,
            },
            lift,
          ]}
        >
          {action}
        </View>
      ) : null}
    </View>
  );
}

/** Wraps a screen whose content includes a text field, so the keyboard never covers it. */
export function KeyboardScreen({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {children}
    </KeyboardAvoidingView>
  );
}
