import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '@/ui/Icon';
import { color, type } from '@/theme/tokens';

/** Room for the icon, its label and the padding around them, before the home indicator. */
const BAR_CONTENT = 62;

/**
 * Five tabs: where you are, how the month is going, what is in the fridge, what you have done, and who you are.
 *
 * Uploading, analysing and being coached are not here on purpose. They are *work* — a sequence
 * with a beginning and an end — and putting a sequence behind a tab invites the user to leave it
 * halfway. They run as a full-screen modal flow and return here when finished, which is how
 * every banking app on the phone already behaves.
 */
export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.ink,
        tabBarInactiveTintColor: color.inkFaint,
        /*
          No fixed height: content plus whatever the bottom inset is.

          It was pinned to 84, which is 50 plus the 34pt home indicator — correct on exactly the
          phone it was measured on. On a phone without an indicator the bar stood 34pt taller
          than it needed to, and on a taller indicator the labels sat inside it. Leaving
          it to React Navigation's default did not work either: its 49pt minus this bar's own top
          padding left the label no height at all, and five tabs stood there as unnamed icons.
        */
        tabBarStyle: {
          backgroundColor: color.canvas,
          borderTopColor: color.hairline,
          borderTopWidth: 1,
          paddingTop: 6,
          height: BAR_CONTENT + insets.bottom,
        },
        tabBarLabelStyle: { ...type.micro, letterSpacing: 0, marginTop: 2 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: '홈', tabBarIcon: tabIcon('home') }} />
      <Tabs.Screen name="coach" options={{ title: '코치', tabBarIcon: tabIcon('target') }} />
      <Tabs.Screen name="fridge" options={{ title: '냉장고', tabBarIcon: tabIcon('fridge') }} />
      <Tabs.Screen name="history" options={{ title: '기록', tabBarIcon: tabIcon('history') }} />
      <Tabs.Screen name="me" options={{ title: '내 정보', tabBarIcon: tabIcon('person') }} />
      {/* The consultation lives inside the tabs, unlisted, so the bar — 냉장고 included — stays
          in reach while the coaches talk. Its own button is hidden rather than given `href: null`:
          on the web a null href sent every visit to /consult straight back to 홈. */}
      <Tabs.Screen name="consult" options={{ title: '상담', tabBarItemStyle: { display: 'none' } }} />
    </Tabs>
  );
}

/** Thicker stroke when selected: weight, not only colour, marks the current tab. */
const tabIcon =
  (name: IconName) =>
  ({ color: tint, focused }: { color: ColorValue; focused: boolean }) => (
    <Icon name={name} size={24} tint={typeof tint === 'string' ? tint : color.inkFaint} strokeWidth={focused ? 2.2 : 1.7} />
  );
