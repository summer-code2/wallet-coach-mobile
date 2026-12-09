import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { ListGroup, Row } from '@/ui/List';
import { Empty, Notice } from '@/ui/Notice';
import { TabPage } from '@/ui/Screen';
import { Num, Txt } from '@/ui/Text';
import { WalletMark } from '@/ui/Brand';
import { demoStatementFile } from '@/domain/demo';
import { won } from '@/domain/format';
import { UNCLASSIFIED } from '@/domain/summary';
import { useSession } from '@/state/session';
import { usePantry } from '@/state/pantry';
import { expiryDigest } from '@/domain/pantry-ai';
import { todayISO } from '@/domain/pantry';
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
  /* A consultation left halfway — say, to check the fridge — resumes where it was, not from the analysis. */
  const talking = !consult.report && consult.entries.length > 0;
  const pantry = usePantry();
  const digest = expiryDigest(pantry.items, todayISO());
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
        summary ? <Button label="내역 더 추가하기" full onPress={() => router.push('/import/issuer')} /> : undefined
      }
    >
      <>
        {digest ? (
          <Notice
            tone={digest.expired > 0 ? 'alert' : 'amber'}
            title={digest.title}
            detail={digest.body}
            action={<Button label="냉장고 보기" kind="secondary" onPress={() => router.push('/fridge')} />}
          />
        ) : null}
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
                    전체 보기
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
                title={consult.report ? '코칭 결과 다시 보기' : talking ? '상담 이어 하기' : '코치와 상담하기'}
                detail={consult.report ? consult.report.headline : talking ? '하던 상담으로 바로 돌아가요' : '줄일 곳 한 가지를 같이 찾아요'}
                onPress={() => (consult.report ? router.push('/report') : talking ? router.navigate('/consult') : router.push('/analysis'))}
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
      {/*
        What this app is, said before anything is asked of anybody.

        It used to open with "내역을 올려주세요" over a camera icon — a request, and one that
        reads as every other 가계부 ever installed. Someone handed a link has no reason to go
        and fetch a statement for that. What is actually different here is not the analysis,
        which토스 and 뱅샐 both do better; it is that the consultation ends in a promise and the
        next month's upload checks whether it was kept. That is the sentence worth leading with.
      */}
      <Empty
        icon="target"
        tone="invite"
        title="이번 달엔 뭘 줄여볼까요"
        detail="코치 네 명이 상의해서 줄일 곳 한 가지를 정해드려요."
      />

      {/*
        Two ways in that ask for nothing, above the one that asks for a statement.

        The statement is still the better input and the pinned button below still asks for it.
        But in Korea every route to one starts at a card company's login screen, and a stranger
        handed a link will not go there to find out whether this is worth anything. Three
        answers is enough for the consultation to run — see domain/quickstart.ts — so that is
        the door, and the example is for people who will not even answer three questions.
      */}
      <View style={{ gap: space.sm }}>
        <Button label="3가지만 답하고 시작하기" full onPress={() => router.push('/quick')} />
        <Txt variant="micro" tone="faint" center>
          카드 내역 없이, 대략만 고르면 코치가 줄일 곳을 찾아드려요.
        </Txt>
        <View style={{ height: space.xs }} />
        <Button kind="secondary" label="예시로 먼저 둘러보기" full busy={busy} onPress={browseExample} />
        <Button kind="ghost" label="카드 내역 직접 올리기" full onPress={() => router.push('/import/issuer')} />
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
      {/*
        Three rows, and nothing else. The middle one is the reason this exists: showing numbers
        is a crowded market and keeping score is not. The last one answers the question that
        actually stops people — how much of my life does this want — before they have to ask it.
      */}
      <ListGroup label="가계부와 다른 점">
        <Row icon="chat" title="줄일 곳 한 가지만 정해요" detail="네 명이 상의하고 서로 반박해서 하나만 고릅니다" />
        <Row icon="target" title="다음 달에 지켰는지 확인해요" detail="숫자만 보여주고 끝나지 않습니다" />
        <Row icon="lock" title="한 달에 한 번이면 돼요" detail="매일 쓰는 앱이 아니고, 내역은 이 폰에 남습니다" />
      </ListGroup>
    </View>
  );
}
