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
    includeOutliers,
    setIncludeOutliers,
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

  const outliers = split?.outliers ?? [];
  const planPattern = patterns[0];

  const commitIncome = () => {
    const digits = income.replace(/[^\d]/g, '');
    setProfile({ ...profile, monthlyIncome: digits ? Math.max(0, Number(digits)) : null });
  };

  const startConsult = () => {
    consult.start();
    router.push('/consult');
  };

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

      <Screen action={<Button label="코치 4명과 상담 시작" full onPress={startConsult} />}>
        {/* 1 — how much. One figure, nothing competing with it. */}
        <Panel>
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
              <Figure label="한 달로 환산" value={won(summary.monthlyPace)} hint="월 실수령액을 넣으면 비율도 계산해요" />
            )}
          </FigureRow>
        </Panel>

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
            footnote="명세서에 이용 시각이 있을 때만 나옵니다. 시각이 없는 파일에서는 이 항목이 비어 있어요."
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
            hint="월급에서 이 소비가 얼마나 차지하는지 계산할 때만 씁니다. 비워두어도 분석은 그대로 됩니다. 폰에만 남고 전송되지 않습니다."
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

        {/* 6 — can I trust this. */}
        {outliers.length ? (
          <Panel>
            <SwitchRow
              title={
                '명세서 기간 밖 ' +
                outliers.length +
                '건(' +
                won(outliers.reduce((sum, item) => sum + Math.abs(item.amount), 0)) +
                ')도 포함하기'
              }
              detail="할부 원거래가 아니라 실제로 이 기간에 쓴 돈이라면 켜주세요."
              value={includeOutliers}
              onChange={setIncludeOutliers}
            />
          </Panel>
        ) : null}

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
        <Panel title="코치 4명이 함께 봅니다">
          <View style={{ gap: space.md }}>
            {ROLES.map((role) => (
              <View key={role} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <AgentAvatar role={role} />
                <AgentName role={role} job />
              </View>
            ))}
          </View>

          <View style={{ height: space.base }} />

          <SwitchRow
            tone="quiet"
            title="카테고리 합계를 외부 AI에 보내는 데 동의합니다"
            detail="보내는 것은 카테고리 이름·합계·횟수·요일별 분포와 대화 내용뿐입니다. 가맹점명, 카드번호, 개별 거래, 날짜는 보내지 않습니다. 동의하지 않으면 규칙 기반으로만 계산합니다."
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

          {aiError ? (
            <View style={{ marginTop: space.md }}>
              <Notice
                tone="alert"
                title="코칭 서버에 연결하지 못했어요"
                detail={aiError + ' 동의해도 규칙 기반으로 계산됩니다.'}
                action={<Button label="다시 확인" kind="secondary" onPress={refreshAi} />}
              />
            </View>
          ) : ai && !ai.ready ? (
            <View style={{ marginTop: space.md }}>
              <Notice tone="alert" title="지금은 AI를 쓸 수 없어요" detail={ai.message + ' 동의해도 규칙 기반으로 계산됩니다.'} />
            </View>
          ) : ai && ai.spendLimitUsd !== null && ai.reservedUsd !== null ? (
            <Num variant="caption" tone="faint" style={{ marginTop: space.md }}>
              모델 {ai.model} · 사용 예산 ${ai.reservedUsd.toFixed(4)} / ${ai.spendLimitUsd.toFixed(2)}
            </Num>
          ) : null}
        </Panel>
      </Screen>
    </KeyboardScreen>
  );
}
