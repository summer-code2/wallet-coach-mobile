import type { ComponentRef, ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Txt } from '@/ui/Text';
import { color, GUTTER, lift, space } from '@/theme/tokens';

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
            paddingHorizontal: GUTTER,
            paddingTop: space.base,
            paddingBottom: barHeight + space.lg,
            gap: space.md,
          }}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1, paddingHorizontal: GUTTER, paddingTop: space.base, paddingBottom: barHeight }}>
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
              paddingHorizontal: GUTTER,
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

/**
 * A tab's page: a large title, the content under it, and an optional floating action.
 *
 * The three tabs each built this by hand. They drifted, the way hand-built scaffolding does —
 * the same large title at three different distances from the status bar, one screen padding its
 * scroll for a floating button by adding the home indicator inset a second time, and a gutter
 * that agreed with the other tabs but not with the modal screens the tabs push. None of that is
 * a decision anybody made; it is three copies of one layout, edited on three different days.
 *
 * This is deliberately *not* `Screen` with a title prop. A tab page and a pushed screen differ
 * in the one thing that matters to their frames: a pushed screen has a `TopBar` with a back
 * target and sits above its own safe area, while a tab page owns the status bar and sits above a
 * tab bar that has already cleared the home indicator. Folding them together is how the double
 * inset got in.
 */
export function TabPage({
  title,
  trailing,
  action,
  children,
}: {
  title: string;
  /** Aligned with the title — the brand mark on 홈, nothing on the others. */
  trailing?: ReactNode;
  /** Floats over the content, just above the tab bar. */
  action?: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View style={{ flex: 1, backgroundColor: color.canvas }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + space.md,
          paddingHorizontal: GUTTER,
          /* `bottom: 0` is the top of the tab bar inside a tab screen, and the bar has already
             cleared the home indicator — so the only thing to clear here is the action itself. */
          paddingBottom: action ? 96 : space.section,
          gap: space.xl,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 }}>
          <Txt variant="display">{title}</Txt>
          {trailing}
        </View>

        {children}
      </ScrollView>

      {action ? (
        <View style={[{ position: 'absolute', left: GUTTER, right: GUTTER, bottom: space.md }, lift]}>{action}</View>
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
