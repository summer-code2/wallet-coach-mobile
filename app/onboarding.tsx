import { useRef, useState, type ComponentRef } from 'react';
import {
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { router } from 'expo-router';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/ui/Button';
import { WalletMark } from '@/ui/Brand';
import { Txt } from '@/ui/Text';
import { useFirstRun } from '@/state/firstRun';
import { color, GUTTER, radius, space, TOUCH } from '@/theme/tokens';

/**
 * Five cards, and then the app.
 *
 * Onboarding earns its place only if it answers the questions someone has before they will hand
 * over a month of their spending: what do I get, what do I have to do, what will it tell me, and
 * where does my data go. Anything else is a tour, and people skip tours.
 *
 * The brand is not here. It is on the splash, which the user has just watched — printing the
 * product's full name again on the first card made the launch say the same sentence twice in
 * four seconds, which is the complaint this rewrite started from.
 *
 * Two layout rules hold the whole thing together, and both exist because the previous version
 * broke them:
 *
 *  - **The art occupies a fixed box on every card.** Illustrations differ in height; left to
 *    size themselves, they pushed each card's title to a different line and the titles visibly
 *    jumped as you swiped. A fixed box means the title lands on the same line on every card.
 *  - **Nothing below the fold moves between pages.** 건너뛰기 used to sit under the button and
 *    disappear on the last card, so the button jumped up exactly when the user was aiming at it.
 *    It is now a fixed target in the top corner and the footer never changes height.
 */

type Card = {
  art: () => React.ReactNode;
  /** Pre-broken, because Korean auto-wrapping puts the break in the wrong place at this size. */
  title: string;
  body: string;
};

/*
  Five cards, one sentence each.

  They were two sentences each and the second was always a qualification — what you do not have
  to do, what is not sent. True, and nobody reads a caveat before they have seen the thing it
  qualifies. The qualifications live where they bite: the consent screen before a photo is sent,
  and 내 데이터.
*/
const CARDS: Card[] = [
  {
    art: () => <ArtResult />,
    title: '이번 달엔\n뭘 줄여볼까요',
    body: '코치 네 명이 서로 따져가며 줄일 곳 한 가지를 정해 드려요.',
  },
  {
    /* Second, not last: the fridge is what a spending report in a banking app does not do, so it
       is said while the user is still deciding whether this app is worth their month. */
    art: () => <ArtFridge />,
    title: '배달 대신\n냉장고 속 집밥',
    body: '영수증을 찍으면 냉장고에 넣어 두고, 곧 상할 재료로 만들 요리를 골라 드려요.',
  },
  {
    art: () => <ArtCapture />,
    title: '질문 3개면\n시작할 수 있어요',
    body: '배달과 카페를 얼마나 쓰는지만 고르면 됩니다. 카드 내역은 없어도 돼요.',
  },
  {
    art: () => <ArtCoaches />,
    title: '다음 달에\n지켰는지 확인해요',
    body: '숫자만 보여주고 끝나지 않습니다. 한 달 뒤에 정말 줄었는지 계산해 드려요.',
  },
  {
    art: () => <ArtPrivacy />,
    title: '내역은\n이 폰에 남아요',
    body: '상담에는 카테고리 합계만 갑니다. 사진을 보내야 할 때는 그때마다 여쭤봅니다.',
  },
];

/** The box every illustration is centred in. Fixed, so the titles line up across pages. */
const ART_BOX = 200;

export default function OnboardingRoute() {
  const insets = useSafeAreaInsets();
  /* Read as a hook, not once at module load: a page width captured before the first render is
     wrong after a rotation, and paging then scrolls to the wrong offset. */
  const { width: windowWidth } = useWindowDimensions();
  /* …and the window is not the pager once the app is framed narrower than the window. */
  const [width, setWidth] = useState(windowWidth);
  const { complete } = useFirstRun();
  const [page, setPage] = useState(0);
  const scroller = useRef<ComponentRef<typeof ScrollView> | null>(null);

  const last = page === CARDS.length - 1;

  /* The write is awaited: the gate above shares this state, so the navigation cannot race it in
     memory — but a relaunch a second later must also find the answer on disk. */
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
      {/* The mark alone, small. It says which app this is without repeating the splash. */}
      <View
        style={{
          paddingTop: insets.top + space.sm,
          paddingHorizontal: GUTTER,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          minHeight: TOUCH,
        }}
      >
        <WalletMark size={30} />

        {/* Fixed in the corner on every page, including the last, so the footer never shifts.
            On the last card there is nothing left to skip, so it reads as what it now is. */}
        <Pressable
          accessibilityRole="button"
          onPress={() => void start()}
          hitSlop={12}
          style={({ pressed }) => ({
            minHeight: TOUCH,
            justifyContent: 'center',
            paddingHorizontal: space.sm,
            marginRight: -space.sm,
            opacity: pressed ? 0.5 : 1,
          })}
        >
          <Txt variant="label" tone="faint">
            {last ? '바로 시작' : '건너뛰기'}
          </Txt>
        </Pressable>
      </View>

      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onScroll={onScroll}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
      >
        {CARDS.map((card) => (
          /* `height: '100%'` is what makes `justifyContent` mean anything here. A native
             horizontal ScrollView stretches its children to the full height on its own; the web
             build lays them out in a column wrapper, where cross-axis stretch sets the width and
             leaves the height on auto — so every card sat jammed against the top of the page
             with the dead space below it. */
          <View
            key={card.title}
            style={{ width, height: '100%', paddingHorizontal: GUTTER, justifyContent: 'center' }}
          >
            <View style={{ height: ART_BOX, alignItems: 'center', justifyContent: 'center' }}>{card.art()}</View>

            <View style={{ marginTop: space.section, gap: space.md }}>
              <Txt variant="display" center>
                {card.title}
              </Txt>
              <Txt variant="read" tone="muted" center style={{ paddingHorizontal: space.sm }}>
                {card.body}
              </Txt>
            </View>
          </View>
        ))}
      </ScrollView>

      <View
        style={{
          paddingHorizontal: GUTTER,
          paddingTop: space.lg,
          paddingBottom: insets.bottom + space.lg,
          gap: space.lg,
          alignItems: 'center',
        }}
      >
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`${page + 1} / ${CARDS.length}`}
          style={{ flexDirection: 'row', gap: space.sm }}
        >
          {CARDS.map((card, index) => (
            <View
              key={card.title}
              style={{
                width: index === page ? 22 : 6,
                height: 6,
                borderRadius: radius.pill,
                backgroundColor: index === page ? color.ink : color.hairlineStrong,
              }}
            />
          ))}
        </View>

        <Button label={last ? '시작하기' : '다음'} full onPress={next} />
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- */
/* Illustrations — drawn here so they share the icon set's grid       */
/* ---------------------------------------------------------------- */

/**
 * What the app gives back, drawn as the thing it actually produces: a total and a ranked
 * breakdown. The first card promises an outcome, so it shows the outcome rather than a metaphor.
 */
function ArtResult() {
  /** Three ranked rows, on one track width, so the drawing is a real bar chart rather than
      three decorative dashes. */
  const TRACK = 96;
  const bars = [
    { fill: 84, tint: color.pine },
    { fill: 62, tint: color.pineDim },
    { fill: 40, tint: color.pineEdge },
  ];

  return (
    <Svg width={ART_BOX} height={ART_BOX} viewBox="0 0 176 176" fill="none">
      <Rect x={20} y={28} width={136} height={120} rx={18} fill={color.surface} />
      {/* The total: an eyebrow and a figure, at the weight the real screen gives them. */}
      <Rect x={40} y={50} width={34} height={6} rx={3} fill={color.hairlineStrong} />
      <Rect x={40} y={64} width={74} height={14} rx={5} fill={color.ink} />
      {bars.map((bar, index) => (
        <Rect key={bar.fill} x={40} y={96 + index * 16} width={TRACK} height={8} rx={4} fill={color.sunken} />
      ))}
      {bars.map((bar, index) => (
        <Rect key={`fill-${bar.fill}`} x={40} y={96 + index * 16} width={bar.fill} height={8} rx={4} fill={bar.tint} />
      ))}
    </Svg>
  );
}

/** A fridge with its door open on two shelves, and the dish it turns into. */
function ArtFridge() {
  return (
    <Svg width={ART_BOX} height={ART_BOX} viewBox="0 0 176 176" fill="none">
      <Rect x={36} y={18} width={78} height={140} rx={14} fill={color.surface} />
      <Path d="M36 70h78" stroke={color.hairlineStrong} strokeWidth={3} />
      <Rect x={98} y={34} width={5} height={22} rx={2.5} fill={color.hairlineStrong} />
      <Rect x={98} y={84} width={5} height={30} rx={2.5} fill={color.hairlineStrong} />
      {/* What is on the shelves: two items, one of them close to its date. */}
      <Rect x={50} y={92} width={22} height={16} rx={4} fill={color.pineSoft} />
      <Rect x={50} y={120} width={34} height={14} rx={4} fill={color.pineDim} opacity={0.55} />
      <Circle cx={78} cy={100} r={6} fill={color.claySoft} stroke={color.clay} strokeWidth={2} />
      {/* …and the dish, overlapping the door so it reads as coming out of it. */}
      <Circle cx={128} cy={124} r={30} fill={color.canvas} stroke={color.pine} strokeWidth={3} />
      <Circle cx={128} cy={124} r={18} fill={color.pineSoft} />
      <Path d="M120 124.5l5.5 5.5 11-11.5" stroke={color.pine} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function ArtCapture() {
  return (
    <Svg width={ART_BOX} height={ART_BOX} viewBox="0 0 176 176" fill="none">
      <Rect x={34} y={18} width={108} height={140} rx={16} fill={color.surface} />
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
    <Svg width={ART_BOX} height={ART_BOX} viewBox="0 0 176 176" fill="none">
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
    <Svg width={ART_BOX} height={ART_BOX} viewBox="0 0 176 176" fill="none">
      <Rect x={44} y={30} width={88} height={116} rx={16} fill={color.surface} />
      <Rect x={60} y={74} width={56} height={44} rx={8} fill={color.pine} />
      <Path d="M74 74v-9a14 14 0 0 1 28 0v9" stroke={color.pine} strokeWidth={5} strokeLinecap="round" />
      <Circle cx={88} cy={95} r={5} fill={color.canvas} />
      <Path d="M88 98v7" stroke={color.canvas} strokeWidth={3.4} strokeLinecap="round" />
    </Svg>
  );
}
