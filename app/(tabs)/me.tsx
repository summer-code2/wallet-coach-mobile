import { useCallback, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Field } from '@/ui/Field';
import { ListGroup, Row } from '@/ui/List';
import { Notice } from '@/ui/Notice';
import { Num, Txt } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { won } from '@/domain/format';
import { dictionarySize } from '@/native/dictionary';
import { loadMemory, type CoachMemory } from '@/native/coach-memory';
import { useSession } from '@/state/session';
import { useFirstRun } from '@/state/firstRun';
import { color, GUTTER, space } from '@/theme/tokens';

/**
 * 내 정보 — the two facts the statement cannot contain, and where the data controls live.
 *
 * No account in this build, so this is not a profile. It is take-home pay (the one number that
 * turns "500,000원" into "a fifth of your month"), what the user has said they will not give up,
 * and the way out of everything the app is holding.
 */
export default function MeRoute() {
  const insets = useSafeAreaInsets();
  const { profile, setProfile, ai, aiError } = useSession();
  const { reset: resetIntro } = useFirstRun();
  const [income, setIncome] = useState(profile.monthlyIncome ? String(profile.monthlyIncome) : '');
  const [memory, setMemory] = useState<CoachMemory | null>(null);
  const [taught, setTaught] = useState<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void loadMemory().then((value) => live && setMemory(value));
      void dictionarySize().then((value) => live && setTaught(value));
      return () => {
        live = false;
      };
    }, []),
  );

  const commitIncome = () => {
    const digits = income.replace(/[^\d]/g, '');
    setProfile({ ...profile, monthlyIncome: digits ? Math.max(0, Number(digits)) : null });
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.canvas }}
      contentContainerStyle={{
        paddingTop: insets.top + space.md,
        paddingHorizontal: GUTTER,
        paddingBottom: space.section,
        gap: space.xl,
      }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Txt variant="display">내 정보</Txt>

      <View style={{ gap: space.md }}>
        <Field
          label="월 실수령액"
          hint="월급에서 이 소비가 얼마나 차지하는지 계산할 때만 씁니다. 비워두어도 분석은 그대로 됩니다. 이 폰에만 남고 전송되지 않습니다."
          value={income}
          onChangeText={setIncome}
          onSubmit={commitIncome}
          placeholder="2400000"
          suffix="원"
          keyboardType="number-pad"
          maxLength={12}
        />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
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
        {profile.monthlyIncome ? (
          <Num variant="caption" tone="pine">
            적용됨 · 월 {won(profile.monthlyIncome)}
          </Num>
        ) : null}
      </View>

      <ListGroup label="코치가 아는 것">
        <Row
          icon="lock"
          title="지키기로 한 소비"
          detail={memory?.keep.length ? memory.keep.join(' · ') : '아직 없어요. 상담 중에 말씀하시면 기억합니다'}
        />
        <Row
          icon="target"
          title="지난 목표"
          detail={memory?.outcomes.length ? `${memory.outcomes.length}개 기록됨` : '아직 없어요'}
          onPress={() => router.push('/(tabs)/history')}
        />
        <Row
          icon="card"
          title="기억한 가맹점 분류"
          detail={taught === null ? '확인 중…' : taught ? `${taught}곳 — 다음 달 파일에 자동 적용돼요` : '아직 없어요'}
        />
      </ListGroup>

      <ListGroup label="데이터와 개인정보">
        <Row
          icon="lock"
          title="내 데이터"
          detail="저장되는 것 · 전송되는 것 · 지우는 방법"
          onPress={() => router.push('/privacy')}
        />
        <Row
          icon="file"
          title="이용내역 받는 곳"
          detail="카드사별 안내"
          onPress={() => router.push('/import/issuer')}
        />
      </ListGroup>

      {aiError ? (
        <Notice tone="alert" title="코칭 서버에 연결하지 못했어요" detail={aiError} />
      ) : ai ? (
        <ListGroup label="AI 코칭" footnote="앱 자체 예산 상한이며, OpenAI 계정 과금 한도와는 다릅니다.">
          <Row
            icon="sparkle"
            title="사용 중인 모델"
            detail={Object.entries(ai.roleModels ?? {})
              .map(([role, model]) => `${role} ${model}`)
              .join(' · ')}
            value={ai.model}
          />
          <Row
            icon="chart"
            title="사용한 예산"
            detail={ai.ready ? '남은 예산 안에서 상담할 수 있어요' : ai.message}
            value={
              ai.reservedUsd !== null && ai.spendLimitUsd !== null
                ? `$${ai.reservedUsd.toFixed(4)} / $${ai.spendLimitUsd.toFixed(2)}`
                : '확인 불가'
            }
            valueTone={ai.ready ? 'pine' : 'clay'}
          />
        </ListGroup>
      ) : null}

      <ListGroup label="앱 정보">
        <Row title="줄줄 새는 내 지갑, 이제 그만 닫을 시간" detail="버전 1.0.0 · 로그인 없이 사용합니다" />
        {/* The introduction is shown once and then never again, which makes it the one screen
            nobody can check after the first launch. This is how you get back to it. */}
        <Row
          icon="sparkle"
          title="앱 소개 다시 보기"
          detail="처음 실행했을 때 본 3장을 다시 봅니다"
          onPress={() => {
            void resetIntro();
            router.replace('/onboarding');
          }}
        />
        <Row
          title="오픈소스 라이선스"
          detail="Expo · React Native · SheetJS 외"
          onPress={() => void Linking.openURL('https://docs.expo.dev')}
        />
      </ListGroup>
    </ScrollView>
  );
}
