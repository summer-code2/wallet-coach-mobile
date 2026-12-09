import { useEffect, useRef, type ReactNode } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { rememberKeep, rememberPlan } from '@/native/coach-memory';
import { Button } from '@/ui/Button';
import { CollaborationTrail } from '@/ui/CollaborationTrail';
import { Disclosure } from '@/ui/Disclosure';
import { Figure, FigureRow, Tag } from '@/ui/Figure';
import { NextMonthPanel } from '@/ui/NextMonthPanel';
import { Notice } from '@/ui/Notice';
import { Panel } from '@/ui/Panel';
import { PlanCard, ReviewChecks, SavingsWorking } from '@/ui/PlanCard';
import { FirstStep, ReportHero } from '@/ui/ReportHero';
import { Screen } from '@/ui/Screen';
import { Num, Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { planLine } from '@/domain/agents/roles';
import { agentEntries } from '@/domain/agents/router';
import { planToChallenge } from '@/domain/coach';
import { isDemoData } from '@/domain/demo';
import { won } from '@/domain/format';
import { habitLines } from '@/domain/patterns';
import { sameFigures } from '@/domain/plan';
import { useCoach } from '@/state/coach';
import { useSession } from '@/state/session';
import { leaveFlow } from '@/state/navigation';
import { color, radius, space } from '@/theme/tokens';

/**
 * A titled run of content on the page itself, rather than inside a box.
 *
 * The report was seven stacked panels with seven titles, which is what made it read as a form
 * rather than as a document — every block looked equally important because every block had the
 * same frame. Boxes are now spent only on things that are genuinely objects: the plan, the
 * month's figures. Everything else is a heading and its content.
 */
function Section({
  title,
  trailing,
  children,
}: {
  title: string;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
        <Txt variant="heading" style={{ flexShrink: 1 }}>
          {title}
        </Txt>
        {trailing}
      </View>
      {children}
    </View>
  );
}

/**
 * 리포트 — the thing the user walks away with.
 *
 * This screen used to be the consultation again: the whole trail, in order, with every turn
 * restated. Having just read it, the reader got nothing new. It is now built from what the run
 * *produced* — the conclusion, the habit behind it, the money and how it was worked out, and what
 * the reviewer checked. The trail is still here, folded away, because it is the evidence; it is
 * simply no longer the report.
 *
 * Order is by what the user does with it: the conclusion and today's one action first, because on
 * a phone that is all most people will read.
 */
export default function ReportRoute() {
  const { consult, summary, analysis, patterns, restart, facts, reloadMemory, parsed } = useSession();
  const coach = useCoach();

  /**
   * Records what this consultation settled, once it has actually settled it.
   *
   * Written when the report first appears with a finished plan — not when the strategist proposes
   * one, because a proposal the reviewer sends back is not something the user agreed to. The
   * protected categories are stored alongside it so next month opens knowing what not to touch.
   */
  const recorded = useRef(false);
  useEffect(() => {
    if (recorded.current || !consult.plan || consult.waitingFor !== 'done') return;
    recorded.current = true;
    void rememberPlan(consult.plan)
      .then(() => rememberKeep(facts.keep))
      .then(reloadMemory);
  }, [consult.plan, consult.waitingFor, facts.keep, reloadMemory]);

  if (!summary || !analysis) {
    return (
      <>
        <TopBar title="진단 리포트" step={2} onBack={() => router.back()} />
        <Screen>
          <Notice tone="quiet" title="리포트를 만들 내역이 없어요" detail="카드 이용내역 파일을 먼저 올려주세요." />
          <Button label="홈으로" kind="secondary" onPress={() => router.replace('/')} />
        </Screen>
      </>
    );
  }

  const { entries, report, plan, stopReason } = consult;
  const usedAi = entries.some((entry) => entry.meta);
  const ruleBased = entries.some((entry) => entry.fallbackReason);

  // The verdict that actually settled the plan: the reviewer's last word.
  const reviewIndex = entries.map((entry) => Boolean(entry.review)).lastIndexOf(true);
  const lastReview = reviewIndex >= 0 ? entries[reviewIndex].review : undefined;

  /**
   * Did the reviewer examine the plan this report is showing?
   *
   * The checks below are computed against the proposal the reviewer actually saw. When the review
   * was a rejection the coach is not pinned to it, so it can close with different numbers — and
   * the card then read "주 1회는…" underneath a 주 2회 plan, which is the kind of
   * explanation-drifting-from-the-decision this project refuses everywhere else. Rather than
   * recompute the checks against the coach's plan — that would present arithmetic nobody reviewed
   * as 검토 결과 — the difference is stated.
   */
  const reviewedPlan = entries
    .slice(0, Math.max(0, reviewIndex))
    .reverse()
    .find((entry) => entry.plan)?.plan;
  const reviewCoversPlan = Boolean(plan && reviewedPlan && sameFigures(plan, reviewedPlan));

  /**
   * The habit worth describing.
   *
   * The plan's own category comes first — that is the thing being changed. But a category with
   * three transactions has almost nothing to say about itself ("3일에 걸쳐 3번 쓰셨어요" and that
   * is the lot). One true line about the plan's category still beats three about another one: a
   * 배달 report that went on to describe 쇼핑 read as a mistake. Only when there is nothing at all
   * to say is the richest pattern in the statement shown instead.
   */
  const planPattern = patterns.find((item) => item.category === plan?.category);
  const richest = [...patterns].sort((a, b) => habitLines(b).length - habitLines(a).length)[0];
  const focus =
    planPattern && habitLines(planPattern).length > 0 ? planPattern : (richest ?? planPattern ?? patterns[0]);
  const habits = focus ? habitLines(focus) : [];

  /* The plan as something to follow: same category, same arithmetic, counted from the next data. */
  const challenge = plan
    ? planToChallenge(plan, summary.categories.find((item) => item.category === plan.category)?.count ?? 0, summary.periodDays)
    : null;
  const example = isDemoData(parsed);
  const following = Boolean(
    challenge &&
      coach.plan?.example === example &&
      coach.plan.since === summary.period?.to &&
      coach.plan.challenge.title === challenge.title &&
      coach.plan.challenge.reason === challenge.reason,
  );

  return (
    <>
      <TopBar
        title="진단 리포트"
        step={2}
        onBack={() => router.back()}
        meta={
          (summary.period ? summary.period.from + ' ~ ' + summary.period.to : '기간 정보 없음') +
          ' · ' +
          summary.periodDays +
          '일 · ' +
          summary.transactionCount +
          '건'
        }
      />

      <Screen
        action={
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button label="상담 다시 보기" kind="secondary" style={{ flex: 1 }} onPress={() => router.back()} />
            <Button
              label="새 내역으로 다시"
              kind="ghost"
              style={{ flex: 1 }}
              onPress={() => {
                restart();
                leaveFlow('/');
              }}
            />
          </View>
        }
      >
        {/*
          1 — the conclusion, the money, and today's one action.

          Reordered so the first screenful answers the two questions people actually open a
          report with. The headline says what changed, the hero says what it is worth and what
          the behaviour change literally is, and the action is the one thing doable today. The
          diagnosis paragraph moved below them: it is the reasoning, and reasoning is what you
          read second.
        */}
        {report ? (
          <View style={{ gap: space.base }}>
            <Txt variant="verdict">{report.headline}</Txt>
            {plan ? <ReportHero plan={plan} pattern={planPattern} periodDays={summary.periodDays} /> : null}
            <FirstStep text={report.firstStep} />
            <Panel>
              <Txt variant="read" tone="muted">
                {report.diagnosis}
              </Txt>
            </Panel>
          </View>
        ) : (
          <Notice
            tone="quiet"
            title="리포트를 만들지 못했습니다"
            detail="상담을 다시 시도해 주세요."
            action={<Button label="상담으로" kind="secondary" onPress={() => router.back()} />}
          />
        )}

        {stopReason ? <Notice tone="alert" title="짚어둘 점" detail={stopReason} /> : null}

        {/*
          2 — the plan.

          One card, with its arithmetic folded underneath rather than given a panel of its own.
          The working is evidence for anyone who wants it; it was sitting between the plan and
          the context as though it were a third thing to read.
        */}
        {plan ? (
          <Section title="실천 플랜">
            <PlanCard plan={plan} tone="final" />
            <Disclosure summary="이 금액이 나온 계산">
              <SavingsWorking plan={plan} />
            </Disclosure>
            {challenge && summary.period ? (
              following ? (
                <Button label="코치 탭에서 챌린지 보기" kind="secondary" full onPress={() => leaveFlow('/coach')} />
              ) : (
                <Button
                  label={`「${challenge.title}」 챌린지로 시작`}
                  full
                  onPress={() => coach.setPlan({ challenge, since: summary.period!.to, example })}
                />
              )
            ) : null}
          </Section>
        ) : null}

        {/*
          3 + 4 — the month, and the habit inside it.

          These were two panels of two figures each. A panel is a box that says "separate
          object", and four numbers about one month are not four objects — they are a strip.
          Merged, and the habit lines sit under them as what they are: the sentences those
          numbers add up to.
        */}
        <Section title="이 기간은 이랬어요" trailing={focus ? <Tag text={focus.category} tone="pine" /> : undefined}>
          <View style={{ backgroundColor: color.surface, borderRadius: radius.lg, padding: space.lg, gap: space.lg }}>
            <FigureRow>
              <Figure label="쓴 돈" value={won(summary.netTotal)} hint={'한 달 환산 ' + won(summary.monthlyPace)} />
              {summary.top ? (
                <Figure
                  label="가장 많이 쓴 곳"
                  value={summary.top.category}
                  hint={won(summary.top.total) + ' · ' + Math.round(summary.top.share * 100) + '%'}
                />
              ) : null}
            </FigureRow>

            {summary.income ? (
              <Figure
                label="월급 대비"
                value={Math.round(summary.income.ratio * 100) + '%'}
                tone={summary.income.ratio > 1 ? 'clay' : 'pine'}
                hint={'월 실수령 ' + won(summary.income.monthlyIncome) + ' 기준'}
              />
            ) : null}

            {habits.length ? (
              <View style={{ gap: space.sm, borderTopWidth: 1, borderTopColor: color.sunken, paddingTop: space.lg }}>
                {habits.map((line) => (
                  <Num key={line} variant="body">
                    {line}
                  </Num>
                ))}
              </View>
            ) : null}
          </View>
        </Section>

        {/*
          5 — the verdict, as one line.

          The reviewer's figures are the strongest evidence in the report and the least read
          part of it. The verdict stays visible; the checks fold, with their count in the
          summary so opening them is an informed choice.
        */}
        {lastReview ? (
          <Section
            title="검토관의 판정"
            trailing={
              lastReview.approved ? <Tag text="승인" tone="pine" glyph="✓" /> : <Tag text="반려" tone="clay" glyph="↩" />
            }
          >
            {lastReview.checks.length ? (
              <>
                {!reviewCoversPlan && reviewedPlan ? (
                  <Txt variant="caption" tone="muted">
                    아래는 검토관이 실제로 본 제안({planLine(reviewedPlan)})을 대조한 결과예요. 위의 최종 플랜은 그
                    지적을 받은 뒤 코치가 다시 쓴 것이라 수치가 다릅니다.
                  </Txt>
                ) : null}
                <Disclosure summary="무엇을 대조했는지" count={lastReview.checks.length}>
                  <ReviewChecks checks={lastReview.checks} />
                </Disclosure>
                {!lastReview.approved && lastReview.ground ? (
                  <Notice tone="alert" title="해소되지 않은 쟁점" detail={lastReview.ground} />
                ) : null}
              </>
            ) : (
              <Txt variant="body" tone="muted">
                {lastReview.ground ?? '확인한 항목이 없습니다.'}
              </Txt>
            )}
          </Section>
        ) : null}

        {/* 6 — did it actually work. The only place 실제 감소액 appears. */}
        <NextMonthPanel before={analysis} plan={plan ?? null} onRecorded={reloadMemory} />

        <Disclosure summary="이 진단의 한계">
          <View style={{ gap: space.sm }}>
            {[
              '분석 기간은 ' + summary.periodDays + '일이고, 월 단위 수치는 이 기간을 30일로 환산한 추정치입니다.',
              '예상 절감액은 플랜을 지켰을 때의 계산값이며, 실제로 줄어든 금액이 아닙니다.',
              '카드 1장 기준이라면 현금·계좌이체·다른 카드 지출은 포함되지 않습니다.',
              ...summary.caveats.map((caveat) => caveat.label + ' — ' + caveat.detail),
            ].map((line) => (
              <View key={line} style={{ flexDirection: 'row', gap: space.sm }}>
                <Txt variant="caption" tone="faint">
                  ·
                </Txt>
                <Txt variant="caption" tone="muted" style={{ flex: 1 }}>
                  {line}
                </Txt>
              </View>
            ))}
          </View>
        </Disclosure>

        {/* The evidence, available but no longer the report itself. */}
        <Disclosure summary="상담 전체 기록" count={agentEntries(entries).length}>
          <CollaborationTrail entries={entries} />
          {/* The claims here are load-bearing and all three stay: whether the coaches actually
              spoke, whether any turn fell back, and that no figure in this report was written
              by a coach. Only the vocabulary changed — "모델 호출", "규칙 기반 전환" is the
              shape of the machinery, and this line is read by someone checking whether to
              believe their own coaching. */}
          <Txt variant="caption" tone="faint" style={{ marginTop: space.base }}>
            {usedAi ? '위 발언은 네 코치가 실제로 주고받은 내용입니다.' : '이번 상담은 코치 없이 이 폰에서 계산했습니다.'}
            {ruleBased ? ' 일부 발언은 코치 없이 계산한 것이고, 해당 발언에 사유를 적어두었습니다.' : ''}
            {' 금액은 전부 이 앱이 직접 계산했습니다 — 코치가 말한 금액을 그대로 쓰지 않습니다.'}
          </Txt>
        </Disclosure>
      </Screen>
    </>
  );
}
