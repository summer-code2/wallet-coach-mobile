import { useRef, useState, type ComponentRef } from 'react';
import {
  ScrollView,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { router } from 'expo-router';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, LinkButton } from '@/ui/Button';
import { BrandWordmark, WalletMark } from '@/ui/Brand';
import { Txt } from '@/ui/Text';
import { useFirstRun } from '@/state/firstRun';
import { color, GUTTER, radius, space } from '@/theme/tokens';

/**
 * Three cards, and then the app.
 *
 * Onboarding earns its place only if it answers the questions someone has before they will hand
 * over a month of their spending: what is this, what do I have to do, and where does my data go.
 * Anything else is a tour, and people skip tours.
 *
 * No account, no permissions request, no feature list. The last card's button starts the real
 * flow — there is nothing to set up first.
 */

type Card = { art: () => React.ReactNode; title: string; body: string };

/*
  Three cards, one sentence each.

  They were two sentences each and the second one was always a qualification — what you do not
  have to do, what is not sent. True, and nobody reads a caveat before they have seen the thing
  it qualifies. The qualifications now live where they bite: the consent screen before a photo
  is sent, and 내 데이터. These three say what happens, in the order it happens.
*/
const CARDS: Card[] = [
  {
    art: () => <ArtCapture />,
    title: '캡처 한 장만\n올리면 돼요',
    body: '카드사 앱 이용내역을 캡처해서 고르기만 하세요.',
  },
  {
    art: () => <ArtCoaches />,
    title: '코치 네 명이\n토론해서 찾아요',
    body: '넷이 서로 따져가며 무엇을 몇 번 줄일지 숫자로 정해 드려요.',
  },
  {
    art: () => <ArtPrivacy />,
    title: '내 정보는\n안전하게',
    body: '내역은 이 폰에만 남고, 사진을 보낼 때는 그때마다 따로 여쭤봐요.',
  },
];

export default function OnboardingRoute() {
  const insets = useSafeAreaInsets();
  /* Read as a hook, not once at module load: a page width captured before the first render is
     wrong after a rotation, and paging then scrolls to the wrong offset. */
  const { width } = useWindowDimensions();
  const { complete } = useFirstRun();
  const [page, setPage] = useState(0);
  const scroller = useRef<ComponentRef<typeof ScrollView> | null>(null);

  const last = page === CARDS.length - 1;

  /* The write is awaited: the gate above now shares this state, so the navigation cannot race
     it in memory — but a relaunch a second later must also find the answer on disk. */
  const start = async () => {
    await complete();
    /* Not home: the one number a statement cannot contain is asked once, here, before the first
       import. It is skippable on its own screen. */
    router.replace('/income');
  };

  const next = () => {
    if (last) return void start();
    scroller.current?.scrollTo({ x: width * (page + 1), animated: true });
  };

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(event.nativeEvent.contentOffset.x / width);
    if (index !== page) setPage(index);
  };

  return (
    <View style={{ flex: 1, backgroundColor: color.canvas }}>
      <View style={{ paddingTop: insets.top + space.base, alignItems: 'center', gap: space.md }}>
        <WalletMark size={40} />
        {page === 0 ? <BrandWordmark /> : <View style={{ height: 52 }} />}
      </View>

      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
      >
        {CARDS.map((card) => (
          <View key={card.title} style={{ width, paddingHorizontal: GUTTER, justifyContent: 'center' }}>
            <View style={{ alignItems: 'center', marginBottom: space.section }}>{card.art()}</View>
            <Txt variant="display" center style={{ marginBottom: space.md }}>
              {card.title}
            </Txt>
            <Txt variant="read" tone="muted" center>
              {card.body}
            </Txt>
          </View>
        ))}
      </ScrollView>

      <View
        style={{
          paddingHorizontal: GUTTER,
          paddingBottom: insets.bottom + space.lg,
          gap: space.lg,
          alignItems: 'center',
        }}
      >
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {CARDS.map((card, index) => (
            <View
              key={card.title}
              style={{
                width: index === page ? 20 : 6,
                height: 6,
                borderRadius: radius.pill,
                backgroundColor: index === page ? color.ink : color.hairlineStrong,
              }}
            />
          ))}
        </View>

        <Button label={last ? '시작하기' : '다음'} full onPress={next} />
        {!last ? <LinkButton label="건너뛰기" tone="muted" onPress={() => void start()} /> : <View style={{ height: 28 }} />}
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- */
/* Illustrations — drawn here so they share the icon set's grid       */
/* ---------------------------------------------------------------- */

function ArtCapture() {
  return (
    <Svg width={176} height={176} viewBox="0 0 176 176" fill="none">
      <Rect x={34} y={18} width={108} height={140} rx={16} fill={color.surface} stroke={color.hairlineStrong} strokeWidth={2} />
      <Rect x={50} y={40} width={76} height={9} rx={4.5} fill={color.pineSoft} />
      {[0, 1, 2, 3].map((row) => (
        <Rect key={row} x={50} y={62 + row * 20} width={row === 3 ? 44 : 76} height={7} rx={3.5} fill={color.sunken} />
      ))}
      <Rect x={96} y={62} width={30} height={7} rx={3.5} fill={color.pineDim} opacity={0.5} />
      {/* The capture frame, offset so it reads as an overlay on the screen */}
      <Rect x={62} y={86} width={92} height={62} rx={12} fill="none" stroke={color.pine} strokeWidth={3} />
      <Circle cx={154} cy={148} r={14} fill={color.pine} />
      <Path d="M148 148.5l4 4 8-8.5" stroke={color.canvas} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function ArtCoaches() {
  const roles = Object.values(color.role);
  return (
    <Svg width={176} height={176} viewBox="0 0 176 176" fill="none">
      <Circle cx={88} cy={88} r={52} fill={color.pineSoft} />
      {roles.map((role, index) => {
        const angle = (index / roles.length) * Math.PI * 2 - Math.PI / 2;
        return (
          <Circle
            key={role.fg}
            cx={88 + Math.cos(angle) * 52}
            cy={88 + Math.sin(angle) * 52}
            r={17}
            fill={role.bg}
            stroke={role.fg}
            strokeWidth={2}
          />
        );
      })}
      <Path d="M70 84h36M70 94h24" stroke={color.pine} strokeWidth={3} strokeLinecap="round" />
    </Svg>
  );
}

function ArtPrivacy() {
  return (
    <Svg width={176} height={176} viewBox="0 0 176 176" fill="none">
      <Rect x={44} y={30} width={88} height={116} rx={16} fill={color.surface} stroke={color.hairlineStrong} strokeWidth={2} />
      <Rect x={60} y={74} width={56} height={44} rx={8} fill={color.pine} />
      <Path d="M74 74v-9a14 14 0 0 1 28 0v9" stroke={color.pine} strokeWidth={5} strokeLinecap="round" />
      <Circle cx={88} cy={95} r={5} fill={color.canvas} />
      <Path d="M88 98v7" stroke={color.canvas} strokeWidth={3.4} strokeLinecap="round" />
    </Svg>
  );
}
