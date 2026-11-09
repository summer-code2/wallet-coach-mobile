import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { ListGroup, Row } from '@/ui/List';
import { Empty } from '@/ui/Notice';
import { TabPage } from '@/ui/Screen';
import { Num, Txt } from '@/ui/Text';
import { WalletMark } from '@/ui/Brand';
import { demoStatementFile } from '@/domain/demo';
import { won } from '@/domain/format';
import { UNCLASSIFIED } from '@/domain/summary';
import { useSession } from '@/state/session';
import { color, radius, rest, space } from '@/theme/tokens';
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
  const { summary, inPeriod, consult } = useSession();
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
    /* The title is the screen's name, not the product's. The brand is said once, on the splash;
       repeating it here made a cold start print the same words twice before the user had done
       anything. What a home screen owes its reader is which month they are looking at. */
    <TabPage
      title={summary?.period ? `${monthOf(summary.period.to)} 소비` : '내 소비'}
      trailing={<WalletMark size={34} />}
      action={
        <Button
          label={summary ? '내역 더 추가하기' : '내역 가져오기'}
          full
          onPress={() => router.push('/import/issuer')}
        />
      }
    >
      <>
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
                  <Txt variant="label" tone="brand">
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
      </>
    </TabPage>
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
          padding: space.lg,
          gap: space.md,
          opacity: pressed ? 0.85 : 1,
        },
        /* No hairline: white on the grey ground is already a bounded object, and this card sits
           between two other borderless surfaces. The whisper of a shadow is what separates it
           from them. */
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
  const { ingest } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  /*
    The way in for someone who has not brought a statement.

    Before this, the only thing a first-time visitor could do was leave and go capture their card
    app — which is a reasonable ask of someone who already wants the app, and far too much of
    someone still deciding whether to care. The example runs the real path end to end (see
    src/domain/demo.ts), so what they look around is the actual product, not a picture of it.
  */
  const browseExample = async () => {
    setBusy(true);
    setError('');
    const settled = await ingest([demoStatementFile()]);
    setBusy(false);
    if (settled.kind === 'ready') router.push('/analysis');
    else if (settled.kind === 'mapping') router.push('/mapping');
    else if (settled.kind === 'error') setError(settled.message);
  };

  return (
    <View style={{ gap: space.xl }}>
      <Empty
        icon="camera"
        tone="invite"
        title="내역을 올려주세요"
        detail="카드사 앱 이용내역을 캡처해서 고르기만 하면 됩니다."
      />

      {/* Secondary, not primary: the real statement is still the point, this is the way to find
          out whether the point is worth the trip. */}
      <View style={{ gap: space.sm }}>
        <Button kind="secondary" label="예시로 먼저 둘러보기" full busy={busy} onPress={browseExample} />
        <Txt variant="micro" tone="faint" center>
          만들어 둔 한 달치 예시 내역으로 분석과 코칭을 그대로 볼 수 있어요.
        </Txt>
        {error ? (
          <Txt variant="micro" tone="clay" center>
            {error}
          </Txt>
        ) : null}
      </View>

      {/*
        Three rows, and nothing else. This used to carry a fourth block explaining where to find
        the introduction again — a note about the app's own menus, on the one screen whose entire
        job is to get a first file uploaded. It lives in 내 정보, where someone looking for it
        would actually go.
      */}
      <ListGroup label="무엇을 해드리나요">
        <Row icon="chart" title="어디에 얼마를 썼는지" detail="가맹점과 시간까지 건별로 정리해 드려요" />
        <Row icon="chat" title="줄일 곳 한 가지" detail="몇 번 줄이면 얼마가 남는지까지 정해 드려요" />
        <Row icon="lock" title="내역은 이 폰에" detail="사진을 보내야 할 때마다 따로 여쭤봅니다" />
      </ListGroup>
    </View>
  );
}
