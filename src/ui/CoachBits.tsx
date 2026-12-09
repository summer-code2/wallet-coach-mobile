import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Txt } from '@/ui/Text';
import { Card, Tag } from '@/ui/Kitchen';
import type { Challenge, ChallengeProgress, FoodReport, PaceReport, PaceStatus } from '@/domain/coach';
import { won } from '@/domain/format';
import {
  compareHousehold,
  headAge,
  HOUSEHOLD_SIZES,
  HOUSEHOLD_SOURCE,
  householdLabel,
  MIN_COMPARE_DAYS,
  type HouseholdSize,
} from '@/domain/household';
import { color, radius, space, type } from '@/theme/tokens';

/**
 * Pieces the 코치 tab and the 냉장고 tab both draw, so the 집밥 challenge and the 식비 split look
 * the same wherever they appear.
 */

export const PACE: Record<PaceStatus, { fg: string; bg: string; label: string }> = {
  over: { fg: color.clay, bg: color.claySoft, label: '예산 초과' },
  fast: { fg: '#A35A00', bg: '#FFF1DC', label: '빠름' },
  steady: { fg: color.brand, bg: color.brandSoft, label: '적정' },
  slow: { fg: '#0B7A55', bg: '#E2F5EC', label: '여유' },
};

const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

/** Seven circles, Mon–Sun. For a cap a filled one is a use; for the others it is a success. */
export function WeekDots({ challenge, progress }: { challenge: Challenge; progress: ChallengeProgress }) {
  const cap = challenge.kind === 'cap';
  const fill = cap ? (progress.state === 'broken' ? color.clay : '#A35A00') : '#0B7A55';
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {progress.marks.map((mark, i) => (
        <View key={WEEKDAYS[i]} style={{ alignItems: 'center', gap: 4 }}>
          <View
            style={{
              width: 30,
              height: 30,
              borderRadius: 15,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: mark ? fill : color.sunken,
              borderWidth: mark === null ? 1.5 : 0,
              borderStyle: 'dashed',
              borderColor: color.hairlineStrong,
            }}
          >
            {mark ? (
              <Txt variant="label" tone="onDark">
                {cap ? '●' : '✓'}
              </Txt>
            ) : null}
          </View>
          <Txt variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
            {WEEKDAYS[i]}
          </Txt>
        </View>
      ))}
    </View>
  );
}

export function progressLabel(challenge: Challenge, p: ChallengeProgress): { text: string; fg: string; bg: string } {
  const span = challenge.cadence === 'month' ? '이번 달' : '이번 주';
  if (challenge.kind === 'cap') {
    if (p.state === 'broken') return { text: `${p.count}번 · ${span} 목표를 넘었어요`, fg: color.clay, bg: color.claySoft };
    if (p.state === 'done') return { text: `${p.count}번 · ${span} 성공`, fg: '#0B7A55', bg: '#E2F5EC' };
    return { text: `${p.count}/${p.target}번 · ${p.target - p.count}번 남음`, fg: '#A35A00', bg: '#FFF1DC' };
  }
  if (p.state === 'done') return { text: `${p.count}/${p.target} · 이번 주 성공`, fg: '#0B7A55', bg: '#E2F5EC' };
  return { text: `${p.count}/${p.target} · ${p.target - p.count}번 더`, fg: color.brand, bg: color.brandSoft };
}

/** 장보기 against 배달·외식, as one split bar. */
export function FoodSplit({ food }: { food: FoodReport }) {
  const outside = Math.round(food.outsideShare * 100);
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: color.sunken }}>
        <View style={{ flex: Math.max(1, 100 - outside), backgroundColor: '#2BA471' }} />
        <View style={{ width: 2, backgroundColor: color.surface }} />
        <View style={{ flex: Math.max(1, outside), backgroundColor: '#F0A23B' }} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Txt variant="caption" style={{ color: '#0B7A55' }}>
          ● 장보기 {won(food.groceries)}
        </Txt>
        <Txt variant="caption" style={{ color: '#A35A00' }}>
          ● 배달·외식 {won(food.delivery + food.eatingOut)}
        </Txt>
      </View>
    </View>
  );
}

/**
 * 누적 지출 against the budget line.
 *
 * Three marks, each also told apart by shape so colour is never the only cue: mine is the thick
 * solid line ending in a dot, the recommended pace is a dashed straight line to the budget, and
 * last month is a thin grey line.
 */
export function PaceChart({ report }: { report: PaceReport }) {
  const [width, setWidth] = useState(0);
  const H = 150;
  const PAD = { l: 4, r: 10, t: 12, b: 6 };
  const { view, budget, series, status } = report;
  const top = Math.max(budget, report.spent, ...(series.lastMonth ?? [0])) * 1.08;
  const x = (day: number) => PAD.l + ((day - 1) / (view.daysInMonth - 1)) * (width - PAD.l - PAD.r);
  const y = (value: number) => PAD.t + (1 - value / top) * (H - PAD.t - PAD.b);
  const path = (values: number[]) => values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const tone = PACE[status].fg;

  return (
    <View style={{ gap: space.sm }}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: H }}>
        {width > 0 ? (
          <Svg width={width} height={H}>
            <Line x1={PAD.l} x2={width - PAD.r} y1={y(budget)} y2={y(budget)} stroke={color.hairlineStrong} strokeWidth={1} />
            <Line x1={PAD.l} x2={width - PAD.r} y1={y(0)} y2={y(0)} stroke={color.hairline} strokeWidth={1} />
            <Line x1={x(1)} y1={y(budget / view.daysInMonth)} x2={x(view.daysInMonth)} y2={y(budget)} stroke={color.inkFaint} strokeWidth={1.6} strokeDasharray="5 5" />
            {series.lastMonth ? <Path d={path(series.lastMonth)} stroke={color.hairlineStrong} strokeWidth={1.6} fill="none" /> : null}
            <Path d={path(series.mine)} stroke={tone} strokeWidth={3} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            <Circle cx={x(view.elapsed)} cy={y(report.spent)} r={5.5} fill={tone} stroke={color.surface} strokeWidth={2.5} />
          </Svg>
        ) : null}
        <Txt variant="micro" tone="faint" style={{ position: 'absolute', right: 0, top: 0, letterSpacing: 0 }}>
          예산 {won(budget)}
        </Txt>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Txt variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
          1일
        </Txt>
        <Txt variant="micro" style={{ letterSpacing: 0, color: tone }}>
          {view.elapsed}일 (내역 기준일)
        </Txt>
        <Txt variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
          {view.daysInMonth}일
        </Txt>
      </View>
      <View style={{ flexDirection: 'row', gap: space.md, flexWrap: 'wrap' }}>
        <Legend swatch={<View style={{ width: 16, height: 3, borderRadius: 2, backgroundColor: tone }} />} label="내 지출" />
        <Legend swatch={<Txt variant="micro" tone="faint">┄┄</Txt>} label="권장 페이스" />
        {series.lastMonth ? <Legend swatch={<View style={{ width: 16, height: 1.6, backgroundColor: color.hairlineStrong }} />} label="지난달" /> : null}
      </View>
    </View>
  );
}

function Legend({ swatch, label }: { swatch: React.ReactNode; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {swatch}
      <Txt variant="caption" tone="muted">
        {label}
      </Txt>
    </View>
  );
}

/** The 집밥 challenge as the 냉장고 tab shows it: this week's cooked meals, and what one is worth. */
export function CookChallengeCard({
  challenge,
  progress,
  food,
  joined,
  onJoin,
}: {
  challenge: Challenge;
  progress: ChallengeProgress | null;
  food: FoodReport | null;
  joined: boolean;
  onJoin: () => void;
}) {
  const label = progress ? progressLabel(challenge, progress) : null;
  return (
    <Card style={{ gap: space.md, backgroundColor: '#F1FAF5' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Txt style={{ fontSize: 28, lineHeight: 34 }}>🍳</Txt>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="label" style={{ color: '#0B7A55' }}>
            코치의 챌린지
          </Txt>
          <Txt variant="heading">{challenge.title}</Txt>
        </View>
        {joined && label ? (
          <Tag label={label.text} fg={label.fg} bg={label.bg} />
        ) : (
          <Pressable accessibilityRole="button" onPress={onJoin} style={{ paddingHorizontal: 14, height: 34, borderRadius: radius.pill, backgroundColor: '#0B7A55', justifyContent: 'center' }}>
            <Txt variant="label" tone="onDark">
              도전하기
            </Txt>
          </Pressable>
        )}
      </View>
      {joined && progress ? <WeekDots challenge={challenge} progress={progress} /> : null}
      <Txt variant="caption" tone="muted">
        {food && food.deliveryUnit
          ? `배달 한 번이 평균 ${won(food.deliveryUnit)}이에요. 아래 레시피에서 "다 만들었어요"를 누르면 집밥 1번으로 기록돼요.`
          : '아래 레시피에서 "다 만들었어요"를 누르면 집밥 1번으로 기록돼요.'}
      </Txt>
    </Card>
  );
}

/**
 * Food spending beside the official average for the same household size.
 *
 * Asks first and compares second: the average for a household the person does not live in is the
 * wrong number, and there is no default that is right for everyone.
 */
export function HouseholdCard({
  categories,
  periodDays,
  size,
  onSize,
}: {
  categories: { category: string; total: number }[];
  periodDays: number;
  size: HouseholdSize | null;
  onSize: (size: HouseholdSize | null) => void;
}) {
  const lines = size ? compareHousehold(categories, periodDays, size) : [];
  const top = Math.max(1, ...lines.flatMap((line) => [line.mine, line.average]));
  return (
    <Card style={{ gap: space.base }}>
      <View style={{ gap: 2 }}>
        <Txt variant="heading">다른 집은 식비로 얼마나 쓸까</Txt>
        <Txt variant="caption" tone="muted">
          {size ? `${HOUSEHOLD_SOURCE.survey} ${householdLabel(size)} 월평균과 비교했어요` : '함께 사는 사람 수를 고르면 공식 통계와 비교해 드려요'}
        </Txt>
      </View>

      <View style={{ flexDirection: 'row', gap: 6 }}>
        {HOUSEHOLD_SIZES.map((item) => {
          const on = item.value === size;
          return (
            <Pressable
              key={item.value}
              accessibilityRole="button"
              accessibilityLabel={`${item.label} 가구`}
              accessibilityState={{ selected: on }}
              onPress={() => onSize(on ? null : item.value)}
              style={{ flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: on ? color.ink : color.sunken }}
            >
              <Txt variant="label" tone={on ? 'onDark' : 'ink'}>
                {item.label}
              </Txt>
            </Pressable>
          );
        })}
      </View>

      {lines.map((line) => (
        <View key={line.key} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.sm }}>
            <Txt variant="bodyStrong" style={{ flexShrink: 1 }}>
              {line.categories.join('·')}
            </Txt>
            <Txt variant="label" style={{ color: line.gap > 0 ? color.clay : '#0B7A55' }}>
              {line.gap === 0 ? '평균과 같아요' : `평균보다 ${won(Math.abs(line.gap))} ${line.gap > 0 ? '많아요' : '적어요'}`}
            </Txt>
          </View>
          <Bar label="나" value={line.mine} top={top} fill={line.gap > 0 ? '#F0A23B' : '#2BA471'} />
          <Bar label="평균" value={line.average} top={top} fill={color.hairlineStrong} />
        </View>
      ))}

      {size && !lines.length ? (
        <Txt variant="body" tone="muted">
          {periodDays < MIN_COMPARE_DAYS ? `내역이 ${MIN_COMPARE_DAYS}일보다 짧아 한 달 평균과 비교하지 않았어요.` : '비교할 식비 내역이 없어요.'}
        </Txt>
      ) : null}

      {lines.length && size ? (
        <View style={{ gap: 4 }}>
          <Txt variant="caption" tone="faint">
            평균은 목표가 아니라 참고값이에요. 모든 연령을 합친 값이고, {householdLabel(size)} 가구주는 평균 {Math.round(headAge(size))}세예요.
            {size > 1 ? ' 통계는 온 가족의 지출이라 내 카드 한 장보다 크게 나와요.' : ''} 내 금액은 30일로 환산했고, 통계의 {lines.map((line) => line.official).join(', ')} 항목에 맞춰 이 앱이 묶었어요. 편의점은 뺐어요.
          </Txt>
          <Pressable accessibilityRole="link" hitSlop={8} onPress={() => void Linking.openURL(HOUSEHOLD_SOURCE.url)}>
            <Txt variant="caption" tone="brand">
              출처: {HOUSEHOLD_SOURCE.agency} {HOUSEHOLD_SOURCE.survey} {HOUSEHOLD_SOURCE.year}년 (KOSIS)
            </Txt>
          </Pressable>
        </View>
      ) : null}
    </Card>
  );
}

function Bar({ label, value, top, fill }: { label: string; value: number; top: number; fill: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Txt variant="caption" tone="muted" style={{ width: 28 }}>
        {label}
      </Txt>
      <View style={{ flex: 1 }}>
        <View style={{ width: `${(value / top) * 100}%`, height: 14, borderRadius: 4, backgroundColor: fill }} />
      </View>
      <Txt variant="label" style={[type.nums, { width: 76, textAlign: 'right' }]}>
        {won(value)}
      </Txt>
    </View>
  );
}
