import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Button } from '@/ui/Button';
import { Chip, ChipRow } from '@/ui/Chip';
import { Notice } from '@/ui/Notice';
import { Screen } from '@/ui/Screen';
import { Num, Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { won } from '@/domain/format';
import {
  EXTRA_CATEGORIES,
  FREQUENCY_LABEL,
  QUICKSTART_FILE_NAME,
  quickstartMonth,
  quickstartTotal,
  type ExtraCategory,
  type Frequency,
  type QuickAnswers,
} from '@/domain/quickstart';
import { useSession } from '@/state/session';
import { space } from '@/theme/tokens';

/**
 * Three answers, and the consultation can start.
 *
 * The app's other front doors all begin with a card company's login screen, and there is no way
 * around that in Korea worth building — see `domain/quickstart.ts` for why. What there is, is a
 * way around *needing* it to begin: the four roles argue over how often a category repeats and
 * roughly what it costs, so someone who can answer "배달은 주 3~4번" has already told them
 * enough to find a plan.
 *
 * The month this produces is an estimate and is never allowed to pretend otherwise — the total
 * is shown here before anything is created, and the analysis carries the same banner the example
 * statement does. The real statement is still the better input and the app still asks for it,
 * but afterwards, for the thing it is actually needed for: checking next month whether the
 * promise held.
 */
const MONTH = '2026-11';

const FREQUENCIES: Frequency[] = ['none', 'few', 'often', 'daily'];

export default function QuickRoute() {
  const { ingestTransactions } = useSession();
  const [배달, set배달] = useState<Frequency | null>(null);
  const [카페, set카페] = useState<Frequency | null>(null);
  const [extras, setExtras] = useState<ExtraCategory[]>([]);

  const answered = 배달 !== null && 카페 !== null;

  const rows = useMemo(
    () => (answered ? quickstartMonth({ 배달, 카페, extras } as QuickAnswers, MONTH) : []),
    [answered, 배달, 카페, extras],
  );

  const start = () => {
    ingestTransactions(rows, {
      files: [QUICKSTART_FILE_NAME],
      /* Travels with the figures all the way to the coaches, so the advice is given in the
         knowledge that these are averages the user stated rather than rows anyone read. */
      caveats: ['사용자가 답한 빈도로 추정한 금액입니다. 실제 결제 내역이 아닙니다.'],
    });
    router.push('/analysis');
  };

  return (
    <>
      <TopBar title="3가지만 답해주세요" onBack={() => router.back()} />

      <Screen
        action={
          <Button
            label={answered ? '이걸로 시작하기' : '배달과 카페를 골라주세요'}
            full
            disabled={!answered}
            onPress={start}
          />
        }
      >
        <Txt variant="read" tone="muted">
          카드 내역 없이 시작할 수 있어요. 대략만 고르셔도 코치가 줄일 곳을 찾아냅니다.
        </Txt>

        <Question
          title="배달·포장, 한 달에 얼마나 시키세요?"
          value={배달}
          onChange={set배달}
        />

        <Question title="커피·카페는요?" value={카페} onChange={set카페} />

        <View style={{ gap: space.md }}>
          <Txt variant="heading">이 중에 많이 나가는 게 있나요?</Txt>
          <Txt variant="caption" tone="muted">
            없으면 넘어가셔도 돼요.
          </Txt>
          <ChipRow>
            {EXTRA_CATEGORIES.map((category) => (
              <Chip
                key={category}
                label={category}
                selected={extras.includes(category)}
                onPress={() =>
                  setExtras((current) =>
                    current.includes(category)
                      ? current.filter((item) => item !== category)
                      : [...current, category],
                  )
                }
              />
            ))}
          </ChipRow>
        </View>

        {/* Shown before anything is created, so nobody discovers what the app assumed about
            them on a screen that has already called it their spending. */}
        {answered ? (
          <View style={{ gap: space.xs }}>
            <Txt variant="label" tone="muted">
              이렇게 잡아볼게요
            </Txt>
            <Num variant="figure">{won(quickstartTotal(rows))}</Num>
            <Txt variant="caption" tone="muted">
              한 달 {rows.length}건으로 추정했어요. 교통·통신·장보기 같은 고정비도 포함한 금액입니다.
            </Txt>
          </View>
        ) : null}

        <Notice
          tone="quiet"
          glyph="🔒"
          title="답변은 이 폰에만 있어요"
          detail="상담에는 카테고리 합계만 갑니다. 정확한 내역은 다음 달에 정말 줄었는지 확인할 때 올리시면 돼요."
        />
      </Screen>
    </>
  );
}

function Question({
  title,
  value,
  onChange,
}: {
  title: string;
  value: Frequency | null;
  onChange: (next: Frequency) => void;
}) {
  return (
    <View style={{ gap: space.md }}>
      <Txt variant="heading">{title}</Txt>
      <ChipRow>
        {FREQUENCIES.map((frequency) => (
          <Chip
            key={frequency}
            label={FREQUENCY_LABEL[frequency]}
            selected={value === frequency}
            onPress={() => onChange(frequency)}
          />
        ))}
      </ChipRow>
    </View>
  );
}
