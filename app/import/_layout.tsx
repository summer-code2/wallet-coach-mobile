import { Stack } from 'expo-router';
import { color } from '@/theme/tokens';

/**
 * The import flow, as its own stack inside a modal.
 *
 * Card company → how to get it out → pick → read → check → done. It is presented over the tabs
 * rather than inside them so there is no way to wander off into 기록 with half a statement
 * loaded, and so the whole sequence can be dismissed in one gesture if the user changes
 * their mind.
 */
export default function ImportLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: color.canvas },
        animation: 'slide_from_right',
      }}
    >
      {/* Reading cannot be backed into: it is a transition, not a destination. */}
      <Stack.Screen name="reading" options={{ gestureEnabled: false, animation: 'fade' }} />
    </Stack>
  );
}
