import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
/* Imported first, and for its side effect: a demo tab clears what the app remembers before
   FirstRunProvider asks storage whether this person has been here before. */
import '@/state/demoMode';
import { SessionProvider } from '@/state/session';
import { ImportProvider } from '@/state/importFlow';
import { FirstRunProvider, useFirstRun } from '@/state/firstRun';
import { PantryProvider } from '@/state/pantry';
import { CoachProvider } from '@/state/coach';
import { BrandWordmark, WalletMark } from '@/ui/Brand';
import { color, space } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {
  /* Already hidden, or unavailable in this environment. Not worth failing a launch over. */
});

/**
 * The app shell.
 *
 * Three things happen here and nowhere else: the native splash is held until the app knows
 * whether this phone has been introduced to it, a branded splash plays over the first frame, and
 * everything below is wrapped in the one session that the whole flow shares.
 *
 * Screens draw their own headers (see `ui/TopBar`), so the native one stays off: a bar that has
 * to carry a progress indicator, a period summary and a one-handed back target is a layout, not
 * a title string.
 */
/**
 * The phone-shaped frame, and the desk it sits on.
 *
 * Every screen in here is laid out for a thumb: one column, a title, an action bar across the
 * bottom. Given a 1500px browser window that column stretches to fill it — a settings row a
 * metre wide with its chevron at the far edge, and a pool of empty grey where the content should
 * be. It does not read as a phone app being viewed on a desktop; it reads as a broken page.
 *
 * So on the web the app keeps a phone's width and sits centred on a slightly darker ground. The
 * bars pinned inside it (see ui/Screen) are positioned against this frame, not the window, so
 * they come along. On a phone — where the window already *is* this width — both styles collapse
 * to what was here before, and nothing changes.
 */
const PHONE_WIDTH = 480;

const PAGE =
  Platform.OS === 'web'
    ? ({ flex: 1, backgroundColor: color.sunken, alignItems: 'center' } as const)
    : ({ flex: 1, backgroundColor: color.canvas } as const);

const APP =
  Platform.OS === 'web'
    ? ({ flex: 1, width: '100%', maxWidth: PHONE_WIDTH, backgroundColor: color.canvas } as const)
    : ({ flex: 1 } as const);

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      {/* One copy of the first-run answer, above both of its readers: the gate below decides
          where a launch lands, and the last onboarding card is what marks it done. */}
      <FirstRunProvider>
        <SessionProvider>
          {/* The import flow's own state wraps the session rather than living inside it: an
              abandoned import must leave no trace in the analysis. */}
          <ImportProvider>
            <PantryProvider>
              <CoachProvider>
              <View style={PAGE}>
                <View style={APP}>
                  <StatusBar style="dark" />
                  <Gate />
                </View>
              </View>
              </CoachProvider>
            </PantryProvider>
          </ImportProvider>
        </SessionProvider>
      </FirstRunProvider>
    </SafeAreaProvider>
  );
}

/**
 * Decides where a launch lands, and covers the decision with the brand splash.
 *
 * Routing happens once `onboarded` is known. Until then the splash is on screen, so the user
 * never sees an empty tab bar flash before being redirected to the introduction.
 */
function Gate() {
  const { onboarded } = useFirstRun();
  const router = useRouter();
  const segments = useSegments();
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    if (onboarded === null) return;
    SplashScreen.hideAsync().catch(() => {});
  }, [onboarded]);

  useEffect(() => {
    if (onboarded === null || !splashDone) return;
    const atOnboarding = segments[0] === 'onboarding';
    /* The operator console is not the app. It has no first run, no stored state and nothing to
       introduce, and bouncing an admin URL to a three-card welcome would be absurd. */
    const atAdmin = segments[0] === 'admin';
    if (!onboarded && !atOnboarding && !atAdmin) router.replace('/onboarding');
  }, [onboarded, splashDone, segments, router]);

  return (
    <>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: color.canvas },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        {/* The import flow and the reference sheets arrive from the bottom: they are detours
            from wherever the user was, not steps forward on a path. */}
        <Stack.Screen name="import" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="privacy" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      </Stack>

      {!splashDone ? <BrandSplash onDone={() => setSplashDone(true)} ready={onboarded !== null} /> : null}
    </>
  );
}

/**
 * The branded splash.
 *
 * Held for a short beat after the app is ready, then faded. The beat is deliberate — a splash
 * that vanishes in 80ms registers as a flicker rather than as a brand — but it is the one part
 * of the launch this code controls, so it is kept to roughly the length of the mark's own
 * closing animation and no longer — the mark's flap takes 620ms plus a 120ms delay, so the
 * beat ends just after the motion it exists to show.
 *
 * This is the one place the product's full name appears during a launch. The introduction used
 * to print it again on its first card, so a cold start said the same sentence twice inside four
 * seconds; the name now lives here and nowhere else on the way in.
 */
const SPLASH_BEAT_MS = 1_120;
const SPLASH_FADE_MS = 260;

function BrandSplash({ onDone, ready }: { onDone: () => void; ready: boolean }) {
  const fade = useRef0();
  /** Whether the brand has had its beat. Starts counting on mount, not on readiness. */
  const [beatDone, setBeatDone] = useState(false);

  /*
    The beat runs *alongside* the launch work rather than after it.

    This timer used to start when `ready` flipped, so the splash lasted however long reading
    storage took, plus the full beat, plus the fade — the two costs stacked, and lengthening the
    beat to 1.5s lengthened every launch by exactly that. Started on mount, the beat is a floor
    rather than an addition: on a slow launch it has already elapsed by the time the app is
    ready and costs nothing, and on a fast one it still holds the mark long enough to read.
  */
  useEffect(() => {
    const timer = setTimeout(() => setBeatDone(true), SPLASH_BEAT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready || !beatDone) return;
    Animated.timing(fade, {
      toValue: 0,
      duration: SPLASH_FADE_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start(onDone);
  }, [ready, beatDone, fade, onDone]);

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: color.canvas,
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.xl,
        opacity: fade,
      }}
    >
      <WalletMark size={84} animate />
      <BrandWordmark />
    </Animated.View>
  );
}

/** A `useRef(new Animated.Value(1))` that satisfies the rules of hooks without a wrapper object. */
function useRef0() {
  const [value] = useState(() => new Animated.Value(1));
  return value;
}
