import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { ListGroup, Row } from '@/ui/List';
import { Num, Txt } from '@/ui/Text';
import { won } from '@/domain/format';
import { loadMemory, type CoachMemory } from '@/native/coach-memory';
import { useSession } from '@/state/session';
import { color, GUTTER, radius, space } from '@/theme/tokens';

/**
 * 기록 — what this phone remembers.
 *
 * Two different things live here and the distinction matters. The **analysis** is this session's
 * and disappears when the app closes, because the transactions behind it are never written to
 * disk. The **plans and their outcomes** persist, because they are a handful of category names
 * and numbers rather than anyone's spending.
 *
 * Saying which is which on the screen is the honest thing to do: a user who expects their
 * transactions to still be here tomorrow should find that out now, not next month.
 */
export default function HistoryRoute() {
  const insets = useSafeAreaInsets();
  const { summary, parsed } = useSession();
  const [memory, setMemory] = useState<CoachMemory | null>(null);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void loadMemory().then((value) => live && setMemory(value));
      return () => {
        live = false;
      };
    }, []),
  );

  const plans = [...(memory?.outcomes ?? [])].reverse();
  const nothing = !summary && plans.length === 0;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.canvas }}
      contentContainerStyle={{
        paddingTop: insets.top + space.md,
        paddingHorizontal: GUTTER,
        paddingBottom: space.section,
        gap: space.xl,
      }}
      showsVerticalScrollIndicator={false}
    >
      <Txt variant="display">기록</Txt>

      {nothing ? (
        <View style={{ alignItems: 'center', gap: space.base, paddingVertical: space.section }}>
          <View
            style={{
              width: 80,
              height: 80,
              borderRadius: radius.xxl,
              backgroundColor: color.sunken,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="history" size={32} tint={color.inkFaint} strokeWidth={1.5} />
          </View>
          <Txt variant="heading" center>
            아직 기록이 없어요
          </Txt>
          <Txt variant="callout" tone="muted" center style={{ maxWidth: 260 }}>
            첫 코칭을 마치면 목표와 결과가 여기에 쌓입니다.
          </Txt>
          <View style={{ marginTop: space.sm }}>
            <Button label="내역 가져오기" kind="secondary" onPress={() => router.push('/import/issuer')} />
          </View>
        </View>
      ) : null}

      {summary ? (
        <ListGroup label="이번 분석" footnote="앱을 닫으면 사라집니다. 거래내역은 기기에만 있고 저장하지 않습니다.">
          <Row
            icon="chart"
            title={summary.period ? `${summary.period.from} ~ ${summary.period.to}` : '이번 분석'}
            detail={`${summary.transactionCount}건 · 파일 ${summary.fileCount}개`}
            value={won(summary.netTotal)}
            valueTone="ink"
            onPress={() => router.push('/analysis')}
          />
          {parsed ? (
            <Row
              icon="file"
              title="가져온 내역"
              detail={parsed.files.join(', ') || '이미지에서 추출'}
              onPress={() => router.push('/analysis')}
            />
          ) : null}
        </ListGroup>
      ) : null}

      {plans.length ? (
        <ListGroup label="지난 목표" footnote="목표와 결과만 저장합니다. 금액이 붙은 개별 거래는 저장하지 않습니다.">
          {plans.map((plan, index) => (
            <Row
              key={`${plan.at}-${index}`}
              icon="target"
              title={plan.action}
              detail={`${plan.at} · ${plan.category} · 월 목표 ${won(plan.targetMonthly)}`}
              value={
                plan.verdict === 'achieved'
                  ? '달성'
                  : plan.verdict === 'improved'
                    ? '일부'
                    : plan.verdict === 'missed'
                      ? '미달'
                      : '확인 전'
              }
              valueTone={plan.verdict === 'missed' ? 'clay' : plan.verdict ? 'pine' : 'muted'}
            />
          ))}
        </ListGroup>
      ) : null}

      {memory?.keep.length ? (
        <ListGroup label="지키기로 한 소비">
          <Row icon="lock" title={memory.keep.join(' · ')} detail="코치가 이 항목은 줄이라고 제안하지 않습니다" />
        </ListGroup>
      ) : null}

      {plans.length ? (
        <Num variant="caption" tone="faint">
          다음 달 이용내역을 올리면 실제로 줄었는지 계산해 드려요.
        </Num>
      ) : null}
    </ScrollView>
  );
}
