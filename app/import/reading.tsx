import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { router } from 'expo-router';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Notice } from '@/ui/Notice';
import { Num, Txt } from '@/ui/Text';
import { isLongCapture } from '@/native/images';
import { useImport } from '@/state/importFlow';
import { color, GUTTER, radius, space } from '@/theme/tokens';

/**
 * 읽는 중.
 *
 * It names the images it is working through rather than showing a bar that moves on a timer.
 * The app has a standing rule against invented progress — a bar that finishes before the work
 * does is a lie about the software — and this screen keeps it: the only thing animated is a
 * sweep over the thumbnail strip, which represents nothing and claims nothing.
 */
export default function ReadingRoute() {
  const { images, busy, error, extraction, run, reset } = useImport();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run();
  }, [run]);

  useEffect(() => {
    if (extraction) router.replace('/import/review');
  }, [extraction]);

  if (error) {
    return (
      <View style={{ flex: 1, padding: GUTTER, justifyContent: 'center', gap: space.lg }}>
        <Notice tone="alert" title="이미지를 읽지 못했어요" detail={error} />
        <Button
          label="다시 고르기"
          full
          onPress={() => {
            reset();
            router.back();
          }}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: GUTTER, gap: space.xl }}>
      <Sweep count={images.length} />

      <View style={{ alignItems: 'center', gap: space.sm }}>
        <Txt variant="title" center>
          내역을 읽고 있어요
        </Txt>
        <Num variant="callout" tone="muted" center>
          이미지 {images.length}장
          {images.some(isLongCapture) ? ' · 긴 캡처 포함' : ''}
        </Num>
      </View>

      <View style={{ gap: space.sm, alignSelf: 'stretch' }}>
        {images.slice(0, 4).map((image) => (
          <View key={image.uri} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Icon name="camera" size={16} tint={color.inkFaint} />
            <Txt variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
              {image.name}
            </Txt>
            <Num variant="caption" tone="faint">
              {image.width}×{image.height}
            </Num>
          </View>
        ))}
        {images.length > 4 ? (
          <Txt variant="caption" tone="faint">
            … 외 {images.length - 4}장
          </Txt>
        ) : null}
      </View>

      {busy ? (
        <Txt variant="caption" tone="faint" center accessibilityLiveRegion="polite">
          거래를 찾고, 겹치는 내역을 합치고, 합계를 맞춰보는 중입니다.
        </Txt>
      ) : null}
    </View>
  );
}

/**
 * A sweep across a row of placeholder cards.
 *
 * Decoration, and labelled as such by `accessibilityElementsHidden` — it encodes nothing about
 * how far along the work is, so a screen reader is told about the text instead.
 */
function Sweep({ count }: { count: number }) {
  const slide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(slide, { toValue: 1, duration: 1_400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [slide]);

  const cards = Math.min(Math.max(count, 2), 3);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: 'row', gap: space.md, height: 128 }}
    >
      {Array.from({ length: cards }).map((_, index) => (
        <View
          key={index}
          style={{
            width: 72,
            height: 112,
            borderRadius: radius.md,
            backgroundColor: color.surface,
            borderWidth: 1,
            borderColor: color.hairline,
            overflow: 'hidden',
            paddingTop: space.md,
            paddingHorizontal: space.sm,
            gap: 6,
            transform: [{ translateY: index === 1 ? -8 : 0 }],
          }}
        >
          {[0, 1, 2, 3, 4].map((line) => (
            <View
              key={line}
              style={{
                height: 5,
                borderRadius: 3,
                width: line % 3 === 2 ? '55%' : '100%',
                backgroundColor: color.sunken,
              }}
            />
          ))}
          <Animated.View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              height: 34,
              backgroundColor: color.pineSoft,
              opacity: 0.8,
              transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [-34, 112] }) }],
            }}
          />
        </View>
      ))}
    </View>
  );
}
