import { useEffect } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { ListGroup, Row } from '@/ui/List';
import { Notice } from '@/ui/Notice';
import { Num, Txt } from '@/ui/Text';
import { WalletMark } from '@/ui/Brand';
import { won } from '@/domain/format';
import { UNCLASSIFIED } from '@/domain/summary';
import { useSession } from '@/state/session';
import { color, GUTTER, lift, radius, rest, space, TOUCH } from '@/theme/tokens';
import { useCallback, useState } from 'react';
import { loadMemory, type CoachMemory } from '@/native/coach-memory';

/**
 * 홈 — the one screen a returning user sees first, and the only screen with no prerequisite.
 *
 * It answers three questions in the order people actually ask them: how much did I spend, am I
 * keeping the promise I made last time, and where did it go. Everything else is one tap away.
 *
 * The old first screen was an upload form. That is the right first screen exactly once; after
 * that it asks someone to do work before showing them anything.
 */
export default function HomeRoute() {
  const insets = useSafeAreaInsets();
  const { summary, analysis, inPeriod, consult } = useSession();
  const [memory, setMemory] = useState<CoachMemory | null>(null);

  /* Re-read on focus: a plan recorded on the report screen should be visible the moment the user
     lands back here, not on the next cold start. */
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void loadMemory().then((value) => live && setMemory(value));
      return () => {
        live = false;
      };
    }, []),
  );

  const goal = memory?.outcomes.at(-1) ?? null;
  const top = summary?.categories.filter((item) => item.category !== UNCLASSIFIED).slice(0, 4) ?? [];
  const widest = Math.max(...top.map((item) => item.total), 1);

  return (
    <View style={{ flex: 1, backgroundColor: color.canvas }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + space.md,
          paddingHorizontal: GUTTER,
          paddingBottom: 96 + insets.bottom,
          gap: space.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Txt variant="display">{summary?.period ? monthOf(summary.period.to) : '지갑 닫을 시간'}</Txt>
          <WalletMark size={34} />
        </View>

        {summary ? (
          <>
            {/* 1 — the number they came for. Nothing competes with it. */}
            <View style={{ gap: space.xs }}>
              <Txt variant="micro" tone="faint">
                이 기간에 쓴 돈
              </Txt>
              <Num variant="hero" numberOfLines={1} adjustsFontSizeToFit>
                {won(summary.netTotal)}
              </Num>
              <Num variant="callout" tone="muted">
                {summary.period ? `${summary.period.from} ~ ${summary.period.to}` : ''} · {summary.transactionCount}건
                {summary.income ? ` · 월급의 ${Math.round(summary.income.ratio * 100)}%` : ''}
              </Num>
            </View>

            {/* 2 — the promise, if one was made. */}
            {goal ? <GoalCard goal={goal} /> : null}

            {/* 3 — where it went. Four rows, then a way in. */}
            <View style={{ gap: space.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
                <Txt variant="heading">어디에 썼나</Txt>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push('/analysis')}
                  hitSlop={10}
                  style={{ minHeight: 28, justifyContent: 'center' }}
                >
                  <Txt variant="label" tone="pine">
                    전체 보기 ›
                  </Txt>
                </Pressable>
              </View>

              {top.map((item) => (
                <View key={item.category} style={{ gap: space.xs }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <Txt variant="body">{item.category}</Txt>
                    <Num variant="bodyStrong">{won(item.total)}</Num>
                  </View>
                  <View style={{ height: 6, borderRadius: radius.pill, backgroundColor: color.sunken }}>
                    <View
                      style={{
                        width: `${Math.max((item.total / widest) * 100, 3)}%`,
                        height: '100%',
                        borderRadius: radius.pill,
                        backgroundColor: color.pine,
                      }}
                    />
                  </View>
                </View>
              ))}
            </View>

            {/* 4 — what to do next with it. */}
            <ListGroup>
              <Row
                icon="chat"
                title={consult.report ? '코칭 결과 다시 보기' : '코치와 상담하기'}
                detail={consult.report ? consult.report.headline : '줄일 곳 한 가지를 같이 찾아요'}
                onPress={() => router.push(consult.report ? '/report' : '/analysis')}
              />
              <Row
                icon="chart"
                title="소비 분석 자세히"
                detail={`${inPeriod.length}건 · 일별·요일별 패턴`}
                onPress={() => router.push('/analysis')}
              />
            </ListGroup>
          </>
        ) : (
          <EmptyHome />
        )}
      </ScrollView>

      {/* The one action, in the thumb zone, above the tab bar. */}
      <View
        style={[
          {
            position: 'absolute',
            left: GUTTER,
            right: GUTTER,
            bottom: insets.bottom + 8,
          },
          lift,
        ]}
      >
        <Button
          label={summary ? '내역 더 추가하기' : '내역 가져오기'}
          full
          onPress={() => router.push('/import/issuer')}
        />
      </View>
    </View>
  );
}

const monthOf = (date: string) => `${Number(date.slice(5, 7))}월`;

/**
 * The goal, as progress rather than as money.
 *
 * "한 달 55,467원" is what the plan projects; it is not something the user has done. What they
 * can act on is the count — how many times this week they still have left — so that is what the
 * card leads with. The projected figure stays available one tap away on the report.
 */
function GoalCard({ goal }: { goal: NonNullable<CoachMemory['outcomes'][number]> }) {
  const done = goal.verdict !== undefined;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/report')}
      style={({ pressed }) => [
        {
          backgroundColor: color.surface,
          borderRadius: radius.xl,
          borderWidth: 1,
          borderColor: color.hairline,
          padding: space.lg,
          gap: space.md,
          opacity: pressed ? 0.85 : 1,
        },
        rest,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name="target" size={18} tint={color.pine} />
        <Txt variant="micro" tone="faint">
          이번 목표
        </Txt>
      </View>

      <Txt variant="heading">{goal.action}</Txt>

      {done ? (
        <Num variant="callout" tone={goal.verdict === 'missed' ? 'clay' : 'pine'}>
          {goal.verdict === 'achieved' ? '목표 달성' : goal.verdict === 'improved' ? '줄긴 했어요' : '아직 안 줄었어요'}
          {goal.actualReduction !== undefined ? ` · 실제 ${won(goal.actualReduction)}` : ''}
        </Num>
      ) : (
        <Num variant="callout" tone="muted">
          다음 달 내역을 올리면 실제로 줄었는지 확인해 드려요
        </Num>
      )}
    </Pressable>
  );
}

/**
 * The first-run home.
 *
 * Deliberately not a stripped-down version of the full screen: an empty state that mimics the
 * populated one with zeroes reads as broken. This is a different screen whose only job is to say
 * what to do and make it one tap.
 */
function EmptyHome() {
  return (
    <View style={{ gap: space.xl, paddingTop: space.xl }}>
      <View style={{ alignItems: 'center', gap: space.base, paddingVertical: space.xl }}>
        <View
          style={{
            width: 96,
            height: 96,
            borderRadius: radius.xxl,
            backgroundColor: color.pineSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="camera" size={40} tint={color.pine} strokeWidth={1.5} />
        </View>
        <Txt variant="title" center>
          아직 올린 내역이 없어요
        </Txt>
        <Txt variant="read" tone="muted" center style={{ maxWidth: 280 }}>
          카드사 앱에서 이용내역을 캡처해 두셨다면, 고르기만 하면 됩니다.
        </Txt>
      </View>

      <ListGroup label="무엇을 할 수 있나요">
        <Row icon="chart" title="어디에 얼마를 썼는지" detail="카테고리·요일·시간대까지 계산합니다" />
        <Row icon="chat" title="줄일 곳 한 가지" detail="코치 네 명이 횟수와 금액까지 정해 제안합니다" />
        <Row icon="lock" title="내역은 이 폰에" detail="거래내역은 기기 밖으로 나가지 않습니다" />
      </ListGroup>

      <Notice
        tone="quiet"
        title="엑셀 파일도 그대로 쓸 수 있어요"
        detail="CSV·XLSX를 받아두셨다면 내역 가져오기에서 파일로 고르시면 됩니다."
      />
    </View>
  );
}
