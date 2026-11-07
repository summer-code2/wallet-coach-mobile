import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider } from '@/state/session';
import { color } from '@/theme/tokens';

/**
 * The app shell.
 *
 * Every screen draws its own top bar (see ui/TopBar), so the native header is off: a bar that has
 * to carry a progress indicator, a period summary and a one-handed back target is a layout, not a
 * title string, and fighting the platform header to produce it costs more than owning it.
 *
 * The session provider sits above the navigator rather than inside a screen, because the analysis
 * has to survive moving between 분석, 정리하기, 상담 and 리포트 — the user walks back and forth
 * between those four constantly, and re-deriving the summary on each visit would both flicker and
 * discard the consultation.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <View style={{ flex: 1, backgroundColor: color.paper }}>
          {/* Dark glyphs: the paper ground is light on every screen and does not change. */}
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: color.paper },
              animation: 'slide_from_right',
            }}
          >
            {/* Reference material and data controls arrive from the bottom — they are detours,
                not steps, and the sheet presentation is what says so. */}
            <Stack.Screen name="sources" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="privacy" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
          </Stack>
        </View>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
