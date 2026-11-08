import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, LinkButton } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { KeyboardScreen } from '@/ui/Screen';
import { Num, Txt } from '@/ui/Text';
import { won } from '@/domain/format';
import { useSession } from '@/state/session';
import { color, GUTTER, space } from '@/theme/tokens';

/**
 * 월 실수령액 — asked once, at the start, and skippable.
 *
 * This is the one number a card statement cannot contain, and without it every figure the app
 * produces is an absolute: "커피에 148,000원". With it the same figure becomes "월급의 6%", which
 * is the sentence people actually act on. So it is asked before the first import rather than
 * being left in a settings screen nobody opens.
 *
 * Skippable, and it says so: the analysis works without it, and demanding a salary figure as the
 * price of entry is how an app gets closed on its first screen. It stays on this phone — the
 * coaches only ever see it when the user has turned on external transmission.
 */
export default function IncomeRoute() {
  const insets = useSafeAreaInsets();
  const { profile, setProfile } = useSession();
  const [value, setValue] = useState(profile.monthlyIncome ? String(profile.monthlyIncome) : '');

  const digits = value.replace(/[^\d]/g, '');
  const amount = digits ? Number(digits) : 0;

  const save = () => {
    setProfile({ ...profile, monthlyIncome: amount > 0 ? amount : null });
    router.replace('/');
  };

  return (
    <KeyboardScreen>
      <View
        style={{
          flex: 1,
          backgroundColor: color.canvas,
          paddingTop: insets.top + space.section,
          paddingHorizontal: GUTTER,
          paddingBottom: insets.bottom + space.lg,
          gap: space.xl,
        }}
      >
        <View style={{ alignItems: 'center' }}>
          <ArtPayslip />
        </View>

        <View style={{ gap: space.md }}>
          <Txt variant="display">한 달에 손에 쥐는 돈이{'\n'}얼마인가요?</Txt>
          <Txt variant="read" tone="muted">
            세금 떼고 통장에 들어오는 금액이요. 쓴 돈이 월급의 몇 퍼센트인지 계산할 때만 씁니다. 이 폰에만
            남고, 동의하셨을 때만 코치에게 전달됩니다.
          </Txt>
        </View>

        <View style={{ gap: space.sm }}>
          <Field
            label="월 실수령액"
            value={value}
            onChangeText={setValue}
            onSubmit={save}
            placeholder="2400000"
            suffix="원"
            keyboardType="number-pad"
            maxLength={12}
            autoFocus
          />
          {amount > 0 ? (
            <Num variant="caption" tone="pine">
              월 {won(amount)}
            </Num>
          ) : null}
        </View>

        <View style={{ flex: 1 }} />

        <View style={{ gap: space.lg, alignItems: 'center' }}>
          <Button label="저장하고 시작하기" full disabled={amount <= 0} onPress={save} />
          <LinkButton label="나중에 입력할게요" tone="muted" onPress={() => router.replace('/')} />
        </View>
      </View>
    </KeyboardScreen>
  );
}

/** A payslip, drawn on the same 24-unit grid as the icon set. */
function ArtPayslip() {
  return (
    <Svg width={132} height={132} viewBox="0 0 176 176" fill="none">
      <Rect x={38} y={26} width={100} height={124} rx={14} fill={color.surface} stroke={color.hairlineStrong} strokeWidth={2} />
      <Rect x={54} y={46} width={48} height={8} rx={4} fill={color.sunken} />
      {[0, 1, 2].map((row) => (
        <Rect key={row} x={54} y={68 + row * 18} width={row === 2 ? 36 : 68} height={6} rx={3} fill={color.sunken} />
      ))}
      <Rect x={54} y={120} width={68} height={12} rx={6} fill={color.pineSoft} />
      <Circle cx={126} cy={126} r={18} fill={color.pine} />
      <Path d="M126 117v18M120 122h9a4 4 0 0 1 0 8h-6a4 4 0 0 0 0 8h9" stroke={color.canvas} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
