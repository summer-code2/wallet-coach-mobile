import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { TabPage } from '@/ui/Screen';
import { Txt } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Sheet } from '@/ui/Sheet';
import { Card, SectionHead, Stepper, Tag } from '@/ui/Kitchen';
import { FoodSplit, HouseholdCard, PACE, PaceChart, progressLabel, WeekDots } from '@/ui/CoachBits';
import {
  buildInsights,
  categoryDeltas,
  challengeProgress,
  COACH_STYLES,
  coachLine,
  findSubscriptions,
  foodReport,
  paceReport,
  planProgress,
  recommendChallenges,
  REPLACEMENT_COST,
  suggestBudget,
  type Challenge,
  type ChallengeProgress,
  type Insight,
} from '@/domain/coach';
import { demoStatementFile, isDemoData } from '@/domain/demo';
import { won } from '@/domain/format';
import { todayISO } from '@/domain/pantry';
import { useSession } from '@/state/session';
import { useCoach } from '@/state/coach';
import { usePantry } from '@/state/pantry';
import { color, radius, space, type } from '@/theme/tokens';

/**
 * 코치 — how the month is going, and the one or two things to do about it.
 *
 * The screen answers three questions in the order a person asks them: am I on pace for my
 * budget, what small thing could I change this week, and is there anything in my spending I
 * should look at. Everything on it is calculated from the uploaded statement by
 * `src/domain/coach.ts`; none of it is a model's output, and the footer says so. The four-role
 * AI consultation is still one tap away at the bottom — that is where a model actually speaks.
 */
export default function CoachRoute() {
  const { inPeriod, ingest, parsed, summary, profile, setProfile, consult } = useSession();
  /* A consultation left halfway — say, to check the fridge — resumes where it was. */
  const talking = !consult.report && consult.entries.length > 0;
  const coach = useCoach();
  const pantry = usePantry();
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);
  const [subsOpen, setSubsOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const suggestion = useMemo(() => suggestBudget(inPeriod), [inPeriod]);
  const budget = coach.budget ?? suggestion ?? 0;
  const report = useMemo(() => paceReport(inPeriod, budget), [inPeriod, budget]);
  const challenges = useMemo(() => recommendChallenges(inPeriod), [inPeriod]);
  const insights = useMemo(() => buildInsights(inPeriod), [inPeriod]);
  const deltas = useMemo(() => categoryDeltas(inPeriod), [inPeriod]);
  const subs = useMemo(() => findSubscriptions(inPeriod), [inPeriod]);
  const food = useMemo(() => foodReport(inPeriod), [inPeriod]);
  const cookDates = useMemo(() => pantry.cooked.map((c) => c.date), [pantry.cooked]);
  const style = COACH_STYLES.find((s) => s.value === coach.style)!;

  if (!report) {
    return (
      <TabPage title="코치">
        <Card style={{ alignItems: 'center', paddingVertical: space.section, gap: space.md }}>
          <Txt style={{ fontSize: 56, lineHeight: 66 }}>🧭</Txt>
          <Txt variant="title" center>
            카드 내역이 있어야 코칭할 수 있어요
          </Txt>
          <Txt variant="body" tone="muted" center>
            내역을 올리면 예산 대비 지출 속도, 이번 주 절약 챌린지,{'\n'}점검할 구독을 바로 알려 드려요.
          </Txt>
          <Button label="카드 내역 올리기" onPress={() => router.push('/import/issuer')} style={{ marginTop: space.sm, minWidth: 220 }} />
          <Button
            label="예시 내역으로 둘러보기"
            kind="secondary"
            busy={busy}
            style={{ minWidth: 220 }}
            onPress={async () => {
              setBusy(true);
              try {
                await ingest([demoStatementFile()]);
              } finally {
                setBusy(false);
              }
            }}
          />
        </Card>
      </TabPage>
    );
  }

  const line = coachLine(report, coach.style);
  const pace = PACE[report.status];
  /* A plan made from the example is not a plan for the person's own money, or the reverse. */
  const plan = coach.plan?.example === isDemoData(parsed) ? coach.plan : null;
  const rest = plan ? challenges.filter((c) => c.category !== plan.challenge.category) : challenges;
  const joined = rest.filter((c) => coach.joined.includes(c.id));
  const offered = rest.filter((c) => !coach.joined.includes(c.id));
  const monthLabel = `${Number(report.view.month.slice(5))}월`;
  const used = Math.min(1, report.spent / report.budget);
  const mark = Math.min(1, report.recommended / report.budget);

  const follow = (insight: Insight) => {
    if (insight.link === 'subscriptions') setSubsOpen(true);
    else if (insight.link === 'recipes') router.push({ pathname: '/fridge', params: { view: 'recipes' } });
    else router.push('/analysis');
  };

  return (
    <TabPage
      title="코치"
      trailing={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="코치 말투 바꾸기"
          onPress={() => setStyleOpen(true)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 36, borderRadius: radius.pill, backgroundColor: color.surface }}
        >
          <Txt>{style.emoji}</Txt>
          <Txt variant="label">{style.name}</Txt>
          <Icon name="chevronDown" size={14} tint={color.inkFaint} />
        </Pressable>
      }
    >
      {/* 1 — the coach's line */}
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
        <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: pace.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Txt style={{ fontSize: 26, lineHeight: 32 }}>{style.emoji}</Txt>
        </View>
        <View style={{ flex: 1, backgroundColor: color.surface, borderRadius: radius.lg, borderTopLeftRadius: 6, padding: space.base, gap: 4 }}>
          <Txt variant="title">{line.headline}</Txt>
          <Txt variant="read" tone="muted">
            {line.detail}
          </Txt>
        </View>
      </View>

      {/* 2 — budget and pace */}
      <Card style={{ gap: space.base }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Txt variant="heading">{monthLabel} 예산</Txt>
            <Tag label={pace.label} fg={pace.fg} bg={pace.bg} />
          </View>
          <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setBudgetOpen(true)}>
            <Txt variant="bodyStrong" tone="brand">
              {coach.budget ? '예산 바꾸기' : '예산 정하기'}
            </Txt>
          </Pressable>
        </View>

        <View style={{ gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
            <Txt style={[type.hero, { fontSize: 34, lineHeight: 40, color: color.ink }]}>{won(report.spent)}</Txt>
            <Txt variant="body" tone="muted">
              / {won(report.budget)}
            </Txt>
          </View>
          {!coach.budget ? (
            <Txt variant="caption" tone="muted">
              아직 예산을 정하지 않아 추천 예산으로 보여 드려요.
            </Txt>
          ) : null}
        </View>

        <View style={{ gap: 6 }}>
          <View style={{ height: 14, borderRadius: 7, backgroundColor: color.sunken, overflow: 'hidden' }}>
            <View style={{ width: `${used * 100}%`, height: '100%', borderRadius: 7, backgroundColor: pace.fg }} />
          </View>
          <View style={{ height: 16 }}>
            <View style={{ position: 'absolute', left: `${mark * 100}%`, marginLeft: -1, top: -22, width: 2, height: 22, backgroundColor: color.ink }} />
            <Txt variant="micro" tone="muted" style={{ position: 'absolute', letterSpacing: 0, ...(mark > 0.6 ? { right: `${(1 - mark) * 100}%`, marginRight: 6 } : { left: `${mark * 100}%`, marginLeft: 6 }) }}>
              {report.closed ? '예산' : '오늘까지 권장'} {won(report.recommended)}
            </Txt>
          </View>
        </View>

        <PaceChart report={report} />

        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {report.closed ? (
            <Stat label="다음 달 하루 권장" value={won(report.dailyBudget)} strong />
          ) : (
            <Stat label="하루 쓸 수 있는 돈" value={won(report.dailyAllowance)} strong />
          )}
          <Stat label={report.closed ? '이번 달 하루 평균' : '지금 하루 평균'} value={won(report.dailyActual)} />
          <Stat
            label={report.closed ? '이번 달 결과' : '월말 예상'}
            value={compact(report.projected)}
            note={report.projectedGap > 0 ? `${won(report.projectedGap)} 초과` : `${won(-report.projectedGap)} 남음`}
            noteColor={report.projectedGap > 0 ? color.clay : '#0B7A55'}
          />
        </View>
      </Card>

      {/* 3 — challenges */}
      {plan ? (
        <View style={{ gap: space.sm }}>
          <SectionHead title="상담에서 정한 플랜" />
          <ChallengeCard
            challenge={plan.challenge}
            joined
            progress={planProgress(plan, inPeriod)}
            waiting={`${monthDay(plan.since)} 다음 내역을 올리면 지켰는지 확인해 드려요`}
            onToggle={() => coach.setPlan(null)}
          />
        </View>
      ) : null}
      {joined.length ? (
        <View style={{ gap: space.sm }}>
          <SectionHead title="도전 중인 챌린지" count={joined.length} />
          {joined.map((c) => (
            <ChallengeCard key={c.id} challenge={c} joined progress={challengeProgress(c, inPeriod, cookDates, todayISO())} onToggle={() => coach.toggleChallenge(c.id)} />
          ))}
        </View>
      ) : null}
      {offered.length ? (
        <View style={{ gap: space.sm }}>
          <SectionHead title="추천 절약 챌린지" />
          <Txt variant="caption" tone="muted">
            최근 내역에서 자주 반복된 지출로 골랐어요. 목표는 지금 습관의 절반쯤이에요.
          </Txt>
          {offered.map((c) => (
            <ChallengeCard key={c.id} challenge={c} joined={false} progress={null} onToggle={() => coach.toggleChallenge(c.id)} />
          ))}
        </View>
      ) : null}

      {/* 4 — insights */}
      {insights.length ? (
        <View style={{ gap: space.sm }}>
          <SectionHead title="소비 인사이트" />
          {insights.map((insight) => (
            <Card key={insight.id} onPress={() => follow(insight)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: color.sunken, alignItems: 'center', justifyContent: 'center' }}>
                <Txt style={{ fontSize: 22, lineHeight: 28 }}>{insight.emoji}</Txt>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="bodyStrong">{insight.title}</Txt>
                <Txt variant="caption" tone="muted">
                  {insight.detail}
                </Txt>
              </View>
              <Icon name="chevronRight" size={18} tint={color.inkFaint} />
            </Card>
          ))}
        </View>
      ) : null}

      {/* 5 — food, the bridge to the fridge */}
      {food ? (
        <Card onPress={() => router.push({ pathname: '/fridge', params: { view: 'recipes' } })} style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Txt variant="heading">{monthLabel} 식비 {won(food.total)}</Txt>
            <Icon name="chevronRight" size={18} tint={color.inkFaint} />
          </View>
          <FoodSplit food={food} />
          <Txt variant="caption" tone="muted">
            냉장고에 있는 재료로 만들 수 있는 요리 보기
          </Txt>
        </Card>
      ) : null}

      {summary ? (
        <HouseholdCard
          categories={summary.categories}
          periodDays={summary.periodDays}
          size={profile.household ?? null}
          onSize={(household) => setProfile({ ...profile, household })}
        />
      ) : null}

      {/* 6 — category vs last month */}
      <View style={{ gap: space.sm }}>
        <SectionHead title="어디에 썼나" right={<Pressable accessibilityRole="button" hitSlop={10} onPress={() => router.push('/analysis')}><Txt variant="bodyStrong" tone="brand">전체 분석</Txt></Pressable>} />
        <View style={{ backgroundColor: color.surface, borderRadius: radius.lg, paddingHorizontal: space.base }}>
          {deltas.slice(0, 6).map((d, i) => (
            <View key={d.category} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, gap: space.md, borderTopWidth: i ? 1 : 0, borderTopColor: color.hairline }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="bodyStrong">{d.category}</Txt>
                <Txt variant="caption" tone="muted">
                  {d.count}번
                </Txt>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Txt variant="bodyStrong" style={type.nums}>
                  {won(d.now)}
                </Txt>
                {d.delta !== null && d.delta !== 0 ? (
                  <Txt variant="caption" style={{ color: d.delta > 0 ? color.clay : '#0B7A55' }}>
                    지난달보다 {d.delta > 0 ? '▲' : '▼'} {won(Math.abs(d.delta))}
                  </Txt>
                ) : null}
              </View>
            </View>
          ))}
        </View>
        {deltas[0]?.delta === null ? (
          <Txt variant="caption" tone="faint">
            지난달 내역도 올리면 전월 대비 변화를 함께 보여 드려요.
          </Txt>
        ) : null}
      </View>

      {/* 7 — the AI consultation */}
      <Card onPress={() => (talking ? router.navigate('/consult') : router.push('/analysis'))} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: color.ink }}>
        <Txt style={{ fontSize: 26, lineHeight: 32 }}>✨</Txt>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="bodyStrong" tone="onDark">
            {talking ? '하던 상담 이어 하기' : 'AI 코치 4명과 깊게 상담하기'}
          </Txt>
          <Txt variant="caption" style={{ color: '#B8C0CC' }}>
            분석가·전략가·검토관·코치가 줄일 곳 한 가지를 함께 찾아요
          </Txt>
        </View>
        <Icon name="chevronRight" size={18} tint={color.onDark} />
      </Card>

      <Txt variant="caption" tone="faint" center>
        이 화면의 숫자는 올린 내역과 공식 통계로 계산했어요.{plan ? ' 플랜 문구는 상담에서 가져왔어요.' : ' AI가 만든 문장은 없어요.'}{'\n'}
        {report.view.asOf} 내역까지 반영했어요.
      </Txt>

      {/* Sheets */}
      <BudgetSheet
        open={budgetOpen}
        initial={budget}
        suggestion={suggestion}
        onClose={() => setBudgetOpen(false)}
        onSave={(value) => {
          coach.setBudget(value);
          setBudgetOpen(false);
        }}
      />

      <Sheet open={styleOpen} onClose={() => setStyleOpen(false)} title="코치 말투" subtitle="숫자는 같고, 말하는 방식만 달라져요.">
        <View style={{ gap: space.sm }}>
          {COACH_STYLES.map((s) => {
            const on = s.value === coach.style;
            return (
              <Pressable
                key={s.value}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  coach.setStyle(s.value);
                  setStyleOpen(false);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.base, borderRadius: radius.lg, backgroundColor: on ? color.brandSoft : color.surface, borderWidth: 2, borderColor: on ? color.brand : 'transparent' }}
              >
                <Txt style={{ fontSize: 30, lineHeight: 36 }}>{s.emoji}</Txt>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt variant="heading">{s.name}</Txt>
                  <Txt variant="caption" tone="muted">
                    {s.blurb}
                  </Txt>
                  <Txt variant="callout" style={{ marginTop: 4 }}>
                    “{coachLine(report, s.value).headline}”
                  </Txt>
                </View>
              </Pressable>
            );
          })}
        </View>
      </Sheet>

      <Sheet open={subsOpen} onClose={() => setSubsOpen(false)} title="정기 구독 점검" subtitle="매달 같은 금액이 나가는 결제를 모았어요.">
        <View style={{ gap: space.sm }}>
          {subs.map((s) => (
            <View key={s.merchant} style={{ backgroundColor: color.surface, borderRadius: radius.lg, padding: space.base, gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Txt variant="bodyStrong">{s.merchant}</Txt>
                <Txt variant="bodyStrong" style={type.nums}>
                  월 {won(s.monthly)}
                </Txt>
              </View>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <Txt variant="caption" tone="muted">
                  1년이면 {won(s.annual)}
                </Txt>
                {s.flags.includes('overlap') ? <Tag label="비슷한 서비스와 겹쳐요" fg="#A35A00" bg="#FFF1DC" /> : null}
                {s.flags.includes('raised') ? <Tag label={`${won(s.raisedFrom ?? 0)} → 인상`} fg={color.clay} bg={color.claySoft} /> : null}
              </View>
            </View>
          ))}
          <Txt variant="caption" tone="faint">
            해지는 각 서비스에서 직접 하셔야 해요. 여기서는 내역만 보여 드려요.
          </Txt>
        </View>
      </Sheet>
    </TabPage>
  );
}

/** 1,726,590원 does not fit a third of a phone; 173만원 does, and is how people say it. */
const compact = (value: number) => (Math.abs(value) >= 1_000_000 ? `${Math.round(value / 10_000).toLocaleString('ko-KR')}만원` : won(value));
const thousand = (value: number) => won(Math.round(value / 1000) * 1000);

function Stat({ label, value, note, noteColor, strong }: { label: string; value: string; note?: string; noteColor?: string; strong?: boolean }) {
  return (
    <View style={{ flex: 1, backgroundColor: strong ? color.brandSoft : color.sunken, borderRadius: radius.md, padding: space.md, gap: 2 }}>
      <Txt variant="micro" tone="muted" style={{ letterSpacing: 0 }}>
        {label}
      </Txt>
      <Txt variant="bodyStrong" style={[type.nums, strong ? { color: color.brand } : null]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Txt>
      {note ? (
        <Txt variant="micro" style={{ letterSpacing: 0, color: noteColor }}>
          {note}
        </Txt>
      ) : null}
    </View>
  );
}

const monthDay = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;

function ChallengeCard({
  challenge,
  joined,
  progress,
  waiting,
  onToggle,
}: {
  challenge: Challenge;
  joined: boolean;
  progress: ChallengeProgress | null;
  /** Said in place of progress while there is no data to judge by. */
  waiting?: string;
  onToggle: () => void;
}) {
  const label = progress ? progressLabel(challenge, progress) : null;
  const assumed = challenge.replacementCost ?? (challenge.kind === 'cook' ? REPLACEMENT_COST.배달 : challenge.category ? REPLACEMENT_COST[challenge.category] : 0);
  return (
    <Card style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: color.sunken, alignItems: 'center', justifyContent: 'center' }}>
          <Txt style={{ fontSize: 24, lineHeight: 30 }}>{challenge.emoji}</Txt>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="heading">{challenge.title}</Txt>
          <Txt variant="caption" tone="muted">
            {challenge.reason}
          </Txt>
        </View>
        {joined ? null : (
          <Pressable accessibilityRole="button" accessibilityLabel={`${challenge.title} 도전하기`} onPress={onToggle} style={({ pressed }) => ({ paddingHorizontal: 14, height: 36, borderRadius: radius.pill, backgroundColor: pressed ? '#1552B5' : color.brand, justifyContent: 'center' })}>
            <Txt variant="label" tone="onDark">
              도전
            </Txt>
          </Pressable>
        )}
      </View>
      {joined ? (
        <>
          {progress?.marks.length ? <WeekDots challenge={challenge} progress={progress} /> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
            {label ? (
              <Tag label={label.text} fg={label.fg} bg={label.bg} />
            ) : (
              <Txt variant="caption" tone="brand" style={{ flexShrink: 1 }}>
                {waiting}
              </Txt>
            )}
            <Pressable accessibilityRole="button" hitSlop={10} onPress={onToggle}>
              <Txt variant="caption" tone="faint">
                그만두기
              </Txt>
            </Pressable>
          </View>
        </>
      ) : null}
      {challenge.monthlySaving > 0 ? (
        <Txt variant="caption" style={{ color: '#0B7A55' }}>
          지키면 한 달 약 {thousand(challenge.monthlySaving)} 절약
          <Txt variant="caption" tone="faint">
            {assumed ? ` · 대신 쓰는 비용 ${won(assumed)}으로 계산` : ''}
          </Txt>
        </Txt>
      ) : null}
    </Card>
  );
}

function BudgetSheet({ open, initial, suggestion, onClose, onSave }: { open: boolean; initial: number; suggestion: number | null; onClose: () => void; onSave: (value: number) => void }) {
  const [value, setValue] = useState(initial);
  const [seen, setSeen] = useState(open);
  if (open !== seen) {
    setSeen(open);
    if (open) setValue(initial);
  }
  const STEP = 50_000;
  const presets = suggestion ? [0.8, 0.9, 1, 1.1].map((k) => Math.round((suggestion * k) / 10_000) * 10_000) : [];
  return (
    <Sheet open={open} onClose={onClose} title="한 달 예산" subtitle="카드로 쓰는 돈 전체의 한 달 한도예요.">
      <View style={{ gap: space.lg }}>
        <Stepper value={won(value)} minusDisabled={value <= STEP} onMinus={() => setValue((v) => Math.max(STEP, v - STEP))} onPlus={() => setValue((v) => v + STEP)} />
        {presets.length ? (
          <View style={{ gap: space.sm }}>
            <Txt variant="label" tone="muted">
              내 지출 기준 추천
            </Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {[...new Set(presets)].map((p) => (
                <Pressable key={p} accessibilityRole="button" onPress={() => setValue(p)} style={{ paddingHorizontal: 14, minHeight: 38, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: p === value ? color.ink : color.surface }}>
                  <Txt variant="label" tone={p === value ? 'onDark' : 'ink'}>
                    {won(p)}
                    {p === suggestion ? ' · 추천' : ''}
                  </Txt>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        <Button label="이 예산으로 정하기" onPress={() => onSave(value)} full />
      </View>
    </Sheet>
  );
}
