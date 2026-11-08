import { useCallback, useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import { Button } from '@/ui/Button';
import { Panel } from '@/ui/Panel';
import { Notice } from '@/ui/Notice';
import { Screen } from '@/ui/Screen';
import { Num, Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { clearDictionary, dictionarySize } from '@/native/dictionary';
import { clearMemory } from '@/native/coach-memory';
import { won } from '@/domain/format';
import { useSession } from '@/state/session';
import { leaveFlow } from '@/state/navigation';
import { API_BASE_URL } from '@/api/client';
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
  const { parsed, inPeriod, consent, ai, restart, memory, reloadMemory, profile } = useSession();
  const [taught, setTaught] = useState<number | null>(null);

  const refresh = useCallback(() => {
    void dictionarySize().then(setTaught);
  }, []);
  useEffect(refresh, [refresh]);

  const wipe = () => {
    Alert.alert(
      '저장된 가맹점 분류를 지울까요?',
      taught
        ? taught + '곳의 분류를 지웁니다. 다음에 같은 가게가 나오면 다시 물어봐요. 되돌릴 수 없습니다.'
        : '지울 내용이 없습니다.',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '지우기',
          style: 'destructive',
          onPress: () => {
            void clearDictionary().then(refresh);
          },
        },
      ],
    );
  };

  const forgetHistory = () => {
    Alert.alert(
      '지난 상담 기록을 지울까요?',
      '지키겠다고 하신 소비, 거절하신 방법, 지난 계획과 결과가 모두 사라집니다. 다음 상담은 이번 달 내역만으로 처음부터 진행합니다. 되돌릴 수 없습니다.',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '지우기',
          style: 'destructive',
          onPress: () => {
            void clearMemory().then(reloadMemory);
          },
        },
      ],
    );
  };

  const forget = () => {
    Alert.alert('이번 분석을 지울까요?', '올린 내역과 상담 기록이 메모리에서 사라집니다. 되돌릴 수 없습니다.', [
      { text: '취소', style: 'cancel' },
      {
        text: '지우기',
        style: 'destructive',
        onPress: () => {
          restart();
          leaveFlow('/');
        },
      },
    ]);
  };

  return (
    <>
      <TopBar title="내 데이터" onBack={() => router.back()} />
      <Screen>
        <Panel title="지금 이 앱이 들고 있는 것">
          <View style={{ gap: space.md }}>
            <Line
              label="거래내역"
              value={parsed ? inPeriod.length + '건 (메모리)' : '없음'}
              note="앱을 닫으면 사라집니다. 파일로 저장하지 않습니다."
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
              note="비율 계산에만 씁니다. 「내 정보」에서 지우면 이 폰에서도 지워집니다."
            />
            <Line
              label="외부 AI 전송 동의"
              value={consent ? '동의함' : '동의하지 않음'}
              note="동의 시에도 카테고리 이름·합계·횟수와 대화 내용만 전송합니다."
            />
          </View>
        </Panel>

        <Panel title="전송되는 것과 되지 않는 것">
          <View style={{ gap: space.md }}>
            <Pair
              yes="카테고리 이름 · 합계 · 횟수 · 기간 일수"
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
            <Num variant="caption" tone="faint">
              전송 대상 서버: {API_BASE_URL}
              {ai ? ' · 모델 ' + ai.model : ''}
            </Num>
          </View>
        </Panel>

        <Panel title="API 키는 어디에 있나요">
          <Txt variant="body" tone="muted">
            앱 안에는 없습니다. 모델 호출은 전부 위 서버에서 이뤄지고, 키는 그 서버의 설정 파일에만 있습니다.
            앱 번들에 키를 넣으면 앱을 내려받은 누구나 읽을 수 있기 때문입니다.
          </Txt>
        </Panel>

        <Notice
          tone="quiet"
          title="새로고침하면 분석이 사라집니다"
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

/** The two lists side by side, each marked with a glyph so the distinction is not colour. */
function Pair({ yes, no }: { yes: string; no: string }) {
  return (
    <View style={{ gap: space.sm }}>
      {[
        { glyph: '보냄', text: yes, tone: 'pine' as const, bg: color.pineSoft },
        { glyph: '안 보냄', text: no, tone: 'clay' as const, bg: color.claySoft },
      ].map((row) => (
        <View key={row.glyph} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
          <View style={{ backgroundColor: row.bg, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
            <Txt variant="micro" tone={row.tone}>
              {row.glyph}
            </Txt>
          </View>
          <Txt variant="caption" style={{ flex: 1 }}>
            {row.text}
          </Txt>
        </View>
      ))}
    </View>
  );
}
