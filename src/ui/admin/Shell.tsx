import type { ReactNode } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { Num, Txt } from '@/ui/Text';
import { WalletMark } from '@/ui/Brand';
import { color, radius, space, TOUCH } from '@/theme/tokens';

/**
 * The console's frame.
 *
 * Same tokens as the phone app, different shape, and the difference is the point: the app is
 * one column read with a thumb, this is a desk tool read with a mouse and a wide screen. Using
 * the phone's layout on a 1400px monitor would waste the screen and make a dashboard scroll;
 * using a different palette would make it look like somebody else's product.
 *
 * Below 900px the rail becomes a row of tabs rather than disappearing behind a hamburger. Three
 * destinations fit across a tablet, and a menu that hides three items is a menu that exists to
 * look tidy.
 */

const NAV = [
  { path: '/admin', label: '대시보드', hint: '예산과 오늘' },
  { path: '/admin/runs', label: '실행 기록', hint: '턴 단위 추적' },
  { path: '/admin/config', label: '에이전트 설정', hint: '모델과 상한' },
] as const;

const WIDE = 900;

export function Shell({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const pathname = usePathname();

  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: color.canvas }}>
      <Rail wide={wide} pathname={pathname} />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: wide ? space.xxl : space.lg,
          paddingBottom: space.section,
          gap: space.xl,
          maxWidth: 1180,
          width: '100%',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: space.base,
            flexWrap: 'wrap',
          }}
        >
          <View style={{ gap: 2 }}>
            <Txt variant="display">{title}</Txt>
            {subtitle ? (
              <Txt variant="callout" tone="muted">
                {subtitle}
              </Txt>
            ) : null}
          </View>
          {action}
        </View>

        {children}
      </ScrollView>
    </View>
  );
}

function Rail({ wide, pathname }: { wide: boolean; pathname: string }) {
  return (
    <View
      style={{
        width: wide ? 248 : undefined,
        backgroundColor: color.surface,
        borderRightWidth: wide ? 1 : 0,
        borderBottomWidth: wide ? 0 : 1,
        borderColor: color.hairline,
        paddingVertical: wide ? space.xl : space.md,
        paddingHorizontal: wide ? space.lg : space.base,
        gap: wide ? space.xl : space.md,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <WalletMark size={26} />
        <View style={{ gap: 0 }}>
          <Txt variant="label">지갑 닫을 시간</Txt>
          <Txt variant="micro" tone="faint">
            운영 콘솔
          </Txt>
        </View>
      </View>

      <View style={{ flexDirection: wide ? 'column' : 'row', gap: space.xs, flexWrap: 'wrap' }}>
        {NAV.map((item) => {
          /* `/admin` would otherwise match every child route and light up all three. */
          const active = item.path === '/admin' ? pathname === '/admin' : pathname.startsWith(item.path);
          return (
            <Pressable
              key={item.path}
              accessibilityRole="link"
              accessibilityState={{ selected: active }}
              onPress={() => router.push(item.path)}
              style={({ pressed }) => ({
                minHeight: TOUCH,
                justifyContent: 'center',
                paddingHorizontal: space.md,
                paddingVertical: space.sm,
                borderRadius: radius.md,
                backgroundColor: active ? color.brandSoft : pressed ? color.sunken : 'transparent',
              })}
            >
              <Txt variant="bodyStrong" tone={active ? 'brand' : 'ink'}>
                {item.label}
              </Txt>
              {wide ? (
                <Txt variant="micro" tone="faint">
                  {item.hint}
                </Txt>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {wide ? (
        <Txt variant="micro" tone="faint" style={{ marginTop: 'auto' }}>
          이 콘솔은 서버만 봅니다. 거래내역은 서버에 없습니다.
        </Txt>
      ) : null}
    </View>
  );
}

/**
 * A figure with its label, for the row of numbers at the top of a page.
 *
 * `tone` is reserved for figures where a value is actually good or bad — spend against a
 * ceiling, an error count. A neutral figure stays ink, because colouring everything is the same
 * as colouring nothing.
 */
export function Stat({
  label,
  value,
  hint,
  tone = 'ink',
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'ink' | 'pine' | 'clay' | 'brand';
}) {
  return (
    <View
      style={{
        flex: 1,
        minWidth: 168,
        backgroundColor: color.surface,
        borderRadius: radius.lg,
        padding: space.lg,
        gap: space.xs,
      }}
    >
      <Txt variant="micro" tone="faint">
        {label}
      </Txt>
      <Num variant="figure" tone={tone} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Num>
      {hint ? (
        <Num variant="caption" tone="muted">
          {hint}
        </Num>
      ) : null}
    </View>
  );
}

export function StatRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>{children}</View>;
}

/** A titled block on the canvas. Same idea as the report's `Section`. */
export function Block({ title, trailing, children }: { title: string; trailing?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
        <Txt variant="heading" style={{ flexShrink: 1 }}>
          {title}
        </Txt>
        {trailing}
      </View>
      {children}
    </View>
  );
}

/** The white surface a table or list sits on. */
export function Surface({ children, padded = true }: { children: ReactNode; padded?: boolean }) {
  return (
    <View
      style={{
        backgroundColor: color.surface,
        borderRadius: radius.lg,
        overflow: 'hidden',
        ...(padded ? { padding: space.lg } : {}),
      }}
    >
      {children}
    </View>
  );
}
