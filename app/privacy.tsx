import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Button } from '@/ui/Button';
import { Panel } from '@/ui/Panel';
import { Pair } from '@/ui/Figure';
import { Notice } from '@/ui/Notice';
import { Screen } from '@/ui/Screen';
import { Num, Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { clearDictionary, dictionarySize } from '@/native/dictionary';
import { clearMemory } from '@/native/coach-memory';
import { DEFAULT_COACH } from '@/native/coach-settings';
import { won } from '@/domain/format';
import { householdLabel } from '@/domain/household';
import { useSession } from '@/state/session';
import { leaveFlow } from '@/state/navigation';
import { usePantry } from '@/state/pantry';
import { useCoach } from '@/state/coach';
import { EMPTY_PANTRY } from '@/domain/pantry';
import { isDemoData } from '@/domain/demo';
import { confirmDestructive } from '@/ui/confirm';
import { API_BASE_LABEL } from '@/api/client';
import { color, space } from '@/theme/tokens';

/**
 * What happens to the user's card history, and how to erase it.
 *
 * A screen like this is usually a legal page nobody reads. Here it is a control panel, because
 * the honest answers are short and two of them are actions: the parsed statement only ever exists
 * in memory and is gone when the app closes, and the one thing that is written to disk — the
 * merchant labels the user taught the app — can be deleted from this screen in one tap, with the
 * count shown first so the tap is informed.
 *
 * The in-memory-only design has a real cost and it is stated rather than buried: close the app
 * and the analysis is gone. That is the trade this project chose over storing a stranger's card
 * history on a server, and the user is entitled to know which side of it they are on.
 */
const VERDICT_LABEL: Record<string, string> = {
  achieved: '목표 달성',
  improved: '줄긴 했어요',
  missed: '줄지 않았어요',
};

export default function PrivacyRoute() {
  const { parsed, inPeriod, consent, restart, memory, reloadMemory, profile } = useSession();
  const pantry = usePantry();
  const coach = useCoach();
  const fridgeCount = pantry.items.length + pantry.shopping.length + pantry.cooked.length;
  const coachTouched = coach.budget !== null || coach.joined.length > 0 || coach.plan !== null || coach.style !== DEFAULT_COACH.style;
  const example = isDemoData(parsed);
  const [taught, setTaught] = useState<number | null>(null);

  const refresh = useCallback(() => {
    void dictionarySize().then(setTaught);
  }, []);
  useEffect(refresh, [refresh]);

  const wipe = () =>
    confirmDestructive(
      '저장된 가맹점 분류를 지울까요?',
      (taught ?? 0) + '곳의 분류를 지웁니다. 다음에 같은 가게가 나오면 다시 물어봐요. 되돌릴 수 없습니다.',
      () => void clearDictionary().then(refresh),
    );

  const forgetHistory = () =>
    confirmDestructive(
      '지난 상담 기록을 지울까요?',
      '지키겠다고 하신 소비, 거절하신 방법, 지난 계획과 결과가 모두 사라집니다. 다음 상담은 이번 달 내역만으로 처음부터 진행합니다. 되돌릴 수 없습니다.',
      () => void clearMemory().then(reloadMemory),
    );

  const forget = () =>
    confirmDestructive('이번 분석을 지울까요?', '올린 내역과 상담 기록이 메모리에서 사라집니다. 되돌릴 수 없습니다.', () => {
      restart();
      leaveFlow('/');
    });

  const emptyFridge = () =>
    confirmDestructive(
      '냉장고 기록을 지울까요?',
      '재료, 장바구니, 요리한 기록이 모두 사라집니다. 되돌릴 수 없습니다.',
      () => pantry.restore(EMPTY_PANTRY),
    );

  const resetCoach = () =>
    confirmDestructive(
      '예산과 챌린지를 지울까요?',
      '정한 예산, 참여 중인 챌린지, 코치 말투가 처음으로 돌아갑니다. 되돌릴 수 없습니다.',
      coach.reset,
    );

  return (
    <>
      <TopBar title="내 데이터" onBack={() => router.back()} />
      <Screen>
        <Panel title="지금 이 앱이 들고 있는 것">
          <View style={{ gap: space.md }}>
            <Line
              label="거래내역"
              value={parsed ? inPeriod.length + '건 (메모리)' : '없음'}
              note={
                example
                  ? '앱에 들어 있는 예시입니다. 예시를 열어 두었다는 표시만 남아 다시 열면 또 보여요.'
                  : '앱을 닫으면 사라집니다. 파일로 저장하지 않습니다.'
              }
            />
            <Line
              label="저장된 가맹점 분류"
              value={taught === null ? '확인 중…' : taught + '곳'}
              note="가게 이름과 카테고리뿐입니다. 금액·날짜·카드번호는 저장하지 않습니다."
            />
            <Line
              label="지난 상담 기록"
              value={
                memory
                  ? memory.keep.length + memory.refused.length + memory.outcomes.length + '건'
                  : '확인 중…'
              }
              note="지키겠다고 한 소비, 거절한 방법, 지난 계획과 결과입니다. 직접 입력하신 문장은 저장하지 않습니다."
            />
            <Line
              label="월 실수령액"
              value={profile.monthlyIncome ? won(profile.monthlyIncome) : '입력 안 함'}
              note="월급 대비 비율에 씁니다. 상담 전송에 동의하면 코치에게도 전달됩니다. 「내 정보」에서 지울 수 있어요."
            />
            <Line
              label="가구원 수"
              value={profile.household ? householdLabel(profile.household) : '고르지 않음'}
              note="공식 통계와 식비를 비교할 때 씁니다. 「코치」에서 다시 누르면 지워집니다."
            />
            <Line
              label="냉장고"
              value={`재료 ${pantry.items.length} · 장바구니 ${pantry.shopping.length}`}
              note="재료 이름·수량·기한, 장바구니, 요리한 날짜와 이름입니다. 이 기기에 저장됩니다."
            />
            <Line
              label="예산과 챌린지"
              value={coach.budget ? won(coach.budget) : coach.joined.length || coach.plan ? `챌린지 ${coach.joined.length + (coach.plan ? 1 : 0)}개` : '정하지 않음'}
              note="정한 예산, 참여 중인 챌린지, 상담에서 시작한 플랜, 코치 말투입니다. 이 기기에 저장되고 전송하지 않습니다."
            />
            <Line
              label="상담 전송 동의"
              value={consent ? '동의함' : '동의하지 않음'}
              note="동의하면 카테고리 이름·합계·횟수와 대화, 입력했다면 월 실수령액과 가구원 수를 전송합니다."
            />
          </View>
        </Panel>

        <Panel title="전송되는 것과 되지 않는 것">
          <View style={{ gap: space.md }}>
            <Pair
              yes="카테고리 이름 · 합계 · 횟수 · 요일 분포 · 기간 일수 · (입력했다면) 월 실수령액과 가구원 수"
              no="가맹점 이름 · 개별 거래 · 카드번호 · 날짜별 내역"
            />
            {/*
              The exceptions are listed here rather than only on the screens that offer them,
              because this is the page someone opens to find out what the app does with their
              money — and a page that lists what is never sent, while one of the routes sends a
              photograph of all of it, would be the most misleading screen in the app.
            */}
            <Txt variant="caption" tone="muted">
              예외가 셋 있고, 셋 다 그때그때 따로 여쭤봅니다. 「정리하기」의{' '}
              <Txt variant="bodyStrong">모르는 가맹점 이름을 보내 자동 분류</Txt>는 그 가게{' '}
              <Txt variant="bodyStrong">이름만</Txt> 전송합니다. 「소비 분석」의{' '}
              <Txt variant="bodyStrong">지난 상담 기록도 함께 보내기</Txt>는 아래 기록을 전송합니다.
            </Txt>
            <Txt variant="caption" tone="clay">
              가장 큰 예외는 <Txt variant="bodyStrong">사진으로 내역 가져오기</Txt>입니다. 사진 속 글자를
              읽으려면 사진을 그대로 서버로 보내야 하므로, 위에서 「안 보냄」이라고 적은 가맹점 이름과 개별
              거래도 사진 안에 담겨 함께 갑니다. 그래서 사진을 보낼 때마다 무엇이 가는지 보여드리고 따로
              여쭤봅니다. 보낸 사진은 저장하지 않습니다. 파일로 가져오면 사진은 전혀 쓰지 않습니다.
            </Txt>
            <Txt variant="caption" tone="muted">
              냉장고의 AI 기능은 버튼을 누를 때만 보냅니다. <Txt variant="bodyStrong">영수증으로 추가</Txt>는 고른 사진을,{' '}
              <Txt variant="bodyStrong">AI 장보기 추천</Txt>은 재료와 장바구니 목록을 보냅니다.
            </Txt>
            {/*
              The destination stays. This is the page where someone asks where their money
              goes, and naming the host it goes to is the answer — hiding it would be the one
              deletion on this screen that costs the reader something.

              The model id that used to follow it does not stay: it tells a reader nothing about
              their own privacy and everything about which vendor build they happened to catch.
              The 「API 키는 어디에 있나요」 panel that sat below is gone for the same reason — it
              was a note to another developer, printed in a user's settings.
            */}
            <Num variant="caption" tone="faint">
              전송 대상 서버: {API_BASE_LABEL}
            </Num>
          </View>
        </Panel>

        <Notice
          tone="quiet"
          title="올린 내역은 새로고침하면 사라집니다"
          detail="서버에 저장하지 않기 때문입니다. 다음 달 비교는 파일을 한 번 더 올려 진행하세요."
        />

        {/* What is in the coaching history, in full. A record of what someone promised is worth
            showing item by item before offering to delete it. */}
        {memory && memory.keep.length + memory.refused.length + memory.outcomes.length > 0 ? (
          <Panel title="지난 상담에서 남은 것">
            <View style={{ gap: space.md }}>
              {memory.keep.length ? (
                <View style={{ gap: 2 }}>
                  <Txt variant="micro" tone="faint">
                    지키겠다고 하신 소비
                  </Txt>
                  <Txt variant="body">{memory.keep.join(' · ')}</Txt>
                </View>
              ) : null}
              {memory.refused.map((item, index) => (
                <View key={'r' + index} style={{ gap: 2 }}>
                  <Txt variant="micro" tone="faint">
                    거절하신 방법 · {item.category}
                  </Txt>
                  <Txt variant="body">{item.action}</Txt>
                </View>
              ))}
              {memory.outcomes.map((item, index) => (
                <View key={'o' + index} style={{ gap: 2 }}>
                  <Txt variant="micro" tone="faint">
                    지난 계획 · {item.category} · {item.at}
                  </Txt>
                  <Txt variant="body">{item.action}</Txt>
                  <Num variant="caption" tone="muted">
                    월 목표 {won(item.targetMonthly)}
                    {item.actualReduction !== undefined ? ` · 실제 ${won(item.actualReduction)}` : ' · 결과 미확인'}
                    {item.verdict ? ` · ${VERDICT_LABEL[item.verdict]}` : ''}
                  </Num>
                </View>
              ))}
            </View>
          </Panel>
        ) : null}

        <View style={{ gap: space.sm, marginTop: space.sm }}>
          <Button label="저장된 가맹점 분류 지우기" kind="danger" full onPress={wipe} disabled={!taught} />
          <Button
            label="지난 상담 기록 지우기"
            kind="danger"
            full
            onPress={forgetHistory}
            disabled={!memory || memory.keep.length + memory.refused.length + memory.outcomes.length === 0}
          />
          <Button label="냉장고 기록 지우기" kind="danger" full onPress={emptyFridge} disabled={!fridgeCount} />
          <Button label="예산과 챌린지 지우기" kind="danger" full onPress={resetCoach} disabled={!coachTouched} />
          <Button label="이번 분석 지우고 처음으로" kind="danger" full onPress={forget} disabled={!parsed} />
        </View>
      </Screen>
    </>
  );
}

function Line({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.md }}>
        <Txt variant="bodyStrong" style={{ flexShrink: 1 }}>
          {label}
        </Txt>
        <Num variant="bodyStrong" tone="pine">
          {value}
        </Num>
      </View>
      <Txt variant="caption" tone="muted">
        {note}
      </Txt>
    </View>
  );
}
