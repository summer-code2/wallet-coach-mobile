import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { Icon, type IconName } from '@/ui/Icon';
import { color, type } from '@/theme/tokens';

/**
 * Three tabs: where you are, what you have done, and who you are.
 *
 * Uploading, analysing and being coached are not here on purpose. They are *work* — a sequence
 * with a beginning and an end — and putting a sequence behind a tab invites the user to leave it
 * halfway. They run as a full-screen modal flow and return here when finished, which is how
 * every banking app on the phone already behaves.
 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.ink,
        tabBarInactiveTintColor: color.inkFaint,
        /*
          No fixed height.

          It was pinned to 84, which is 50 plus the 34pt home indicator — correct on exactly the
          phone it was measured on. On a phone without an indicator the bar stood 34pt taller
          than it needed to, and on a taller indicator the labels sat inside it. React
          Navigation already computes bar height from the bottom inset; the job here is to say
          what it looks like, not how tall it is.
        */
        tabBarStyle: {
          backgroundColor: color.canvas,
          borderTopColor: color.hairline,
          borderTopWidth: 1,
          paddingTop: 8,
        },
        tabBarLabelStyle: { ...type.micro, letterSpacing: 0, marginTop: 2 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: '홈', tabBarIcon: tabIcon('home') }} />
      <Tabs.Screen name="history" options={{ title: '기록', tabBarIcon: tabIcon('history') }} />
      <Tabs.Screen name="me" options={{ title: '내 정보', tabBarIcon: tabIcon('person') }} />
    </Tabs>
  );
}

/** Thicker stroke when selected: weight, not only colour, marks the current tab. */
const tabIcon =
  (name: IconName) =>
  ({ color: tint, focused }: { color: ColorValue; focused: boolean }) => (
    <Icon name={name} size={24} tint={typeof tint === 'string' ? tint : color.inkFaint} strokeWidth={focused ? 2.2 : 1.7} />
  );
