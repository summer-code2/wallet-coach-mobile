import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { Txt } from '@/ui/Text';
import { color, space } from '@/theme/tokens';

/**
 * The brand mark: a wallet closing.
 *
 * The product's name is a sentence — 줄줄 새는 내 지갑, 이제 그만 닫을 시간 — which is too long
 * for a home screen label and far too long for a nav bar. So the mark carries the idea and the
 * name appears in full exactly twice: on the splash and on the first onboarding card.
 *
 * The flap animates shut once on launch. One short, purposeful motion rather than a logo that
 * pulses forever: the second kind reads as a loading state and makes a fast launch feel slow.
 */

export function WalletMark({ size = 72, animate = false }: { size?: number; animate?: boolean }) {
  const close = useRef(new Animated.Value(animate ? 0 : 1)).current;

  useEffect(() => {
    if (!animate) return;
    Animated.timing(close, {
      toValue: 1,
      duration: 620,
      delay: 120,
      easing: Easing.bezier(0.2, 0.9, 0.2, 1),
      useNativeDriver: true,
    }).start();
  }, [animate, close]);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
        {/* Body */}
        <Rect x={8} y={20} width={48} height={34} rx={9} fill={color.pine} />
        {/* Clasp */}
        <Rect x={40} y={33} width={13} height={8} rx={4} fill={color.canvas} opacity={0.92} />
      </Svg>

      {/* The flap, drawn over the body so it can rotate down onto it. */}
      <Animated.View
        style={{
          position: 'absolute',
          top: size * 0.07,
          width: size,
          height: size,
          alignItems: 'center',
          transform: [
            { translateY: -size * 0.16 },
            { rotateX: close.interpolate({ inputRange: [0, 1], outputRange: ['-72deg', '0deg'] }) },
            { translateY: size * 0.16 },
          ],
        }}
      >
        <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
          <Path d="M8 29a9 9 0 0 1 9-9h30a9 9 0 0 1 9 9v3H8v-3Z" fill={color.pineDim} />
          <Path d="M8 32h48" stroke={color.canvas} strokeOpacity={0.25} strokeWidth={1.4} />
        </Svg>
      </Animated.View>
    </View>
  );
}

/** The full product name, set as two lines so the emphasis lands on the second. */
export function BrandWordmark({ tone = 'ink' }: { tone?: 'ink' | 'onDark' }) {
  return (
    <View style={{ gap: space.xs, alignItems: 'center' }}>
      <Txt variant="body" tone={tone === 'onDark' ? 'onDark' : 'muted'} center>
        줄줄 새는 내 지갑,
      </Txt>
      <Txt variant="title" tone={tone} center>
        이제 그만 닫을 시간
      </Txt>
    </View>
  );
}
