import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, LinkButton } from '@/ui/Button';
import { Disclosure } from '@/ui/Disclosure';
import { Field } from '@/ui/Field';
import { Figure, FigureRow, Tag } from '@/ui/Figure';
import { Caveat, Notice } from '@/ui/Notice';
import { Panel } from '@/ui/Panel';
import { KeyboardScreen, Screen } from '@/ui/Screen';
import { Num, Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { AgentAvatar, AgentName } from '@/ui/AgentMark';
import { DayStrip } from '@/ui/charts/DayStrip';
import { RankedBars } from '@/ui/charts/RankedBars';
import { IncomeSplit, TimeBands } from '@/ui/charts/TimeBands';
import { SwitchRow, TransactionList } from '@/ui/TransactionList';
import { ROLES } from '@/domain/agents/types';
import { INVITE_NEEDED } from '@/api/client';
import { isDemoData, isEstimatedData } from '@/domain/demo';
import { won } from '@/domain/format';
import { useSession } from '@/state/session';
import { space } from '@/theme/tokens';

/**
 * 분석 — where the money went, and the one decision that follows.
 *
 * Reading order is the whole design here. A phone shows one screen-height at a time, so the
 * sequence has to answer the questions in the order a person actually asks them: how much did I
 * spend, on what, when, is that a lot, can I trust this, and only then — shall we do something
 * about it. The web version put four equal tiles across the top of a wide screen, which answered
 * all of those at once and therefore led with none of them.
 *
 * Every figure on this screen is computed on the device from the parsed rows. No model has seen
 * any of it, and nothing here needs consent — which is why the consent question lives at the
 * bottom, next to the only action that requires it.
 */
export default function AnalysisRoute() {
  const {
    summary,
    parsed,
    adjusted,
    split,
    inPeriod,
    patterns,
    days,
    profile,
    setProfile,
    consent,
    setConsent,
    problems,
    ai,
    aiError,
    refreshAi,
    memory,
    shareHistory,
    setShareHistory,
    consult,
  } = useSession();

  const [income, setIncome] = useState(profile.monthlyIncome ? String(profile.monthlyIncome) : '');

  if (!summary || !parsed || !adjusted) {
    return (
      <>
        <TopBar title="소비 분석" step={0} onBack={() => router.replace('/')} />
        <Screen>
          <Notice tone="quiet" title="아직 분석할 내역이 없어요" detail="카드 이용내역 파일을 먼저 올려주세요." />
          <Button label="내역 가져오기" kind="secondary" onPress={() => router.push('/import/issuer')} />
        </Screen>
      </>
    );
  }

  const period = summary.period;
  const unclassified = summary.unclassified;
  const unclassifiedShare = unclassified?.share ?? 0;
  /** Worth asking about only when it would actually change the analysis. */
  const invitesCleanup = unclassifiedShare >= 0.05;

  // The invitation below carries a button; the caveat would only repeat it.
  const caveats = invitesCleanup
    ? summary.caveats.filter((caveat) => !caveat.label.includes('분류하지 못한'))
    : summary.caveats;

  const planPattern = patterns[0];

  const commitIncome = () => {
    const digits = income.replace(/[^\d]/g, '');
    setProfile({ ...profile, monthlyIncome: digits ? Math.max(0, Number(digits)) : null });
  };

  /**
   * Open the consultation. Do not *start* it.
   *
   * This used to call `consult.start()` before navigating, and that one line was the whole
   * "상담이 안 돌아간다" bug. The consent switch below defaults to off and sits under five
   * panels, so for almost everybody the opening turn went out with `consent: false` — which the
   * server correctly answers with a single rule-based 코치 turn and `waitingFor: 'done'`. The
   * consultation was therefore over before the screen had even mounted.
   *
   * Worse, it could not be recovered. The consent gate on that screen calls `start()` when the
   * user agrees, but `start()` is deliberately once-only (a ref, guarding against the double
   * taps and double effects that each cost a paid call) — so agreeing did nothing at all, and
   * the user sat looking at a gate above a finished debate that never happened.
   *
   * Starting belongs to the screen that asks the question. Here we only navigate.
   */
  const startConsult = () => router.navigate('/consult');

  return (
    <KeyboardScreen>
      <TopBar
        title="소비 분석"
        step={0}
        onBack={() => router.replace('/')}
        meta={
          period
            ? period.from + ' ~ ' + period.to + ' · ' + period.days + '일 · ' + summary.transactionCount + '건'
            : summary.transactionCount + '건'
        }
        right={<LinkButton label="내 데이터" tone="muted" onPress={() => router.push('/privacy')} />}
      />

      <Screen action={<Button label="코치와 상담 시작하기" full onPress={startConsult} />}>
        {/*
          0 — whose money this is.

          Every figure below is real arithmetic on real rows, which is exactly why the example
          needs saying out loud: the screen is indistinguishable from one built on the reader's
          own statement, and it would be a small betrayal to let someone read "이 기간에 쓴 돈"
          as theirs. Read from the loaded data rather than from a flag, so it cannot linger after
          a real import or go missing during a demo.
        */}
        {isEstimatedData(parsed) ? (
          <Notice
            tone="amber"
            glyph="🧪"
            title={isDemoData(parsed) ? '예시 내역이에요. 실제 소비가 아닙니다' : '답변으로 추정한 금액이에요'}
            detail={
              isDemoData(parsed)
                ? '코칭까지 그대로 돌아갑니다. 내 내역은 아래 코치와 상담을 거친 뒤 올려도 돼요.'
                : '실제 결제 내역이 아니라 고르신 빈도로 계산한 금액입니다. 코칭은 그대로 돌아가요.'
            }
          />
        ) : null}

        {/*
          1 — how much. One figure, nothing competing with it.

          Not in a panel. Every block on this screen was a white rectangle of the same radius on
          the same grey, which is a layout that ranks nothing: the month's total and a collapsed
          "거래내역 자세히 보기" row read as siblings. The number the reader opened the screen
          for now sits on the page itself, and the cards below it become what they always should
          have been — the supporting evidence, grouped.
        */}
        <View>
          <Figure
            lead
            label="이 기간에 쓴 돈"
            value={won(summary.netTotal)}
            hint={
              period && period.days !== 30
                ? period.days + '일치 · 한 달로 치면 약 ' + won(summary.monthlyPace)
                : '한 달치'
            }
          />
          <View style={{ height: space.lg }} />
          <FigureRow>
            {summary.top ? (
              <Figure
                label="가장 많이 쓴 곳"
                value={summary.top.category}
                hint={won(summary.top.total) + ' · 전체의 ' + Math.round(summary.top.share * 100) + '%'}
              />
            ) : null}
            {summary.income ? (
              <Figure
                label="월급 대비"
                value={Math.round(summary.income.ratio * 100) + '%'}
                tone={summary.income.ratio > 1 ? 'clay' : 'pine'}
                hint={'실수령 ' + won(summary.income.monthlyIncome) + ' 기준'}
              />
            ) : (
              /* "한 달로 환산" beside a 30-day statement printed the total a second time,
                 which reads as a layout that did not notice. When the period already is a
                 month the useful second figure is the daily pace. */
              <Figure
                label={period && period.days !== 30 ? '한 달로 환산' : '하루 평균'}
                value={won(
                  period && period.days !== 30
                    ? summary.monthlyPace
                    : Math.round(summary.netTotal / Math.max(1, summary.periodDays)),
                )}
                hint={
                  period && period.days !== 30
                    ? '월 실수령액을 넣으면 비율도 계산해요'
                    : `${summary.periodDays}일 기준 · 월 실수령액을 넣으면 비율도 계산해요`
                }
              />
            )}
          </FigureRow>
        </View>

        {/*
          1½ — who is about to look at this, said before the reader scrolls past the number.

          The four roles were introduced in a panel at the very bottom, immediately above the
          consent switch, which is the correct place for the consent and the wrong one for the
          introduction: a first-time visitor decides what this app is somewhere in the first
          screenful, and everything in that screenful was a figure any 가계부 could have shown
          them. This is the part no 가계부 does. It is four faces and one line — not a second
          copy of the panel below, which still carries the names, the jobs and the consent.
        */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ flexDirection: 'row', gap: -space.xs }}>
            {ROLES.map((role) => (
              <AgentAvatar key={role} role={role} size={28} />
            ))}
          </View>
          <Txt variant="micro" tone="muted" style={{ flex: 1 }}>
            네 명이 돌아가며 보고 서로 반박해서, 줄일 곳 한 가지를 정합니다
          </Txt>
        </View>

        {/* 2 — the work to do, if there is any. Placed before the breakdown it would distort. */}
        {invitesCleanup ? (
          <Notice
            tone="amber"
            title={
              '어디에 썼는지 모르는 돈이 ' +
              Math.round(unclassifiedShare * 100) +
              '%' +
              (unclassified ? ' (' + won(unclassified.total) + ')' : '')
            }
            detail="알려주시면 이 숫자와 상담이 정확해져요. 건너뛰어도 분석은 그대로 됩니다."
            action={<Button label="정리하러 가기" kind="secondary" onPress={() => router.push('/cleanup')} />}
          />
        ) : null}

        {/* 3 — on what. */}
        <Panel
          title="어디에 썼나"
          footnote="업로드한 거래에서 직접 센 값입니다. 빗금은 아직 분류하지 못한 지출이에요."
        >
          <RankedBars categories={summary.categories} onFixUnclassified={() => router.push('/cleanup')} />
        </Panel>

        {/* 4 — when. */}
        {days.length >= 3 ? (
          <Panel title="언제 썼나">
            <DayStrip days={days} />
          </Panel>
        ) : null}

        {planPattern?.bands?.length ? (
          <Panel
            title="하루 중 언제"
            trailing={<Tag text={planPattern.category} tone="pine" />}
            footnote="명세서에 이용 시각이 있을 때만 나옵니다."
          >
            <TimeBands bands={planPattern.bands} />
          </Panel>
        ) : null}

        {/* 5 — is that a lot. */}
        {summary.income ? (
          <Panel
            title="월급 대비 소비"
            footnote={
              summary.income.scaled
                ? summary.income.periodDays + '일치를 30일로 환산해 비교했습니다. 기간 총액은 위의 첫 숫자예요.'
                : undefined
            }
          >
            <IncomeSplit spend={summary.income.monthlySpend} income={summary.income.monthlyIncome} />
            {summary.income.monthlySpend > summary.income.monthlyIncome ? (
              <View style={{ marginTop: space.md }}>
                <Txt variant="caption" tone="clay">
                  이 카드만으로 월급을 넘겼어요. 다른 수입이나 저축에서 메우고 있을 가능성이 큽니다.
                </Txt>
              </View>
            ) : null}
          </Panel>
        ) : null}

        <Disclosure summary={profile.monthlyIncome ? '월 실수령액 (입력됨)' : '월 실수령액 넣기'}>
          <Field
            label="월 실수령액"
            hint="비율 계산에만 씁니다. 이 폰에만 남아요."
            value={income}
            onChangeText={setIncome}
            onSubmit={commitIncome}
            placeholder="2400000"
            suffix="원"
            keyboardType="number-pad"
            maxLength={12}
          />
          <View style={{ marginTop: space.md, flexDirection: 'row', gap: space.sm }}>
            <Button label="적용" kind="secondary" onPress={commitIncome} />
            {profile.monthlyIncome ? (
              <Button
                label="지우기"
                kind="ghost"
                onPress={() => {
                  setIncome('');
                  setProfile({ ...profile, monthlyIncome: null });
                }}
              />
            ) : null}
          </View>
        </Disclosure>

        {/* 6 — can I trust this.
             The "include rows outside the period" switch lived here. It only existed because the
             app used to drop months on its own; now that everything uploaded is analysed there
             is nothing to put back, and a toggle that changes a headline total is exactly the
             kind of control nobody should have to understand. Anything odd about the range is
             said in words below instead. */}

        {caveats.length ? (
          <Panel title="숫자를 믿기 전에" trailing={<Tag text={'확인 ' + caveats.length + '건'} tone="clay" />}>
            <View style={{ gap: space.md }}>
              {caveats.map((caveat) => (
                <Caveat key={caveat.label} label={caveat.label} detail={caveat.detail} />
              ))}
            </View>
          </Panel>
        ) : null}

        {problems.length ? (
          <Notice
            tone="alert"
            title={'읽지 못한 파일 ' + problems.length + '개는 분석에서 빠졌어요'}
            detail={problems.map((item) => item.fileName).join(', ')}
          />
        ) : null}

        {adjusted.excluded.length || profile.rules.length ? (
          <Panel title="내 소비에서 뺀 것">
            <Num variant="body" tone="muted">
              {adjusted.excluded.length
                ? '업무·정산으로 ' + adjusted.excluded.length + '건, 모두 ' + won(adjusted.excludedTotal) + '을 뺐습니다.'
                : '아직 뺀 결제가 없습니다.'}
              {profile.rules.length ? ' 규칙 ' + profile.rules.length + '개가 적용 중입니다.' : ''}
            </Num>
            <View style={{ marginTop: space.md }}>
              <LinkButton label="정리하기에서 고치기" onPress={() => router.push('/cleanup')} />
            </View>
          </Panel>
        ) : null}

        <TransactionList transactions={inPeriod} skipped={parsed.skipped} excluded={adjusted.excluded} />

        {/* 7 — the decision. */}
        <Panel title="네 명이 함께 봅니다">
          <View style={{ gap: space.md }}>
            {ROLES.map((role) => (
              <View key={role} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <AgentAvatar role={role} />
                <AgentName role={role} job />
              </View>
            ))}
          </View>

          <View style={{ height: space.base }} />

          {/* The label says what is sent and to what end. It used to say "외부 AI에 보내는 데
              동의합니다", which names the vendor category rather than the act — and left the
              reader to work out that the thing being bought with it is the consultation. */}
          {/* On the example the switch is already on, and the label has to say why rather than
              leave someone wondering what they agreed to while they were not looking. */}
          <SwitchRow
            tone="quiet"
            title={
              isEstimatedData(parsed)
                ? '보낼 개인정보가 없어요'
                : '상담을 위해 카테고리 합계를 보내는 데 동의합니다'
            }
            detail={
              isEstimatedData(parsed)
                ? '추정한 숫자라 그대로 상담을 시작할 수 있어요. 끄면 AI 없이 규칙으로만 계산합니다.'
                : `보냄 · 카테고리 이름·합계·횟수·요일 분포와 대화, 입력했다면 월 실수령액과 가구원 수
안 보냄 · 가맹점명·카드번호·개별 거래·날짜`
            }
            value={consent}
            onChange={setConsent}
          />

          {/*
            A second, separate consent.
            Agreeing to send this month's totals is not agreeing to send a record of what you
            promised last month and whether you kept it. It is only offered when there is
            something to offer, it defaults to off, and it says exactly what would go.
          */}
          {memory && memory.keep.length + memory.refused.length + memory.outcomes.length > 0 ? (
            <View style={{ marginTop: space.md }}>
              <SwitchRow
                tone="quiet"
                title="지난 상담 기록도 함께 보내 이어서 상담하기"
                detail={
                  '지키겠다고 하신 소비 ' +
                  memory.keep.length +
                  '개, 거절하신 방법 ' +
                  memory.refused.length +
                  '개, 지난 계획과 결과 ' +
                  memory.outcomes.length +
                  '개를 함께 보냅니다. 같은 질문을 다시 받지 않고, 이미 안 됐던 방법은 빼고 제안받습니다. 끄면 이번 달 내역만으로 상담합니다.'
                }
                value={shareHistory}
                onChange={setShareHistory}
              />
              <View style={{ marginTop: space.sm, alignSelf: 'flex-start' }}>
                <LinkButton label="무엇이 저장돼 있는지 보기" tone="muted" onPress={() => router.push('/privacy')} />
              </View>
            </View>
          ) : null}

          {/*
            What the user can do about it, and nothing more.

            The healthy case used to print "모델 gpt-5-mini · 사용 예산 $0.0042 / $1.00" under the
            consent switch. Nobody deciding whether to share their spending totals is helped by a
            model id or by someone else's budget; it is operator telemetry, and it is read on the
            operator console. The unhealthy cases stay, because they change what the next tap
            will do — but they say so in the user's terms rather than in the server's.
          */}
          {aiError ? (
            <View style={{ marginTop: space.md }}>
              <Notice
                tone="alert"
                title={aiError === INVITE_NEEDED ? 'AI 상담은 초대 링크가 필요해요' : '지금은 상담을 시작할 수 없어요'}
                detail={
                  aiError === INVITE_NEEDED
                    ? INVITE_NEEDED
                    : '연결이 되지 않습니다. 동의하셔도 토론 없이 간단한 제안 하나만 나와요.'
                }
                action={<Button label="다시 확인" kind="secondary" onPress={refreshAi} />}
              />
            </View>
          ) : ai && !ai.ready ? (
            <View style={{ marginTop: space.md }}>
              <Notice
                tone="alert"
                title="지금은 상담을 시작할 수 없어요"
                detail="동의하셔도 토론 없이 간단한 제안 하나만 나와요. 잠시 뒤 다시 시도해 주세요."
              />
            </View>
          ) : null}
        </Panel>
      </Screen>
    </KeyboardScreen>
  );
}
