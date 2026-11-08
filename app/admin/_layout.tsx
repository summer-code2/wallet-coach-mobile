import { Stack } from 'expo-router';
import { color } from '@/theme/tokens';

/**
 * The operator console.
 *
 * It lives in the same Expo project as the app rather than in a separate web build, and that is
 * a deliberate choice rather than a shortcut: the console has to look like the product, and the
 * most reliable way to keep two surfaces on one design system is to have them import the same
 * one. `src/theme/tokens` and `src/ui/*` are shared verbatim; only the layout differs, because
 * a desk tool and a phone app are read differently.
 *
 * It draws its own chrome (see `ui/admin/Shell`), so the native header stays off.
 */
export default function AdminLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: color.canvas },
        animation: 'fade',
      }}
    />
  );
}
