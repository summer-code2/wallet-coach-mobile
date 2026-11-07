import { useState, type ReactNode } from 'react';
import { LayoutAnimation, Platform, Pressable, UIManager, View } from 'react-native';
import { Num, Txt } from '@/ui/Text';
import { color, radius, space, TOUCH } from '@/theme/tokens';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

/**
 * Detail that has to be reachable but must not be the page.
 *
 * Every raw-row list in this app lives behind one of these — the transaction table, the skipped
 * rows, the full consultation transcript. They are the evidence for the figures above them, and
 * a user who wants to check a number has to be able to; they are also what the previous version
 * put first, and reading eighty rows of 가맹점명 is not what anyone opened the app for.
 *
 * The count is in the summary line on purpose: "거래내역 자세히 보기 · 58건" tells the user
 * whether opening it is worth a tap.
 */
export function Disclosure({
  summary,
  count,
  children,
  initiallyOpen = false,
}: {
  summary: string;
  count?: number;
  children: ReactNode;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);

  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: color.hairline,
        borderRadius: radius.md,
        backgroundColor: color.surface,
        overflow: 'hidden',
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => {
          LayoutAnimation.configureNext(LayoutAnimation.create(160, 'easeInEaseOut', 'opacity'));
          setOpen((value) => !value);
        }}
        style={({ pressed }) => ({
          minHeight: TOUCH,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          paddingHorizontal: space.base,
          paddingVertical: space.md,
          backgroundColor: pressed ? color.sunken : 'transparent',
        })}
      >
        <Txt variant="bodyStrong" style={{ flex: 1 }}>
          {summary}
        </Txt>
        {count !== undefined ? (
          <Num variant="caption" tone="faint">
            {count.toLocaleString('ko-KR')}건
          </Num>
        ) : null}
        <Txt variant="caption" tone="faint">
          {open ? '접기 ▴' : '열기 ▾'}
        </Txt>
      </Pressable>

      {open ? (
        <View style={{ borderTopWidth: 1, borderTopColor: color.hairline, padding: space.base }}>{children}</View>
      ) : null}
    </View>
  );
}
