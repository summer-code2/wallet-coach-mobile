import { useCallback, useState } from 'react';
import { Linking, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Field } from '@/ui/Field';
import { ListGroup, Row } from '@/ui/List';
import { TabPage } from '@/ui/Screen';
import { Num } from '@/ui/Text';
import { Button } from '@/ui/Button';
import { won } from '@/domain/format';
import { dictionarySize } from '@/native/dictionary';
import { loadMemory, type CoachMemory } from '@/native/coach-memory';
import { useSession } from '@/state/session';
import { useFirstRun } from '@/state/firstRun';
import { space } from '@/theme/tokens';

const CONTACT_EMAIL = 'chlgusdl712@gmail.com';

/**
 * 내 정보 — the two facts the statement cannot contain, and where the data controls live.
 *
 * No account in this build, so this is not a profile. It is take-home pay (the one number that
 * turns "500,000원" into "a fifth of your month"), what the user has said they will not give up,
 * and the way out of everything the app is holding.
 */
export default function MeRoute() {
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
    <TabPage title="내 정보">
      <View style={{ gap: space.md }}>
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

      {/*
        Whether coaching can run, as a state the user can act on — and nothing else.

        This block used to print the model id behind each role and the running dollar spend
        against the app's own ceiling. Both are operator facts: a reader of 내 정보 cannot do
        anything with "분석가 gpt-5-mini · $0.0042 / $1.00" except conclude they are looking at
        somebody's test build. The figures still exist and are still enforced; they are read on
        the operator console, which is where they were always meant to be looked at.
      */}
      {aiError || (ai && !ai.ready) ? (
        <ListGroup label="상담">
          <Row
            icon="chat"
            title="지금은 상담을 할 수 없어요"
            detail={aiError ? '연결이 되지 않습니다. 잠시 뒤 다시 시도해 주세요.' : (ai?.message ?? '')}
            valueTone="clay"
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
          detail="처음 실행했을 때 본 5장을 다시 봅니다"
          onPress={() => {
            void resetIntro();
            router.replace('/onboarding');
          }}
        />
        {/* The address is printed, not just linked: a browser with no mail app does nothing at all
            with a mailto, and then the text is the only way to reach anyone. */}
        <Row
          icon="chat"
          title="문의·협업 제안"
          detail={CONTACT_EMAIL}
          onPress={() => void Linking.openURL(`mailto:${CONTACT_EMAIL}`)}
        />
        <Row
          title="오픈소스 라이선스"
          detail="Expo · React Native · SheetJS 외"
          onPress={() => void Linking.openURL('https://docs.expo.dev')}
        />
      </ListGroup>
    </TabPage>
  );
}
