import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/ui/Icon';
import { Num, Txt } from '@/ui/Text';
import { color, GUTTER, radius, space, TOUCH } from '@/theme/tokens';

/**
 * The top of every screen: where you are, how to get back, and how far along you are.
 *
 * The web build drew a four-item rail with the full Korean name of every step. Four of those do
 * not fit on a 390pt line, and the version that scrolled sideways meant the user could not see
 * the whole progression at once — which is the only thing a progress indicator is for. So the
 * names are gone from the rail and only the current one is written out, in full, as the screen's
 * own name. The dots say how many steps there are and which this is.
 *
 * The dots are not a promise about the route. The consultation can send the strategist back and
 * the user can walk from the report to 정리하기 and return, so this reports position, not a
 * track — and it is `aria-hidden` to a screen reader, which is told the step in words instead.
 */

/**
 * The three steps that follow a successful import.
 *
 * Getting the statement in used to be step one of four. It is now a modal flow of its own with
 * its own back-stack, so counting it here would show a progress rail that never reaches its
 * first mark — the user arrives at 분석 having already finished something the rail still shows
 * as pending.
 */
export const STEPS = ['분석', '상담', '리포트'] as const;

export function TopBar({
  title,
  step,
  onBack,
  right,
  meta,
}: {
  title: string;
  /** Index into STEPS, or undefined on a screen that sits outside the flow. */
  step?: number;
  onBack?: () => void;
  right?: React.ReactNode;
  /** Where the figures came from — kept in view once there is a file to describe. */
  meta?: string;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={{
        paddingTop: insets.top + space.sm,
        /* The same gutter the content below uses, so a screen's title sits on the same vertical
           line as its first paragraph instead of 4pt inside it. */
        paddingHorizontal: GUTTER,
        paddingBottom: space.md,
        backgroundColor: color.canvas,
        borderBottomWidth: 1,
        borderBottomColor: color.hairline,
        gap: space.sm,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: TOUCH }}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="뒤로"
            onPress={onBack}
            hitSlop={8}
            style={({ pressed }) => ({
              width: 36,
              height: 36,
              marginLeft: -8,
              borderRadius: radius.pill,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? color.sunken : 'transparent',
            })}
          >
            {/* The icon set, not a ‹ character. The glyph's size and weight came from whatever
                font the OS resolved for it, so the back arrow was the one control in the app
                that did not match the chevrons two rows below it. */}
            <Icon name="chevronLeft" size={22} tint={color.inkMuted} strokeWidth={2.2} />
          </Pressable>
        ) : null}

        <View style={{ flex: 1, gap: 1 }}>
          <Txt variant="title" numberOfLines={1}>
            {title}
          </Txt>
          {meta ? (
            <Num variant="caption" tone="faint" numberOfLines={1}>
              {meta}
            </Num>
          ) : null}
        </View>

        {right}
      </View>

      {step !== undefined ? (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={'진행 단계 ' + (step + 1) + ' / ' + STEPS.length + ' · ' + STEPS[step]}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}
        >
          {STEPS.map((name, index) => {
            const done = index < step;
            const now = index === step;
            return (
              <View
                key={name}
                style={{
                  height: 3,
                  flex: now ? 2.2 : 1,
                  borderRadius: radius.pill,
                  backgroundColor: now ? color.ink : done ? color.pineDim : color.hairlineStrong,
                }}
              />
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
